import { describe, expect, it } from 'vitest';
import { createSeedGlossaryData } from '../src/shared/seedData';
import {
  deleteDomainSafely,
  deleteTermWithTombstone,
  exportGlossaryToMarkdown,
  extractTagCounts,
  filterAndSortTerms,
  getIncomingRelations,
  mergeGlossaryData,
  parseAIResponse,
  reorderTermsWithinGroup,
  syncMergeGlossaryData,
  toggleTermArchived,
  toggleTermCollapsed,
  toggleTermPin,
  validateGlossaryData,
} from '../src/shared/termLogic';
import {
  deriveThemeVariables,
  migrateLegacyThemeId,
  normalizePreferences,
  resolveActiveThemeColors,
} from '../src/shared/themePalette';
import { TermEntry, UNCATEGORIZED_DOMAIN_ID } from '../src/shared/types';

function makeTerm(overrides: Partial<TermEntry> & { id: string }): TermEntry {
  return {
    term: overrides.id,
    zhTranslation: overrides.id,
    plainExplanation: '测试解释内容',
    domainId: 'domain-cs',
    tags: [],
    note: '',
    pinned: false,
    favorite: false,
    collapsed: false,
    archived: false,
    order: 0,
    viewCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('termLogic', () => {
  it('always keeps pinned terms above regular terms across all sort modes', () => {
    const terms = [
      makeTerm({
        id: 'reg-high-views',
        zhTranslation: '阿法',
        pinned: false,
        viewCount: 999,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        order: 0,
      }),
      makeTerm({
        id: 'pin-low-views',
        zhTranslation: '纵深',
        pinned: true,
        viewCount: 1,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        order: 5,
      }),
    ];

    for (const mode of ['manual', 'alpha', 'created', 'updated', 'views'] as const) {
      const sorted = filterAndSortTerms(terms, { type: 'all' }, '', mode);
      expect(sorted[0].id).toBe('pin-low-views');
      expect(sorted[1].id).toBe('reg-high-views');
    }
  });

  it('sorts alphabetically with Chinese pinyin collation and filters by multi-token search', () => {
    const terms = [
      makeTerm({ id: '1', term: 'Sunk Cost', zhTranslation: '沉没成本', tags: ['决策'] }),
      makeTerm({ id: '2', term: 'Audit', zhTranslation: '安检流程', tags: ['安全'] }),
      makeTerm({
        id: '3',
        term: 'Idempotency',
        zhTranslation: '幂等性',
        plainExplanation: '按电梯按钮多次结果一样',
        tags: ['后端'],
      }),
    ];

    const alpha = filterAndSortTerms(terms, { type: 'all' }, '', 'alpha');
    expect(alpha.map((t) => t.zhTranslation)).toEqual(['安检流程', '沉没成本', '幂等性']);

    const searched = filterAndSortTerms(terms, { type: 'all' }, '电梯 后端', 'manual');
    expect(searched.map((t) => t.id)).toEqual(['3']);
  });

  it('supports two-tier hide: collapsed stays in view for arrow toggle, archived moves strictly to archive box', () => {
    const terms = [
      makeTerm({ id: 'a', zhTranslation: '活跃词', tags: ['常用'] }),
      makeTerm({ id: 'b', zhTranslation: '折叠词', tags: ['常用'] }),
      makeTerm({ id: 'c', zhTranslation: '归档词', tags: ['常用'] }),
    ];

    const step1 = toggleTermCollapsed(terms, 'b');
    const step2 = toggleTermArchived(step1, 'c');

    const allView = filterAndSortTerms(step2, { type: 'all' }, '', 'manual');
    expect(allView.map((t) => t.id)).toEqual(['a', 'b']);
    expect(allView.find((t) => t.id === 'b')?.collapsed).toBe(true);

    const archiveView = filterAndSortTerms(step2, { type: 'archived' }, '', 'manual');
    expect(archiveView.map((t) => t.id)).toEqual(['c']);

    // Restoring from archive brings it back cleanly
    const restored = toggleTermArchived(step2, 'c');
    expect(filterAndSortTerms(restored, { type: 'archived' }, '', 'manual')).toHaveLength(0);
    expect(filterAndSortTerms(restored, { type: 'all' }, '', 'manual')).toHaveLength(3);
  });

  it('reorders terms strictly within pinned or unpinned groups without crossing boundaries', () => {
    const terms = [
      makeTerm({ id: 'p1', pinned: true, order: 0 }),
      makeTerm({ id: 'p2', pinned: true, order: 1 }),
      makeTerm({ id: 'r1', pinned: false, order: 0 }),
      makeTerm({ id: 'r2', pinned: false, order: 1 }),
      makeTerm({ id: 'r3', pinned: false, order: 2 }),
    ];

    expect(reorderTermsWithinGroup(terms, 'p1', 'r1')).toEqual(terms);

    const reordered = reorderTermsWithinGroup(terms, 'r3', 'r1');
    const unpinnedOrder = filterAndSortTerms(reordered, { type: 'all' }, '', 'manual')
      .filter((t) => !t.pinned)
      .map((t) => t.id);
    expect(unpinnedOrder).toEqual(['r3', 'r1', 'r2']);
  });

  it('places newly pinned term at the top of pinned group', () => {
    const terms = [
      makeTerm({ id: 'p1', pinned: true, order: 0 }),
      makeTerm({ id: 'r1', pinned: false, order: 0 }),
    ];
    const next = toggleTermPin(terms, 'r1');
    const pinnedIds = filterAndSortTerms(next, { type: 'pinned' }, '', 'manual').map((t) => t.id);
    expect(pinnedIds).toEqual(['r1', 'p1']);
  });

  it('migrates terms to uncategorized when a domain is deleted', () => {
    const seed = createSeedGlossaryData();
    const next = deleteDomainSafely(seed, 'domain-cs');
    expect(next.domains.some((d) => d.id === 'domain-cs')).toBe(false);
    const idemp = next.terms.find((t) => t.id === 'seed-idempotency');
    expect(idemp?.domainId).toBe(UNCATEGORIZED_DOMAIN_ID);
  });

  it('merges incoming glossary data without duplicating identical terms', () => {
    const base = createSeedGlossaryData();
    const incoming = validateGlossaryData({
      schemaVersion: 1,
      domains: [{ id: 'new-law', name: '法学', color: '#3B7478', order: 0 }],
      terms: [
        {
          ...base.terms[0],
          updatedAt: '2020-01-01T00:00:00.000Z',
        },
        makeTerm({
          id: 'law-1',
          term: 'Force Majeure',
          zhTranslation: '不可抗力',
          domainId: 'new-law',
        }),
      ],
    });

    const { merged, importedCount } = mergeGlossaryData(base, incoming);
    expect(importedCount).toBe(1);
    expect(merged.terms.length).toBe(base.terms.length + 1);
    expect(merged.domains.some((d) => d.name === '法学')).toBe(true);
  });

  it('performs two-way sync merge respecting newer edits and deletion tombstones', () => {
    const base = createSeedGlossaryData();
    const localAfterDelete = deleteTermWithTombstone(base, 'seed-sunk-cost');
    // Remote adds a mobile term & updates cognitive load with a newer timestamp
    const remote = {
      ...base,
      terms: [
        ...base.terms.map((t) =>
          t.id === 'seed-cognitive-load'
            ? { ...t, note: '手机端更新的备注', updatedAt: '2099-01-01T00:00:00.000Z' }
            : t
        ),
        makeTerm({
          id: 'mobile-new',
          term: 'Latency',
          zhTranslation: '延迟',
          updatedAt: '2099-01-01T00:00:00.000Z',
        }),
      ],
    };

    const { merged, stats } = syncMergeGlossaryData(localAfterDelete, remote);
    // Deleted term must NOT resurrect
    expect(merged.terms.some((t) => t.id === 'seed-sunk-cost')).toBe(false);
    // Mobile added term must arrive
    expect(merged.terms.some((t) => t.id === 'mobile-new')).toBe(true);
    // Newer remote update must win
    expect(merged.terms.find((t) => t.id === 'seed-cognitive-load')?.note).toBe('手机端更新的备注');
    expect(stats.addedFromRemote).toBe(1);
    expect(stats.updatedFromRemote).toBe(1);
  });

  it('exports readable Markdown excluding archived entries, includes relations, and extracts active tag counts', () => {
    const seed = createSeedGlossaryData();
    const md = exportGlossaryToMarkdown(seed);
    expect(md).toContain('# LexiNote · 个人专业词典');
    expect(md).toContain('## 计算机');
    expect(md).toContain('### 幂等性（Idempotency）');
    expect(md).toContain('关系图谱');

    const tags = extractTagCounts(seed.terms);
    expect(tags[0]).toEqual({ tag: '高频', count: 2 });
  });

  it('validates term relations, searches relation nodes, and computes incoming backlinks', () => {
    const seed = createSeedGlossaryData();
    const validated = validateGlossaryData(seed);
    const idemp = validated.terms.find((t) => t.id === 'seed-idempotency');
    expect(idemp?.relations?.length).toBeGreaterThanOrEqual(2);

    // Search matches relation target label
    const hits = filterAndSortTerms(validated.terms, { type: 'all' }, '电梯按钮', 'manual');
    expect(hits.some((t) => t.id === 'seed-idempotency')).toBe(true);

    // Incoming backlink from Sunk Cost -> Occam's Razor
    const incoming = getIncomingRelations(validated.terms, 'seed-occams-razor');
    expect(incoming.some((r) => r.sourceTermId === 'seed-sunk-cost')).toBe(true);
  });

  it('parses AI JSON responses even when wrapped in markdown fences', () => {
    const fenced =
      '```json\n{"zhTranslation":"防抖","plainExplanation":"等操作停稳后再执行","noteSuggestion":"常用于搜索框输入"}\n```';
    const parsed = parseAIResponse(fenced);
    expect(parsed).toEqual({
      zhTranslation: '防抖',
      plainExplanation: '等操作停稳后再执行',
      noteSuggestion: '常用于搜索框输入',
    });
  });

  it('migrates legacy colored themes to follow-system monochrome, derives WCAG accent foreground, and preserves custom themes', () => {
    expect(migrateLegacyThemeId('paper')).toBe('light');
    expect(migrateLegacyThemeId('celadon')).toBe('light');
    expect(migrateLegacyThemeId('sage')).toBe('light');
    expect(migrateLegacyThemeId('ink')).toBe('dark');
    expect(migrateLegacyThemeId('pine-night')).toBe('dark');
    expect(migrateLegacyThemeId('slate-night')).toBe('dark');

    // Legacy v2.1 colored preset upgrades smoothly to follow-system monochrome
    const migrated = normalizePreferences({
      themeMode: 'preset',
      theme: 'celadon' as unknown as 'light',
      systemLightTheme: 'celadon',
      systemDarkTheme: 'pine-night',
    });
    expect(migrated.themeMode).toBe('system');
    expect(migrated.systemLightTheme).toBe('light');
    expect(migrated.systemDarkTheme).toBe('dark');

    // Explicit v2.2 fixed light/dark choice is preserved
    const fixedDark = normalizePreferences({
      themeMode: 'preset',
      theme: 'dark',
    });
    expect(fixedDark.themeMode).toBe('preset');
    expect(fixedDark.theme).toBe('dark');
    const darkColors = resolveActiveThemeColors(fixedDark, false);
    const darkVars = deriveThemeVariables(darkColors);
    expect(darkVars['--accent-foreground']).toBe('#111317');

    // User custom themes are preserved across upgrades
    const prefs = normalizePreferences({
      themeMode: 'custom',
      activeCustomThemeId: 'my-1',
      customThemes: [
        {
          id: 'my-1',
          name: '竹青自定',
          colors: {
            canvas: '#F0F5F2',
            sidebar: '#E4ECE7',
            surface: '#FFFFFF',
            text: '#1D2923',
            accent: '#356B55',
          },
        },
      ],
    });
    const colors = resolveActiveThemeColors(prefs, false);
    expect(colors.accent).toBe('#356B55');
    const vars = deriveThemeVariables(colors);
    expect(vars['--bg-canvas']).toBe('#F0F5F2');
    expect(vars['--accent-foreground']).toBe('#FFFFFF');
  });
});
