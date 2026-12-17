import {
  AIGenerateResult,
  DomainItem,
  FilterView,
  GlossaryData,
  SortMode,
  TermEntry,
  UNCATEGORIZED_DOMAIN_ID,
} from './types';

const zhCollator = new Intl.Collator('zh-CN', {
  numeric: true,
  sensitivity: 'base',
});

const TOMBSTONE_MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;

export function normalizeGroupOrders(terms: TermEntry[]): TermEntry[] {
  const pinned = terms
    .filter((t) => t.pinned && !t.archived)
    .sort((a, b) => a.order - b.order || b.createdAt.localeCompare(a.createdAt));
  const unpinned = terms
    .filter((t) => !t.pinned && !t.archived)
    .sort((a, b) => a.order - b.order || b.createdAt.localeCompare(a.createdAt));

  const orderMap = new Map<string, number>();
  pinned.forEach((t, idx) => orderMap.set(t.id, idx));
  unpinned.forEach((t, idx) => orderMap.set(t.id, idx));

  return terms.map((t) => ({
    ...t,
    order: orderMap.get(t.id) ?? t.order,
  }));
}

export function matchesSearchQuery(term: TermEntry, query: string): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const haystack = [
    term.term,
    term.zhTranslation,
    term.plainExplanation,
    term.note,
    ...term.tags,
  ]
    .join('\n')
    .toLowerCase();

  return tokens.every((token) => haystack.includes(token));
}

export function matchesFilterView(term: TermEntry, filter: FilterView): boolean {
  const isArchived = Boolean(term.archived);
  if (filter.type === 'archived') {
    return isArchived;
  }
  // Archived items are strictly hidden from all normal views
  if (isArchived) return false;

  switch (filter.type) {
    case 'all':
      return true;
    case 'pinned':
      return term.pinned;
    case 'favorite':
      return term.favorite;
    case 'domain':
      return term.domainId === filter.domainId;
    case 'tag':
      return term.tags.includes(filter.tag);
  }
}

export function compareTermsByMode(a: TermEntry, b: TermEntry, sortMode: SortMode): number {
  if (a.pinned !== b.pinned) {
    return a.pinned ? -1 : 1;
  }

  switch (sortMode) {
    case 'manual': {
      const diff = a.order - b.order;
      if (diff !== 0) return diff;
      return b.createdAt.localeCompare(a.createdAt);
    }
    case 'alpha': {
      const keyA = (a.zhTranslation || a.term).trim();
      const keyB = (b.zhTranslation || b.term).trim();
      const cmp = zhCollator.compare(keyA, keyB);
      if (cmp !== 0) return cmp;
      return zhCollator.compare(a.term, b.term);
    }
    case 'created':
      return b.createdAt.localeCompare(a.createdAt);
    case 'updated':
      return b.updatedAt.localeCompare(a.updatedAt);
    case 'views': {
      const diff = b.viewCount - a.viewCount;
      if (diff !== 0) return diff;
      return b.updatedAt.localeCompare(a.updatedAt);
    }
  }
}

export function filterAndSortTerms(
  terms: TermEntry[],
  filter: FilterView,
  query: string,
  sortMode: SortMode
): TermEntry[] {
  return terms
    .filter((t) => matchesFilterView(t, filter) && matchesSearchQuery(t, query))
    .sort((a, b) => compareTermsByMode(a, b, sortMode));
}

export function reorderTermsWithinGroup(
  allTerms: TermEntry[],
  activeId: string,
  overId: string
): TermEntry[] {
  if (activeId === overId) return allTerms;

  const activeItem = allTerms.find((t) => t.id === activeId);
  const overItem = allTerms.find((t) => t.id === overId);

  if (!activeItem || !overItem) return allTerms;
  if (activeItem.pinned !== overItem.pinned) return allTerms;
  if (Boolean(activeItem.archived) !== Boolean(overItem.archived)) return allTerms;

  const targetPinned = activeItem.pinned;
  const targetArchived = Boolean(activeItem.archived);
  const group = allTerms
    .filter((t) => t.pinned === targetPinned && Boolean(t.archived) === targetArchived)
    .sort((a, b) => a.order - b.order || b.createdAt.localeCompare(a.createdAt));

  const oldIndex = group.findIndex((t) => t.id === activeId);
  const newIndex = group.findIndex((t) => t.id === overId);
  if (oldIndex === -1 || newIndex === -1) return allTerms;

  const moved = [...group];
  const [removed] = moved.splice(oldIndex, 1);
  moved.splice(newIndex, 0, removed);

  const newOrderMap = new Map<string, number>();
  moved.forEach((item, index) => {
    newOrderMap.set(item.id, index);
  });

  return allTerms.map((item) => {
    const nextOrder = newOrderMap.get(item.id);
    return nextOrder !== undefined ? { ...item, order: nextOrder } : item;
  });
}

export function toggleTermPin(allTerms: TermEntry[], termId: string): TermEntry[] {
  const target = allTerms.find((t) => t.id === termId);
  if (!target) return allTerms;
  const nextPinned = !target.pinned;
  const now = new Date().toISOString();

  const updated = allTerms.map((t) =>
    t.id === termId
      ? {
          ...t,
          pinned: nextPinned,
          collapsed: nextPinned ? false : t.collapsed,
          order: -1,
          updatedAt: now,
        }
      : t
  );

  return normalizeGroupOrders(updated);
}

export function toggleTermCollapsed(allTerms: TermEntry[], termId: string): TermEntry[] {
  const now = new Date().toISOString();
  return allTerms.map((t) =>
    t.id === termId
      ? {
          ...t,
          collapsed: !t.collapsed,
          updatedAt: now,
        }
      : t
  );
}

export function toggleTermArchived(allTerms: TermEntry[], termId: string): TermEntry[] {
  const now = new Date().toISOString();
  const updated = allTerms.map((t) => {
    if (t.id !== termId) return t;
    const nextArchived = !t.archived;
    return {
      ...t,
      archived: nextArchived,
      // When restoring from archive, also clear collapsed so it is immediately visible
      collapsed: nextArchived ? t.collapsed : false,
      updatedAt: now,
    };
  });
  return normalizeGroupOrders(updated);
}

export function extractTagCounts(terms: TermEntry[]): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>();
  for (const t of terms) {
    if (t.archived) continue;
    for (const tag of t.tags) {
      const clean = tag.trim();
      if (!clean) continue;
      counts.set(clean, (counts.get(clean) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || zhCollator.compare(a.tag, b.tag));
}

export function ensureUncategorizedDomain(domains: DomainItem[]): DomainItem[] {
  const hasUncategorized = domains.some((d) => d.id === UNCATEGORIZED_DOMAIN_ID);
  if (hasUncategorized) return domains;
  return [
    ...domains,
    {
      id: UNCATEGORIZED_DOMAIN_ID,
      name: '未分类',
      color: '#7A7D82',
      order: domains.length,
    },
  ];
}

export function deleteDomainSafely(data: GlossaryData, domainId: string): GlossaryData {
  if (domainId === UNCATEGORIZED_DOMAIN_ID) {
    return data;
  }
  const domains = ensureUncategorizedDomain(
    data.domains.filter((d) => d.id !== domainId)
  ).map((d, idx) => ({ ...d, order: idx }));

  const now = new Date().toISOString();
  const terms = data.terms.map((t) =>
    t.domainId === domainId
      ? { ...t, domainId: UNCATEGORIZED_DOMAIN_ID, updatedAt: now }
      : t
  );

  return {
    ...data,
    domains,
    terms,
  };
}

export function deleteTermWithTombstone(data: GlossaryData, termId: string): GlossaryData {
  const now = new Date().toISOString();
  const nextDeletedIds: Record<string, string> = {
    ...(data.deletedIds ?? {}),
    [termId]: now,
  };

  return {
    ...data,
    terms: normalizeGroupOrders(data.terms.filter((t) => t.id !== termId)),
    deletedIds: nextDeletedIds,
  };
}

export function validateGlossaryData(raw: unknown): GlossaryData {
  if (!raw || typeof raw !== 'object') {
    throw new Error('词库文件格式无效：根节点必须是对象。');
  }

  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.domains) || !Array.isArray(obj.terms)) {
    throw new Error('词库文件缺少必需的 domains 或 terms 数组。');
  }

  const domains: DomainItem[] = obj.domains
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
    .map((d, index) => ({
      id: typeof d.id === 'string' && d.id.trim() ? d.id.trim() : `domain-${index}`,
      name: typeof d.name === 'string' && d.name.trim() ? d.name.trim() : `未命名领域 ${index + 1}`,
      color: typeof d.color === 'string' && d.color.trim() ? d.color.trim() : '#7A7D82',
      order: typeof d.order === 'number' && Number.isFinite(d.order) ? d.order : index,
    }));

  const safeDomains = ensureUncategorizedDomain(domains);
  const validDomainIds = new Set(safeDomains.map((d) => d.id));
  const fallbackNow = new Date().toISOString();

  const terms: TermEntry[] = obj.terms
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
    .map((t, index) => {
      const domainId =
        typeof t.domainId === 'string' && validDomainIds.has(t.domainId)
          ? t.domainId
          : UNCATEGORIZED_DOMAIN_ID;
      const tags = Array.isArray(t.tags)
        ? Array.from(
            new Set(
              t.tags
                .filter((x): x is string => typeof x === 'string')
                .map((x) => x.trim())
                .filter(Boolean)
            )
          )
        : [];
      return {
        id: typeof t.id === 'string' && t.id.trim() ? t.id.trim() : `term-${index}-${Date.now()}`,
        term: typeof t.term === 'string' ? t.term.trim() : '',
        zhTranslation: typeof t.zhTranslation === 'string' ? t.zhTranslation.trim() : '',
        plainExplanation: typeof t.plainExplanation === 'string' ? t.plainExplanation.trim() : '',
        domainId,
        tags,
        note: typeof t.note === 'string' ? t.note.trim() : '',
        pinned: Boolean(t.pinned),
        favorite: Boolean(t.favorite),
        collapsed: Boolean(t.collapsed),
        archived: Boolean(t.archived),
        order: typeof t.order === 'number' && Number.isFinite(t.order) ? t.order : index,
        viewCount: typeof t.viewCount === 'number' && t.viewCount >= 0 ? Math.floor(t.viewCount) : 0,
        createdAt: typeof t.createdAt === 'string' && t.createdAt ? t.createdAt : fallbackNow,
        updatedAt: typeof t.updatedAt === 'string' && t.updatedAt ? t.updatedAt : fallbackNow,
      };
    })
    .filter((t) => t.term.length > 0 || t.zhTranslation.length > 0);

  const deletedIds: Record<string, string> = {};
  if (obj.deletedIds && typeof obj.deletedIds === 'object') {
    for (const [k, v] of Object.entries(obj.deletedIds as Record<string, unknown>)) {
      if (typeof k === 'string' && typeof v === 'string' && v) {
        deletedIds[k] = v;
      }
    }
  }

  return {
    schemaVersion: 1,
    domains: safeDomains,
    terms: normalizeGroupOrders(terms),
    deletedIds,
  };
}

export function mergeGlossaryData(
  current: GlossaryData,
  incoming: GlossaryData
): { merged: GlossaryData; importedCount: number } {
  const domainById = new Map(current.domains.map((d) => [d.id, d]));
  const domainByName = new Map(current.domains.map((d) => [d.name.trim().toLowerCase(), d]));
  const incomingDomainMap = new Map<string, string>();
  const nextDomains = [...current.domains];

  for (const d of incoming.domains) {
    if (domainById.has(d.id)) {
      incomingDomainMap.set(d.id, d.id);
    } else {
      const existingByName = domainByName.get(d.name.trim().toLowerCase());
      if (existingByName) {
        incomingDomainMap.set(d.id, existingByName.id);
      } else {
        const added: DomainItem = { ...d, order: nextDomains.length };
        nextDomains.push(added);
        domainById.set(added.id, added);
        domainByName.set(added.name.trim().toLowerCase(), added);
        incomingDomainMap.set(d.id, added.id);
      }
    }
  }

  const termById = new Map(current.terms.map((t) => [t.id, t]));
  const termKeyMap = new Map(
    current.terms.map((t) => [`${t.term.toLowerCase()}::${t.zhTranslation.toLowerCase()}`, t.id])
  );

  let importedCount = 0;
  for (const rawTerm of incoming.terms) {
    const mappedDomainId =
      incomingDomainMap.get(rawTerm.domainId) ?? UNCATEGORIZED_DOMAIN_ID;
    const candidate: TermEntry = { ...rawTerm, domainId: mappedDomainId };
    const semanticKey = `${candidate.term.toLowerCase()}::${candidate.zhTranslation.toLowerCase()}`;
    const existingId = termById.has(candidate.id)
      ? candidate.id
      : termKeyMap.get(semanticKey);

    if (existingId) {
      const existing = termById.get(existingId)!;
      if (candidate.updatedAt > existing.updatedAt) {
        termById.set(existingId, { ...candidate, id: existingId });
        importedCount += 1;
      }
    } else {
      termById.set(candidate.id, candidate);
      termKeyMap.set(semanticKey, candidate.id);
      importedCount += 1;
    }
  }

  return {
    merged: {
      schemaVersion: 1,
      domains: ensureUncategorizedDomain(nextDomains),
      terms: normalizeGroupOrders(Array.from(termById.values())),
      deletedIds: current.deletedIds ?? {},
    },
    importedCount,
  };
}

export interface SyncMergeStats {
  addedFromRemote: number;
  updatedFromRemote: number;
  deletedLocally: number;
  pushedFromLocal: number;
}

export function syncMergeGlossaryData(
  local: GlossaryData,
  remote: GlossaryData,
  nowMs = Date.now()
): { merged: GlossaryData; stats: SyncMergeStats } {
  // 1. Merge tombstones (keep newest deletion timestamp per id, prune >180d)
  const mergedDeleted: Record<string, string> = {};
  const allDeletedEntries = [
    ...Object.entries(local.deletedIds ?? {}),
    ...Object.entries(remote.deletedIds ?? {}),
  ];
  for (const [id, ts] of allDeletedEntries) {
    const parsedTime = Date.parse(ts);
    if (Number.isFinite(parsedTime) && nowMs - parsedTime > TOMBSTONE_MAX_AGE_MS) {
      continue;
    }
    if (!mergedDeleted[id] || ts > mergedDeleted[id]) {
      mergedDeleted[id] = ts;
    }
  }

  // 2. Merge domains (local + remote by id or name)
  const domainById = new Map(local.domains.map((d) => [d.id, d]));
  const domainByName = new Map(local.domains.map((d) => [d.name.trim().toLowerCase(), d]));
  const remoteDomainMap = new Map<string, string>();
  const nextDomains = [...local.domains];

  for (const d of remote.domains) {
    if (domainById.has(d.id)) {
      remoteDomainMap.set(d.id, d.id);
    } else {
      const sameName = domainByName.get(d.name.trim().toLowerCase());
      if (sameName) {
        remoteDomainMap.set(d.id, sameName.id);
      } else {
        const added: DomainItem = { ...d, order: nextDomains.length };
        nextDomains.push(added);
        domainById.set(added.id, added);
        domainByName.set(added.name.trim().toLowerCase(), added);
        remoteDomainMap.set(d.id, added.id);
      }
    }
  }

  // 3. Two-way merge terms by ID with tombstone precedence
  const localMap = new Map(local.terms.map((t) => [t.id, t]));
  const remoteMap = new Map(
    remote.terms.map((t) => [
      t.id,
      { ...t, domainId: remoteDomainMap.get(t.domainId) ?? UNCATEGORIZED_DOMAIN_ID },
    ])
  );

  const allIds = new Set([...localMap.keys(), ...remoteMap.keys()]);
  const resultTerms: TermEntry[] = [];
  const stats: SyncMergeStats = {
    addedFromRemote: 0,
    updatedFromRemote: 0,
    deletedLocally: 0,
    pushedFromLocal: 0,
  };

  for (const id of allIds) {
    const l = localMap.get(id);
    const r = remoteMap.get(id);
    const deletedAt = mergedDeleted[id];

    const latestUpdatedAt = [l?.updatedAt, r?.updatedAt].filter(Boolean).sort().pop() ?? '';
    if (deletedAt && deletedAt >= latestUpdatedAt) {
      if (l) stats.deletedLocally += 1;
      continue;
    }

    if (l && !r) {
      resultTerms.push(l);
      stats.pushedFromLocal += 1;
    } else if (!l && r) {
      resultTerms.push(r);
      stats.addedFromRemote += 1;
    } else if (l && r) {
      if (r.updatedAt > l.updatedAt) {
        resultTerms.push({
          ...r,
          viewCount: Math.max(l.viewCount, r.viewCount),
        });
        stats.updatedFromRemote += 1;
      } else {
        resultTerms.push({
          ...l,
          viewCount: Math.max(l.viewCount, r.viewCount),
        });
        if (l.updatedAt > r.updatedAt) {
          stats.pushedFromLocal += 1;
        }
      }
    }
  }

  return {
    merged: {
      schemaVersion: 1,
      domains: ensureUncategorizedDomain(nextDomains),
      terms: normalizeGroupOrders(resultTerms),
      deletedIds: mergedDeleted,
    },
    stats,
  };
}

export function exportGlossaryToMarkdown(data: GlossaryData): string {
  const activeTerms = data.terms.filter((t) => !t.archived);
  const lines: string[] = [
    '# LexiNote · 专业名词大白话词典',
    '',
    `> 导出时间：${new Date().toLocaleString('zh-CN')} · 共收录 ${activeTerms.length} 条有效词条`,
    '',
  ];

  const sortedDomains = [...data.domains].sort((a, b) => a.order - b.order);

  for (const domain of sortedDomains) {
    const domainTerms = filterAndSortTerms(
      data.terms,
      { type: 'domain', domainId: domain.id },
      '',
      'manual'
    );
    if (domainTerms.length === 0) continue;

    lines.push(`## ${domain.name}（${domainTerms.length}）`);
    lines.push('');

    for (const item of domainTerms) {
      const badges: string[] = [];
      if (item.pinned) badges.push('置顶');
      if (item.favorite) badges.push('收藏');
      const badgeText = badges.length > 0 ? ` · [${badges.join(' / ')}]` : '';
      const heading = item.zhTranslation
        ? `### ${item.zhTranslation}（${item.term}）${badgeText}`
        : `### ${item.term}${badgeText}`;

      lines.push(heading);
      lines.push('');
      lines.push(item.plainExplanation || '（暂无大白话解释）');
      lines.push('');
      if (item.tags.length > 0) {
        lines.push(`- **标签**：${item.tags.map((t) => `\`#${t}\``).join(' ')}`);
      }
      if (item.note) {
        lines.push(`- **补充备注**：${item.note}`);
      }
      if (item.tags.length > 0 || item.note) {
        lines.push('');
      }
    }
  }

  return lines.join('\n');
}

export function parseAIResponse(rawText: string): AIGenerateResult {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('模型返回内容不是有效的 JSON 结构，请稍后重试。');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    throw new Error('无法解析模型返回的 JSON 内容，请稍后重试。');
  }

  const zhTranslation =
    typeof parsed.zhTranslation === 'string'
      ? parsed.zhTranslation.trim()
      : typeof parsed.zh === 'string'
        ? parsed.zh.trim()
        : '';

  const plainExplanation =
    typeof parsed.plainExplanation === 'string'
      ? parsed.plainExplanation.trim()
      : typeof parsed.explanation === 'string'
        ? parsed.explanation.trim()
        : '';

  const noteSuggestion =
    typeof parsed.noteSuggestion === 'string'
      ? parsed.noteSuggestion.trim()
      : typeof parsed.note === 'string'
        ? parsed.note.trim()
        : '';

  if (!zhTranslation && !plainExplanation) {
    throw new Error('模型返回结果缺少中文译名与大白话解释，请检查模型配置或重试。');
  }

  return {
    zhTranslation,
    plainExplanation,
    noteSuggestion,
  };
}
