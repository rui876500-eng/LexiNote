import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import {
  deleteDomainSafely,
  deleteTermWithTombstone,
  extractTagCounts,
  filterAndSortTerms,
  normalizeGroupOrders,
  reorderTermsWithinGroup,
  sanitizeFilterForData,
  syncMergeGlossaryData,
  toggleTermArchived,
  toggleTermCollapsed,
  toggleTermPin,
} from '../shared/termLogic';
import {
  deriveThemeVariables,
  getRelativeLuminance,
  normalizePreferences,
  resolveActiveThemeColors,
} from '../shared/themePalette';
import {
  AISettingsPublic,
  DataStatusInfo,
  DEFAULT_UI_PREFERENCES,
  DomainItem,
  FilterView,
  GlossaryData,
  PresetThemeId,
  SortMode,
  SyncSettingsPublic,
  TermEntry,
  TermRelation,
  UIPreferences,
  UNCATEGORIZED_DOMAIN_ID,
} from '../shared/types';
import { lexinoteApi } from './api';
import { ResizableDivider } from './components/ResizableDivider';
import { SettingsModal, SyncActionOutcome } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { PopoverAnchorRect, TermActionDrawer } from './components/TermActionDrawer';
import { TermDetail, TermDraft } from './components/TermDetail';
import { TermList } from './components/TermList';
import { resolveMobileBackAction } from './utils/backNavigation';
import { applyNativeSystemChrome } from './utils/systemChrome';

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(query).matches : false
  );

  useEffect(() => {
    const mq = window.matchMedia(query);
    const handler = (e: MediaQueryListEvent) => setMatches(e.matches);
    setMatches(mq.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [query]);

  return matches;
}

export const App: React.FC = () => {
  const isMobile = useMediaQuery('(max-width: 767px)');
  const systemPrefersDark = useMediaQuery('(prefers-color-scheme: dark)');

  const [glossary, setGlossary] = useState<GlossaryData>({
    schemaVersion: 1,
    domains: [],
    terms: [],
    deletedIds: {},
  });
  const [dataStatus, setDataStatus] = useState<DataStatusInfo | null>(null);
  const [prefs, setPrefs] = useState<UIPreferences>(DEFAULT_UI_PREFERENCES);
  const [aiSettings, setAiSettings] = useState<AISettingsPublic | null>(null);
  const [syncSettings, setSyncSettings] = useState<SyncSettingsPublic | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const [filter, setFilter] = useState<FilterView>({ type: 'all' });
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  // Mobile-specific UI state (no bottom bar; stacked overlays keep TermList scroll alive!)
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [actionDrawerTermId, setActionDrawerTermId] = useState<string | null>(null);
  const [actionAnchorRect, setActionAnchorRect] = useState<PopoverAnchorRect | null>(null);
  const [reorderMode, setReorderMode] = useState(false);

  const openTermActionMenu = useCallback((term: TermEntry, anchor: PopoverAnchorRect) => {
    setActionDrawerTermId(term.id);
    setActionAnchorRect(anchor);
  }, []);

  const closeTermActionMenu = useCallback(() => {
    setActionDrawerTermId(null);
    setActionAnchorRect(null);
  }, []);

  // Unsaved draft protection state
  const [editorDirty, setEditorDirty] = useState(false);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [returnToListOnCancelEdit, setReturnToListOnCancelEdit] = useState(false);
  const pendingNavActionRef = useRef<(() => void) | null>(null);

  // Settings modal / full-screen state
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'appearance' | 'sync' | 'ai'>('appearance');
  const [toast, setToast] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const mobileBaseLayerRef = useRef<HTMLDivElement | null>(null);
  const prefsSaveTimer = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);
  const lastViewedIdRef = useRef<string | null>(null);

  // Concurrency-safe sync refs
  const glossaryRef = useRef<GlossaryData>(glossary);
  glossaryRef.current = glossary;
  const glossaryMutationVersionRef = useRef(0);
  const syncInFlightRef = useRef(false);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Load initial data, preferences, AI & Sync settings
  useEffect(() => {
    let active = true;
    (async () => {
      const [gRes, pRes, aRes, sRes] = await Promise.all([
        lexinoteApi.loadGlossary(),
        lexinoteApi.loadPreferences(),
        lexinoteApi.getAISettings(),
        lexinoteApi.getSyncSettings(),
      ]);
      if (!active) return;

      const resolvedPrefs =
        pRes.ok && pRes.data ? normalizePreferences(pRes.data) : DEFAULT_UI_PREFERENCES;
      setPrefs(resolvedPrefs);
      if (aRes.ok && aRes.data) setAiSettings(aRes.data);
      if (sRes.ok && sRes.data) setSyncSettings(sRes.data);

      if (gRes.ok && gRes.data) {
        setGlossary(gRes.data.data);
        setDataStatus(gRes.data.status);
        const initialList = filterAndSortTerms(
          gRes.data.data.terms,
          { type: 'all' },
          '',
          resolvedPrefs.sortMode
        );
        if (initialList.length > 0) {
          setSelectedId(initialList[0].id);
          if (typeof window === 'undefined' || !window.matchMedia('(max-width: 767px)').matches) {
            lastViewedIdRef.current = initialList[0].id;
          }
        }
      } else if (!gRes.ok) {
        notify(gRes.error ?? '读取本地词库失败');
      }
      setLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, [notify]);

  // Dynamically apply resolved theme CSS variables, color-scheme, font scale & native Android chrome
  useEffect(() => {
    const activeColors = resolveActiveThemeColors(prefs, systemPrefersDark);
    const vars = deriveThemeVariables(activeColors);
    const root = document.documentElement;
    for (const [key, val] of Object.entries(vars)) {
      root.style.setProperty(key, val);
    }
    const isDarkCanvas = getRelativeLuminance(activeColors.canvas) < 0.32;
    root.style.colorScheme = isDarkCanvas ? 'dark' : 'light';
    root.setAttribute('data-font', prefs.fontScale);

    document.querySelectorAll('meta[name="theme-color"]').forEach((metaTheme) => {
      metaTheme.setAttribute('content', activeColors.canvas);
    });

    if (Capacitor.isNativePlatform()) {
      void applyNativeSystemChrome({
        topColor: activeColors.canvas,
        bottomColor: activeColors.canvas,
        darkTop: isDarkCanvas,
        darkBottom: isDarkCanvas,
      });
    }
  }, [prefs, systemPrefersDark]);

  const schedulePrefsSave = useCallback((nextPrefs: UIPreferences) => {
    if (prefsSaveTimer.current) window.clearTimeout(prefsSaveTimer.current);
    prefsSaveTimer.current = window.setTimeout(() => {
      void lexinoteApi.savePreferences(nextPrefs);
    }, 200);
  }, []);

  const updatePreferences = useCallback(
    (patch: Partial<UIPreferences>) => {
      setPrefs((prev) => {
        const next = normalizePreferences({ ...prev, ...patch });
        schedulePrefsSave(next);
        return next;
      });
    },
    [schedulePrefsSave]
  );

  const persistGlossary = useCallback(
    (updater: (prev: GlossaryData) => GlossaryData) => {
      glossaryMutationVersionRef.current += 1;
      setGlossary((prev) => {
        const next = updater(prev);
        glossaryRef.current = next;
        void lexinoteApi.saveGlossary(next).then((res) => {
          if (res.ok && res.data) {
            setDataStatus(res.data);
          } else if (!res.ok) {
            notify(res.error ?? '保存失败');
          }
        });
        return next;
      });
    },
    [notify]
  );

  const exitEditImmediately = useCallback(() => {
    const pendingAction = pendingNavActionRef.current;
    pendingNavActionRef.current = null;
    setDiscardConfirmOpen(false);
    setEditorDirty(false);
    const shouldReturnToList = isMobile && returnToListOnCancelEdit;
    setIsCreating(false);
    setIsEditing(false);
    setReturnToListOnCancelEdit(false);

    if (pendingAction) {
      pendingAction();
      return;
    }
    if (shouldReturnToList) {
      setMobileDetailOpen(false);
    }
  }, [isMobile, returnToListOnCancelEdit]);

  const closeDiscardConfirm = useCallback(() => {
    pendingNavActionRef.current = null;
    setDiscardConfirmOpen(false);
  }, []);

  const guardUnsavedEdit = useCallback(
    (action: () => void) => {
      if ((isCreating || isEditing) && editorDirty) {
        pendingNavActionRef.current = action;
        setDiscardConfirmOpen(true);
        return;
      }
      pendingNavActionRef.current = null;
      action();
    },
    [isCreating, isEditing, editorDirty]
  );

  const requestCancelEdit = useCallback(() => {
    pendingNavActionRef.current = null;
    if (editorDirty) {
      setDiscardConfirmOpen(true);
      return;
    }
    exitEditImmediately();
  }, [editorDirty, exitEditImmediately]);

  // Native Android hardware Back button handling:
  // Registered ONCE on mount and delegated via ref so listener teardown/re-registration races never happen.
  const backHandlerRef = useRef<() => void>(() => undefined);
  backHandlerRef.current = () => {
    const action = resolveMobileBackAction({
      discardConfirmOpen,
      actionDrawerOpen: actionDrawerTermId !== null,
      navDrawerOpen: mobileDrawerOpen,
      settingsOpen,
      editingOrCreating: isCreating || isEditing,
      detailOpen: mobileDetailOpen,
      reorderMode,
      hasSearchQuery: searchQuery.trim().length > 0,
      filterType: filter.type,
    });

    switch (action) {
      case 'close-discard-confirm':
        closeDiscardConfirm();
        break;
      case 'close-action-drawer':
        setActionDrawerTermId(null);
        break;
      case 'close-nav-drawer':
        setMobileDrawerOpen(false);
        break;
      case 'close-settings':
        setSettingsOpen(false);
        break;
      case 'request-exit-edit':
        requestCancelEdit();
        break;
      case 'close-detail':
        setMobileDetailOpen(false);
        break;
      case 'exit-reorder':
        setReorderMode(false);
        break;
      case 'clear-search':
        setSearchQuery('');
        break;
      case 'reset-filter':
        setFilter({ type: 'all' });
        break;
      case 'minimize-app':
        void CapApp.minimizeApp();
        break;
    }
  };

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let disposed = false;
    let handle: { remove: () => Promise<void> } | null = null;

    void CapApp.addListener('backButton', () => {
      backHandlerRef.current();
    }).then((h) => {
      if (disposed) {
        void h.remove();
      } else {
        handle = h;
      }
    });

    return () => {
      disposed = true;
      void handle?.remove();
    };
  }, []);

  const domainsById = useMemo(() => {
    const map: Record<string, DomainItem> = {};
    for (const d of glossary.domains) map[d.id] = d;
    return map;
  }, [glossary.domains]);

  const activeTerms = useMemo(
    () => glossary.terms.filter((t) => !t.archived),
    [glossary.terms]
  );

  const domainCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const t of activeTerms) {
      map[t.domainId] = (map[t.domainId] ?? 0) + 1;
    }
    return map;
  }, [activeTerms]);

  const pinnedCount = useMemo(() => activeTerms.filter((t) => t.pinned).length, [activeTerms]);
  const favoriteCount = useMemo(() => activeTerms.filter((t) => t.favorite).length, [activeTerms]);
  const archivedCount = useMemo(
    () => glossary.terms.filter((t) => t.archived).length,
    [glossary.terms]
  );

  const tagCounts = useMemo(() => extractTagCounts(glossary.terms), [glossary.terms]);
  const allTags = useMemo(() => tagCounts.map((t) => t.tag), [tagCounts]);

  const visibleTerms = useMemo(
    () => filterAndSortTerms(glossary.terms, filter, searchQuery, prefs.sortMode),
    [glossary.terms, filter, searchQuery, prefs.sortMode]
  );

  const selectedTerm = useMemo(
    () => glossary.terms.find((t) => t.id === selectedId) ?? null,
    [glossary.terms, selectedId]
  );

  const actionDrawerTerm = useMemo(
    () => (actionDrawerTermId ? glossary.terms.find((t) => t.id === actionDrawerTermId) ?? null : null),
    [glossary.terms, actionDrawerTermId]
  );

  const viewTitle = useMemo(() => {
    switch (filter.type) {
      case 'all':
        return '全部词条';
      case 'pinned':
        return '已置顶';
      case 'favorite':
        return '我的收藏';
      case 'archived':
        return '归档箱';
      case 'domain':
        return domainsById[filter.domainId]?.name ?? '领域';
      case 'tag':
        return `#${filter.tag}`;
    }
  }, [filter, domainsById]);

  // Concurrency-safe Gist two-way sync (guards double-click & preserves local edits made while syncing)
  const handleRunSync = useCallback(async (): Promise<SyncActionOutcome> => {
    if (syncInFlightRef.current) {
      return { ok: false, message: '同步正在进行中，请稍候...' };
    }
    syncInFlightRef.current = true;
    setSyncing(true);

    const startVersion = glossaryMutationVersionRef.current;
    const snapshot = glossaryRef.current;

    try {
      const res = await lexinoteApi.syncNow(snapshot);
      if (!res.ok || !res.data) {
        const errMsg = res.error ?? '同步失败，请检查网络或 Token 权限';
        notify(errMsg);
        return { ok: false, message: errMsg };
      }

      let finalData = res.data.data;
      let finalStatus = res.data.status;

      // If local edits happened while network sync was in flight, re-merge cleanly instead of clobbering
      if (glossaryMutationVersionRef.current !== startVersion) {
        const { merged } = syncMergeGlossaryData(glossaryRef.current, res.data.data);
        finalData = merged;
        const saved = await lexinoteApi.saveGlossary(merged);
        if (saved.ok && saved.data) {
          finalStatus = saved.data;
        }
      }

      glossaryRef.current = finalData;
      setGlossary(finalData);
      setDataStatus(finalStatus);
      setFilter((prev) => sanitizeFilterForData(prev, finalData));
      setSyncSettings((prev) => ({
        gistId: res.data!.gistId,
        hasToken: true,
        lastSyncedAt: res.data!.syncedAt,
        storageEncrypted: prev?.storageEncrypted ?? false,
      }));
      notify(res.data.summary);
      return { ok: true, message: res.data.summary };
    } finally {
      syncInFlightRef.current = false;
      setSyncing(false);
    }
  }, [notify]);

  const handleSelectTermImmediate = useCallback(
    (id: string) => {
      setIsCreating(false);
      setIsEditing(false);
      setDiscardConfirmOpen(false);
      setEditorDirty(false);
      setReturnToListOnCancelEdit(false);
      setSelectedId(id);
      if (isMobile) {
        setMobileDetailOpen(true);
      }

      if (lastViewedIdRef.current !== id) {
        lastViewedIdRef.current = id;
        persistGlossary((prev) => ({
          ...prev,
          terms: prev.terms.map((t) =>
            t.id === id ? { ...t, viewCount: t.viewCount + 1 } : t
          ),
        }));
      }
    },
    [isMobile, persistGlossary]
  );

  const handleSelectTerm = useCallback(
    (id: string) => {
      guardUnsavedEdit(() => handleSelectTermImmediate(id));
    },
    [guardUnsavedEdit, handleSelectTermImmediate]
  );

  const handleStartNewTerm = useCallback(() => {
    guardUnsavedEdit(() => {
      setDiscardConfirmOpen(false);
      setEditorDirty(false);
      setReturnToListOnCancelEdit(isMobile && !mobileDetailOpen);
      setReorderMode(false);
      setMobileDrawerOpen(false);
      setActionDrawerTermId(null);
      setSettingsOpen(false);
      setIsCreating(true);
      setIsEditing(false);
      if (isMobile) {
        setMobileDetailOpen(true);
      }
    });
  }, [guardUnsavedEdit, isMobile, mobileDetailOpen]);

  // Desktop global shortcuts (disabled while Settings modal is open)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (settingsOpen) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (key === 'b' && !isMobile) {
        e.preventDefault();
        updatePreferences({ sidebarCollapsed: !prefs.sidebarCollapsed });
      } else if (key === 'n') {
        e.preventDefault();
        handleStartNewTerm();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen, isMobile, prefs.sidebarCollapsed, updatePreferences, handleStartNewTerm]);

  const handleSaveDraft = useCallback(
    (draft: TermDraft) => {
      const now = new Date().toISOString();
      const pendingAction = pendingNavActionRef.current;
      pendingNavActionRef.current = null;
      setDiscardConfirmOpen(false);
      setEditorDirty(false);
      setReturnToListOnCancelEdit(false);

      if (isCreating) {
        const newId = createId('term');
        persistGlossary((prev) => {
          const safeDomainId = prev.domains.some((d) => d.id === draft.domainId)
            ? draft.domainId
            : UNCATEGORIZED_DOMAIN_ID;
          const newEntry: TermEntry = {
            id: newId,
            term: draft.term,
            zhTranslation: draft.zhTranslation,
            plainExplanation: draft.plainExplanation,
            domainId: safeDomainId,
            tags: draft.tags,
            note: draft.note,
            pinned: draft.pinned,
            favorite: draft.favorite,
            collapsed: false,
            archived: false,
            order: -1,
            viewCount: 1,
            createdAt: now,
            updatedAt: now,
          };
          return {
            ...prev,
            terms: normalizeGroupOrders([newEntry, ...prev.terms]),
          };
        });
        setIsCreating(false);
        notify('词条已收录');
        if (pendingAction) {
          pendingAction();
        } else {
          setSelectedId(newId);
          lastViewedIdRef.current = newId;
          if (isMobile) {
            setMobileDetailOpen(true);
          }
        }
      } else if (draft.id) {
        persistGlossary((prev) => {
          const safeDomainId = prev.domains.some((d) => d.id === draft.domainId)
            ? draft.domainId
            : UNCATEGORIZED_DOMAIN_ID;
          return {
            ...prev,
            terms: normalizeGroupOrders(
              prev.terms.map((t) =>
                t.id === draft.id
                  ? {
                      ...t,
                      term: draft.term,
                      zhTranslation: draft.zhTranslation,
                      plainExplanation: draft.plainExplanation,
                      domainId: safeDomainId,
                      tags: draft.tags,
                      note: draft.note,
                      pinned: draft.pinned,
                      favorite: draft.favorite,
                      order: t.pinned !== draft.pinned ? -1 : t.order,
                      updatedAt: now,
                    }
                  : t
              )
            ),
          };
        });
        setIsEditing(false);
        notify('修改已保存');
        if (pendingAction) {
          pendingAction();
        }
      }
    },
    [isCreating, isMobile, persistGlossary, notify]
  );

  const handleDeleteTerm = useCallback(
    (id: string) => {
      const remainingVisible = visibleTerms.filter((t) => t.id !== id);
      persistGlossary((prev) => deleteTermWithTombstone(prev, id));
      setIsEditing(false);
      setEditorDirty(false);
      setDiscardConfirmOpen(false);
      setActionDrawerTermId(null);
      setSelectedId(remainingVisible[0]?.id ?? null);
      if (isMobile) setMobileDetailOpen(false);
      notify('词条已彻底删除');
    },
    [visibleTerms, isMobile, persistGlossary, notify]
  );

  const handleTogglePin = useCallback(
    (id: string) => {
      const target = glossaryRef.current.terms.find((t) => t.id === id);
      persistGlossary((prev) => ({
        ...prev,
        terms: toggleTermPin(prev.terms, id),
      }));
      if (target) {
        notify(target.pinned ? '已取消置顶' : '已置顶词条');
      }
    },
    [persistGlossary, notify]
  );

  const handleToggleFavorite = useCallback(
    (id: string) => {
      const target = glossaryRef.current.terms.find((t) => t.id === id);
      const now = new Date().toISOString();
      persistGlossary((prev) => ({
        ...prev,
        terms: prev.terms.map((t) =>
          t.id === id ? { ...t, favorite: !t.favorite, updatedAt: now } : t
        ),
      }));
      if (target) {
        notify(target.favorite ? '已取消收藏' : '已加入我的收藏');
      }
    },
    [persistGlossary, notify]
  );

  const handleToggleCollapsed = useCallback(
    (id: string) => {
      const target = glossaryRef.current.terms.find((t) => t.id === id);
      persistGlossary((prev) => ({
        ...prev,
        terms: toggleTermCollapsed(prev.terms, id),
      }));
      if (target) {
        notify(target.collapsed ? '已恢复到主列表' : '已折叠到底部小箭头收纳');
      }
    },
    [persistGlossary, notify]
  );

  const handleToggleArchived = useCallback(
    (id: string) => {
      const target = glossaryRef.current.terms.find((t) => t.id === id);
      persistGlossary((prev) => ({
        ...prev,
        terms: toggleTermArchived(prev.terms, id),
      }));
      if (target) {
        const nextArchived = !target.archived;
        notify(nextArchived ? '已移入归档箱隐藏' : '已从归档箱恢复显示');
        if (nextArchived && filter.type !== 'archived' && isMobile && selectedId === id) {
          setMobileDetailOpen(false);
        }
      }
    },
    [filter.type, isMobile, selectedId, persistGlossary, notify]
  );

  const handleReorder = useCallback(
    (activeId: string, overId: string) => {
      persistGlossary((prev) => ({
        ...prev,
        terms: reorderTermsWithinGroup(prev.terms, activeId, overId),
      }));
    },
    [persistGlossary]
  );

  const handleUpdateRelations = useCallback(
    (termId: string, nextRelations: TermRelation[]) => {
      const now = new Date().toISOString();
      persistGlossary((prev) => ({
        ...prev,
        terms: prev.terms.map((t) =>
          t.id === termId
            ? {
                ...t,
                relations: nextRelations.length > 0 ? nextRelations : undefined,
                updatedAt: now,
              }
            : t
        ),
      }));
    },
    [persistGlossary]
  );

  const handleAddDomain = useCallback(
    (name: string, color: string): DomainItem => {
      const newDomain: DomainItem = {
        id: createId('domain'),
        name,
        color,
        order: glossaryRef.current.domains.length,
      };
      persistGlossary((prev) => ({
        ...prev,
        domains: [...prev.domains, newDomain],
      }));
      notify(`已新增领域「${name}」`);
      return newDomain;
    },
    [persistGlossary, notify]
  );

  const handleUpdateDomain = useCallback(
    (id: string, name: string, color: string) => {
      persistGlossary((prev) => ({
        ...prev,
        domains: prev.domains.map((d) => (d.id === id ? { ...d, name, color } : d)),
      }));
    },
    [persistGlossary]
  );

  const handleDeleteDomain = useCallback(
    (id: string) => {
      persistGlossary((prev) => deleteDomainSafely(prev, id));
      if (filter.type === 'domain' && filter.domainId === id) {
        setFilter({ type: 'all' });
        setSearchQuery('');
      }
      notify('已删除领域，原词条已安全归入「未分类」');
    },
    [filter, persistGlossary, notify]
  );

  const handleSelectFilter = useCallback(
    (next: FilterView) => {
      guardUnsavedEdit(() => {
        setFilter(next);
        setSearchQuery('');
        setReorderMode(false);
        setIsCreating(false);
        setIsEditing(false);
        setEditorDirty(false);
        setDiscardConfirmOpen(false);
        setReturnToListOnCancelEdit(false);
        if (isMobile) {
          setMobileDrawerOpen(false);
          setMobileDetailOpen(false);
        }
      });
    },
    [guardUnsavedEdit, isMobile]
  );

  const handleDataReplaced = useCallback(
    (nextData: GlossaryData, nextStatus: DataStatusInfo, message: string) => {
      glossaryRef.current = nextData;
      setGlossary(nextData);
      setDataStatus(nextStatus);
      setSearchQuery('');
      setReorderMode(false);
      setFilter((prev) => sanitizeFilterForData(prev, nextData));
      setSelectedId(nextData.terms.find((t) => !t.archived)?.id ?? nextData.terms[0]?.id ?? null);
      setIsCreating(false);
      setIsEditing(false);
      setEditorDirty(false);
      setDiscardConfirmOpen(false);
      if (isMobile) {
        setMobileDetailOpen(false);
      }
      notify(message);
    },
    [isMobile, notify]
  );

  const defaultNewDomainId =
    filter.type === 'domain'
      ? filter.domainId
      : glossary.domains[0]?.id ?? UNCATEGORIZED_DOMAIN_ID;

  const showMobileDetail = mobileDetailOpen || isCreating || isEditing;
  const mobileOverlayOpen =
    showMobileDetail || settingsOpen || mobileDrawerOpen || actionDrawerTerm !== null;

  // Blur any focused control inside the obscured base TermList layer before aria-hidden/inert applies
  useEffect(() => {
    if (isMobile && mobileOverlayOpen && document.activeElement instanceof HTMLElement) {
      if (mobileBaseLayerRef.current?.contains(document.activeElement)) {
        document.activeElement.blur();
      }
    }
  }, [isMobile, mobileOverlayOpen]);

  if (!loaded) {
    return (
      <div
        className="flex h-full w-full items-center justify-center text-[13.5px]"
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-muted)' }}
      >
        正在加载 LexiNote...
      </div>
    );
  }

  // ==================== MOBILE MINIMALIST FLOW (< 768px) ====================
  if (isMobile) {
    return (
      <div
        className="relative h-full w-full overflow-hidden"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        {/* Base Layer: TermList stays mounted permanently so scroll & collapsedOpen never reset */}
        <div
          ref={mobileBaseLayerRef}
          className="h-full w-full"
          aria-hidden={mobileOverlayOpen}
          inert={mobileOverlayOpen}
        >
          <TermList
            width={0}
            isMobile
            isArchivedView={filter.type === 'archived'}
            sidebarCollapsed={false}
            viewTitle={viewTitle}
            terms={visibleTerms}
            domainsById={domainsById}
            selectedId={null}
            activeActionTermId={actionDrawerTermId}
            searchQuery={searchQuery}
            sortMode={prefs.sortMode}
            reorderMode={reorderMode}
            hasSyncToken={Boolean(syncSettings?.hasToken)}
            syncing={syncing}
            searchInputRef={searchInputRef}
            onExpandSidebar={() => {
              setReorderMode(false);
              setMobileDrawerOpen(true);
            }}
            onSearchChange={setSearchQuery}
            onSortModeChange={(sortMode: SortMode) => {
              if (sortMode !== 'manual') setReorderMode(false);
              updatePreferences({ sortMode });
            }}
            onToggleReorderMode={setReorderMode}
            onSelectTerm={handleSelectTerm}
            onOpenTermActions={openTermActionMenu}
            onNewTerm={handleStartNewTerm}
            onTogglePin={handleTogglePin}
            onToggleFavorite={handleToggleFavorite}
            onToggleCollapsed={handleToggleCollapsed}
            onToggleArchived={handleToggleArchived}
            onReorder={handleReorder}
            onQuickSync={() => void handleRunSync()}
          />
        </div>

        {/* Stacked Full-Screen Reading / Editing Layer */}
        {showMobileDetail && (
          <div
            className="absolute inset-0 z-20 flex flex-col overflow-hidden"
            style={{ backgroundColor: 'var(--bg-canvas)' }}
          >
            <TermDetail
              term={selectedTerm}
              isMobile
              isCreating={isCreating}
              isEditing={isEditing}
              defaultDomainId={defaultNewDomainId}
              domains={glossary.domains}
              domainsById={domainsById}
              allTerms={glossary.terms}
              allTags={allTags}
              aiSettings={aiSettings}
              discardConfirmOpen={discardConfirmOpen}
              shortcutsDisabled={settingsOpen || mobileDrawerOpen || actionDrawerTerm !== null}
              onDirtyChange={setEditorDirty}
              onRequestCancelEdit={requestCancelEdit}
              onCloseDiscardConfirm={closeDiscardConfirm}
              onConfirmDiscardEdit={exitEditImmediately}
              onBackMobile={() => {
                setMobileDetailOpen(false);
              }}
              onOpenMobileActions={openTermActionMenu}
              actionMenuOpen={actionDrawerTermId !== null && showMobileDetail}
              onQuickAddDomain={handleAddDomain}
              onStartEdit={() => {
                setReturnToListOnCancelEdit(false);
                setIsCreating(false);
                setIsEditing(true);
              }}
              onCancelEdit={exitEditImmediately}
              onSaveDraft={handleSaveDraft}
              onDeleteTerm={handleDeleteTerm}
              onTogglePin={handleTogglePin}
              onToggleFavorite={handleToggleFavorite}
              onToggleCollapsed={handleToggleCollapsed}
              onToggleArchived={handleToggleArchived}
              onUpdateRelations={handleUpdateRelations}
              onJumpToTerm={handleSelectTerm}
              onSelectTag={(tag) => {
                handleSelectFilter({ type: 'tag', tag });
              }}
              onNewTerm={handleStartNewTerm}
              onNotify={notify}
            />
          </div>
        )}

        {/* Stacked Full-Screen Settings Layer */}
        {settingsOpen && (
          <div
            className="absolute inset-0 z-30 flex flex-col overflow-hidden"
            style={{ backgroundColor: 'var(--bg-canvas)' }}
          >
            <SettingsModal
              open={settingsOpen}
              fullScreen
              initialTab={settingsTab}
              preferences={prefs}
              systemPrefersDark={systemPrefersDark}
              dataStatus={dataStatus}
              glossaryData={glossary}
              aiSettings={aiSettings}
              syncSettings={syncSettings}
              syncing={syncing}
              onClose={() => setSettingsOpen(false)}
              onUpdatePreferences={updatePreferences}
              onResetLayout={() => undefined}
              onDataReplaced={handleDataReplaced}
              onAISettingsUpdated={setAiSettings}
              onSyncSettingsUpdated={setSyncSettings}
              onRunSync={handleRunSync}
              onNotify={notify}
            />
          </div>
        )}

        {/* Left Slide-Out Navigation Drawer ('☰') */}
        {mobileDrawerOpen && (
          <div
            className="fixed inset-0 z-40 flex animate-backdrop-in"
            style={{ backgroundColor: 'rgba(0, 0, 0, 0.42)' }}
            onClick={() => setMobileDrawerOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="主导航抽屉"
          >
            <div
              className="animate-drawer-left h-full w-[82vw] max-w-[320px] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <Sidebar
                width={0}
                drawerMode
                domains={glossary.domains}
                totalCount={activeTerms.length}
                pinnedCount={pinnedCount}
                favoriteCount={favoriteCount}
                archivedCount={archivedCount}
                domainCounts={domainCounts}
                tagCounts={tagCounts}
                filter={filter}
                themeMode={prefs.themeMode}
                presetTheme={prefs.theme}
                hasSyncToken={Boolean(syncSettings?.hasToken)}
                syncing={syncing}
                onSelectFilter={handleSelectFilter}
                onCloseDrawer={() => setMobileDrawerOpen(false)}
                onAddDomain={handleAddDomain}
                onUpdateDomain={handleUpdateDomain}
                onDeleteDomain={handleDeleteDomain}
                onQuickPresetTheme={(theme: PresetThemeId) =>
                  updatePreferences({ themeMode: 'preset', theme })
                }
                onQuickSystemTheme={() => updatePreferences({ themeMode: 'system' })}
                onQuickSync={() => void handleRunSync()}
                onOpenSettings={() => {
                  setMobileDrawerOpen(false);
                  setSettingsTab('appearance');
                  setSettingsOpen(true);
                }}
              />
            </div>
          </div>
        )}

        {/* Contextual Anchored Quick-Action Popover Menu (opens right at the triggering '⋯') */}
        <TermActionDrawer
          term={actionDrawerTerm}
          domain={actionDrawerTerm ? domainsById[actionDrawerTerm.domainId] : undefined}
          anchorRect={actionAnchorRect}
          onClose={closeTermActionMenu}
          onTogglePin={handleTogglePin}
          onToggleFavorite={handleToggleFavorite}
          onToggleCollapsed={handleToggleCollapsed}
          onToggleArchived={handleToggleArchived}
          onEditTerm={(t) => {
            setSelectedId(t.id);
            setReturnToListOnCancelEdit(!mobileDetailOpen);
            setIsCreating(false);
            setIsEditing(true);
            setMobileDetailOpen(true);
          }}
          onDeleteTerm={handleDeleteTerm}
          onNotify={notify}
        />

        {/* Wrapped Responsive Mobile Toast */}
        {toast && (
          <div
            className="fixed bottom-5 left-1/2 z-50 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl px-4 py-2.5 text-center text-[13px] leading-snug break-words shadow-lg"
            style={{
              backgroundColor: 'var(--text-primary)',
              color: 'var(--bg-canvas)',
            }}
          >
            {toast}
          </div>
        )}
      </div>
    );
  }

  // ==================== DESKTOP THREE-COLUMN LAYOUT ====================
  return (
    <div className="flex h-full w-full overflow-hidden">
      {!prefs.sidebarCollapsed && (
        <>
          <Sidebar
            width={prefs.sidebarWidth}
            domains={glossary.domains}
            totalCount={activeTerms.length}
            pinnedCount={pinnedCount}
            favoriteCount={favoriteCount}
            archivedCount={archivedCount}
            domainCounts={domainCounts}
            tagCounts={tagCounts}
            filter={filter}
            themeMode={prefs.themeMode}
            presetTheme={prefs.theme}
            hasSyncToken={Boolean(syncSettings?.hasToken)}
            syncing={syncing}
            onSelectFilter={handleSelectFilter}
            onCollapse={() => updatePreferences({ sidebarCollapsed: true })}
            onAddDomain={handleAddDomain}
            onUpdateDomain={handleUpdateDomain}
            onDeleteDomain={handleDeleteDomain}
            onQuickPresetTheme={(theme: PresetThemeId) =>
              updatePreferences({ themeMode: 'preset', theme })
            }
            onQuickSystemTheme={() => updatePreferences({ themeMode: 'system' })}
            onQuickSync={() => void handleRunSync()}
            onOpenSettings={() => {
              setSettingsTab('appearance');
              setSettingsOpen(true);
            }}
          />
          <ResizableDivider
            ariaLabel="拖拽调整左侧栏宽度"
            onResize={(deltaX) =>
              updatePreferences({ sidebarWidth: prefs.sidebarWidth + deltaX })
            }
          />
        </>
      )}

      <TermList
        width={prefs.listWidth}
        isArchivedView={filter.type === 'archived'}
        sidebarCollapsed={prefs.sidebarCollapsed}
        viewTitle={viewTitle}
        terms={visibleTerms}
        domainsById={domainsById}
        selectedId={isCreating ? null : selectedId}
        searchQuery={searchQuery}
        sortMode={prefs.sortMode}
        searchInputRef={searchInputRef}
        onExpandSidebar={() => updatePreferences({ sidebarCollapsed: false })}
        onSearchChange={setSearchQuery}
        onSortModeChange={(sortMode: SortMode) => updatePreferences({ sortMode })}
        onSelectTerm={handleSelectTerm}
        onNewTerm={handleStartNewTerm}
        onTogglePin={handleTogglePin}
        onToggleFavorite={handleToggleFavorite}
        onToggleCollapsed={handleToggleCollapsed}
        onToggleArchived={handleToggleArchived}
        onReorder={handleReorder}
      />

      <ResizableDivider
        ariaLabel="拖拽调整词条列表宽度"
        onResize={(deltaX) => updatePreferences({ listWidth: prefs.listWidth + deltaX })}
      />

      <TermDetail
        term={selectedTerm}
        isCreating={isCreating}
        isEditing={isEditing}
        defaultDomainId={defaultNewDomainId}
        domains={glossary.domains}
        domainsById={domainsById}
        allTerms={glossary.terms}
        allTags={allTags}
        aiSettings={aiSettings}
        discardConfirmOpen={discardConfirmOpen}
        shortcutsDisabled={settingsOpen}
        onDirtyChange={setEditorDirty}
        onRequestCancelEdit={requestCancelEdit}
        onCloseDiscardConfirm={closeDiscardConfirm}
        onConfirmDiscardEdit={exitEditImmediately}
        onQuickAddDomain={handleAddDomain}
        onStartEdit={() => {
          setReturnToListOnCancelEdit(false);
          setIsCreating(false);
          setIsEditing(true);
        }}
        onCancelEdit={exitEditImmediately}
        onSaveDraft={handleSaveDraft}
        onDeleteTerm={handleDeleteTerm}
        onTogglePin={handleTogglePin}
        onToggleFavorite={handleToggleFavorite}
        onToggleCollapsed={handleToggleCollapsed}
        onToggleArchived={handleToggleArchived}
        onUpdateRelations={handleUpdateRelations}
        onJumpToTerm={handleSelectTerm}
        onSelectTag={(tag) => handleSelectFilter({ type: 'tag', tag })}
        onNewTerm={handleStartNewTerm}
        onNotify={notify}
      />

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        preferences={prefs}
        systemPrefersDark={systemPrefersDark}
        dataStatus={dataStatus}
        glossaryData={glossary}
        aiSettings={aiSettings}
        syncSettings={syncSettings}
        syncing={syncing}
        onClose={() => setSettingsOpen(false)}
        onUpdatePreferences={updatePreferences}
        onResetLayout={() =>
          updatePreferences({
            sidebarCollapsed: false,
            sidebarWidth: DEFAULT_UI_PREFERENCES.sidebarWidth,
            listWidth: DEFAULT_UI_PREFERENCES.listWidth,
          })
        }
        onDataReplaced={handleDataReplaced}
        onAISettingsUpdated={setAiSettings}
        onSyncSettingsUpdated={setSyncSettings}
        onRunSync={handleRunSync}
        onNotify={notify}
      />

      {toast && (
        <div
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-lg px-4 py-2 text-[12.5px] break-words shadow-lg"
          style={{
            backgroundColor: 'var(--text-primary)',
            color: 'var(--bg-canvas)',
          }}
        >
          {toast}
        </div>
      )}
    </div>
  );
};
