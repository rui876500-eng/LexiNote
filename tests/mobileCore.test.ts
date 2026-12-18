import { describe, expect, it } from 'vitest';
import {
  appendCacheBuster,
  HttpTransport,
  HttpTransportRequest,
  performGistTwoWaySync,
} from '../src/shared/gistSync';
import { createSeedGlossaryData } from '../src/shared/seedData';
import {
  exportGlossaryToMarkdown,
  formatTermCopyText,
  formatTermHeading,
  isLocalOrLanBaseUrl,
  sanitizeFilterForData,
  splitTagInput,
} from '../src/shared/termLogic';
import {
  getReadableForeground,
  normalizePreferences,
  PRESET_THEMES,
  resolveActiveThemeColors,
} from '../src/shared/themePalette';
import {
  LegacyLocalStorageAdapter,
  MobileFileAdapter,
  MobileGlossaryFileStore,
  NATIVE_GLOSSARY_PATH,
} from '../src/renderer/mobileStorage';
import { MobileBackState, resolveMobileBackAction } from '../src/renderer/utils/backNavigation';

function createInMemoryMobileFs(delayMs = 0): {
  fs: MobileFileAdapter;
  files: Map<string, string>;
} {
  const files = new Map<string, string>();
  const wait = () =>
    delayMs > 0 ? new Promise<void>((r) => setTimeout(r, delayMs)) : Promise.resolve();

  const fs: MobileFileAdapter = {
    async readText(path: string) {
      await wait();
      return files.get(path) ?? null;
    },
    async writeText(path: string, content: string) {
      await wait();
      files.set(path, content);
    },
    async listFiles(dirPath: string) {
      await wait();
      const prefix = dirPath.endsWith('/') ? dirPath : `${dirPath}/`;
      const names: string[] = [];
      for (const key of files.keys()) {
        if (key.startsWith(prefix)) {
          const rest = key.slice(prefix.length);
          if (!rest.includes('/')) names.push(rest);
        }
      }
      return names;
    },
    async deleteFile(path: string) {
      await wait();
      files.delete(path);
    },
    async mkdir() {
      await wait();
    },
  };

  return { fs, files };
}

function createInMemoryLegacyStorage(initial: Record<string, string> = {}): LegacyLocalStorageAdapter {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe('mobile v2.2 core utilities & storage', () => {
  it('provides only minimalist light & dark default presets and defaults to follow-system', () => {
    expect(PRESET_THEMES.map((t) => t.id)).toEqual(['light', 'dark']);
    const defaults = normalizePreferences(undefined);
    expect(defaults.themeMode).toBe('system');
    expect(resolveActiveThemeColors(defaults, false).canvas).toBe('#F8F9FA');
    expect(resolveActiveThemeColors(defaults, true).canvas).toBe('#121316');

    // Light accent picks dark text, dark accent picks white text
    expect(getReadableForeground('#E4E7EC')).toBe('#111317');
    expect(getReadableForeground('#F5E6A3')).toBe('#111317');
    expect(getReadableForeground('#1F2329')).toBe('#FFFFFF');
    expect(getReadableForeground('#2A5C48')).toBe('#FFFFFF');
  });

  it('splits tags across English/Chinese commas, enumeration commas, semicolons, and strips #', () => {
    expect(splitTagInput('高频, 决策，#架构、后端；复盘\n高频')).toEqual([
      '高频',
      '决策',
      '架构',
      '后端',
      '复盘',
    ]);
    expect(splitTagInput('  , ， 、 #  ')).toEqual([]);
  });

  it('formats term headings and copy text without empty parentheses when original term is blank', () => {
    expect(formatTermHeading({ term: 'Idempotency', zhTranslation: '幂等性' })).toBe(
      '幂等性（Idempotency）'
    );
    expect(formatTermHeading({ term: '', zhTranslation: '内卷' })).toBe('内卷');
    expect(formatTermHeading({ term: 'CRDT', zhTranslation: '' })).toBe('CRDT');

    const copyOnlyZh = formatTermCopyText({
      term: '',
      zhTranslation: '内卷',
      plainExplanation: '大家越来越拼但总蛋糕没变大。',
      note: '',
    });
    expect(copyOnlyZh).toBe('内卷\n\n大家越来越拼但总蛋糕没变大。');
    expect(copyOnlyZh).not.toContain('（）');

    const seed = createSeedGlossaryData();
    seed.terms.push({
      ...seed.terms[0],
      id: 'zh-only-1',
      term: '',
      zhTranslation: '松弛感',
      plainExplanation: '不过度紧绷的状态。',
      note: '',
    });
    const md = exportGlossaryToMarkdown(seed);
    expect(md).toContain('### 松弛感');
    expect(md).not.toContain('### 松弛感（）');
  });

  it('sanitizes stale domain or tag filters back to all view to prevent fake empty lists', () => {
    const seed = createSeedGlossaryData();
    expect(sanitizeFilterForData({ type: 'domain', domainId: 'domain-cs' }, seed)).toEqual({
      type: 'domain',
      domainId: 'domain-cs',
    });
    expect(sanitizeFilterForData({ type: 'domain', domainId: 'deleted-domain' }, seed)).toEqual({
      type: 'all',
    });
    expect(sanitizeFilterForData({ type: 'tag', tag: '高频' }, seed)).toEqual({
      type: 'tag',
      tag: '高频',
    });
    expect(sanitizeFilterForData({ type: 'tag', tag: '不存在的标签' }, seed)).toEqual({
      type: 'all',
    });
  });

  it('identifies localhost and private LAN URLs for keyless local AI models like Ollama', () => {
    expect(isLocalOrLanBaseUrl('http://localhost:11434/v1')).toBe(true);
    expect(isLocalOrLanBaseUrl('http://127.0.0.1:11434/v1')).toBe(true);
    expect(isLocalOrLanBaseUrl('http://192.168.1.25:11434/v1')).toBe(true);
    expect(isLocalOrLanBaseUrl('http://10.0.0.12:11434/v1')).toBe(true);
    expect(isLocalOrLanBaseUrl('http://172.20.10.2:11434/v1')).toBe(true);
    expect(isLocalOrLanBaseUrl('http://macmini.local:11434/v1')).toBe(true);

    expect(isLocalOrLanBaseUrl('https://api.openai.com/v1')).toBe(false);
    expect(isLocalOrLanBaseUrl('http://172.32.0.1:11434/v1')).toBe(false);
    expect(isLocalOrLanBaseUrl('not-a-url')).toBe(false);
  });

  it('migrates legacy localStorage glossary losslessly into native file storage with backup cap & corruption recovery', async () => {
    const legacyData = createSeedGlossaryData();
    legacyData.terms.push({
      ...legacyData.terms[0],
      id: 'legacy-user-term',
      term: 'Flywheel',
      zhTranslation: '飞轮效应',
      plainExplanation: '前期推起来费劲，转起来以后越转越顺。',
    });

    let fakeNow = Date.parse('2026-12-18T10:00:00.000Z');
    const { fs, files } = createInMemoryMobileFs();
    const legacyStorage = createInMemoryLegacyStorage({
      lexinote_glossary_v2: JSON.stringify(legacyData),
    });

    const store = new MobileGlossaryFileStore({
      fs,
      legacyStorage,
      nowProvider: () => fakeNow,
    });

    // 1. First load migrates from localStorage and creates initial backup snapshot
    const loaded = await store.loadGlossary();
    expect(loaded.migrated).toBe(true);
    expect(loaded.data.terms.some((t) => t.id === 'legacy-user-term')).toBe(true);
    expect(files.has(NATIVE_GLOSSARY_PATH)).toBe(true);
    expect(loaded.status.backupCount).toBe(1);

    // 2. Repeated forced backups cap strictly at 10
    for (let i = 0; i < 13; i += 1) {
      fakeNow += 1000;
      await store.saveGlossary(loaded.data, true);
    }
    const backups = await store.listBackups();
    expect(backups.length).toBe(10);

    // 3. Corruption recovery: corrupt primary glossary.json -> reloads cleanly from newest valid backup
    files.set(NATIVE_GLOSSARY_PATH, '{corrupted json!!!');
    const recovered = await store.loadGlossary();
    expect(recovered.data.terms.some((t) => t.id === 'legacy-user-term')).toBe(true);
  });

  it('serializes overlapping async mobile saves so newer edits are never overwritten by older ones', async () => {
    const { fs } = createInMemoryMobileFs(5);
    const store = new MobileGlossaryFileStore({ fs });
    const initial = await store.loadGlossary();

    const firstVersion = {
      ...initial.data,
      terms: initial.data.terms.map((t, idx) =>
        idx === 0 ? { ...t, note: 'FIRST_WRITE' } : t
      ),
    };
    const secondVersion = {
      ...initial.data,
      terms: initial.data.terms.map((t, idx) =>
        idx === 0 ? { ...t, note: 'SECOND_WRITE_LATEST' } : t
      ),
    };

    await Promise.all([store.saveGlossary(firstVersion), store.saveGlossary(secondVersion)]);
    const reloaded = await store.loadGlossary();
    expect(reloaded.data.terms[0].note).toBe('SECOND_WRITE_LATEST');
  });

  it('performs Gist two-way sync via custom transport with cache-busting GET URLs and clear error hints', async () => {
    expect(appendCacheBuster('https://api.github.com/gists/abc', 123)).toBe(
      'https://api.github.com/gists/abc?_t=123'
    );
    expect(appendCacheBuster('https://api.github.com/gists?per_page=50', 123)).toBe(
      'https://api.github.com/gists?per_page=50&_t=123'
    );

    const local = createSeedGlossaryData();
    const remote = createSeedGlossaryData();
    remote.terms.push({
      ...remote.terms[0],
      id: 'remote-mobile-1',
      term: 'Moat',
      zhTranslation: '护城河',
      updatedAt: '2099-01-01T00:00:00.000Z',
    });

    const requests: HttpTransportRequest[] = [];
    const mockTransport: HttpTransport = async (req) => {
      requests.push(req);
      if (req.method === 'GET' && req.url.includes('/gists/gist-123')) {
        return {
          status: 200,
          text: JSON.stringify({
            id: 'gist-123',
            files: {
              'lexinote-glossary.json': {
                filename: 'lexinote-glossary.json',
                content: JSON.stringify(remote),
              },
            },
          }),
        };
      }
      if (req.method === 'PATCH' && req.url.includes('/gists/gist-123')) {
        return { status: 200, text: JSON.stringify({ id: 'gist-123', files: {} }) };
      }
      return { status: 404, text: JSON.stringify({ message: 'Not Found' }) };
    };

    const synced = await performGistTwoWaySync({
      token: 'ghp_testtoken',
      gistId: 'gist-123',
      localData: local,
      transport: mockTransport,
    });

    expect(requests[0].method).toBe('GET');
    expect(requests[0].url).toContain('_t=');
    expect(requests[1].method).toBe('PATCH');
    expect(synced.merged.terms.some((t) => t.id === 'remote-mobile-1')).toBe(true);

    // Verify 401 produces clear Chinese hint
    const authFailTransport: HttpTransport = async () => ({
      status: 401,
      text: JSON.stringify({ message: 'Bad credentials' }),
    });
    await expect(
      performGistTwoWaySync({
        token: 'bad',
        gistId: 'gist-123',
        localData: local,
        transport: authFailTransport,
      })
    ).rejects.toThrow('Token 无效或已过期');
  });

  it('resolves Android hardware back button strictly in priority order', () => {
    const base: MobileBackState = {
      discardConfirmOpen: false,
      actionDrawerOpen: false,
      navDrawerOpen: false,
      settingsOpen: false,
      editingOrCreating: false,
      detailOpen: false,
      reorderMode: false,
      hasSearchQuery: false,
      filterType: 'all',
    };

    expect(resolveMobileBackAction({ ...base, discardConfirmOpen: true, actionDrawerOpen: true })).toBe(
      'close-discard-confirm'
    );
    expect(resolveMobileBackAction({ ...base, actionDrawerOpen: true, navDrawerOpen: true })).toBe(
      'close-action-drawer'
    );
    expect(resolveMobileBackAction({ ...base, navDrawerOpen: true, settingsOpen: true })).toBe(
      'close-nav-drawer'
    );
    expect(resolveMobileBackAction({ ...base, settingsOpen: true, detailOpen: true })).toBe(
      'close-settings'
    );
    expect(resolveMobileBackAction({ ...base, editingOrCreating: true, detailOpen: true })).toBe(
      'request-exit-edit'
    );
    expect(resolveMobileBackAction({ ...base, detailOpen: true, reorderMode: true })).toBe(
      'close-detail'
    );
    expect(resolveMobileBackAction({ ...base, reorderMode: true, hasSearchQuery: true })).toBe(
      'exit-reorder'
    );
    expect(resolveMobileBackAction({ ...base, hasSearchQuery: true, filterType: 'domain' })).toBe(
      'clear-search'
    );
    expect(resolveMobileBackAction({ ...base, filterType: 'archived' })).toBe('reset-filter');
    expect(resolveMobileBackAction(base)).toBe('minimize-app');
  });
});
