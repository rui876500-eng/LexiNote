import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import {
  deleteDomainSafely,
  deleteTermWithTombstone,
  extractTagCounts,
  filterAndSortTerms,
  normalizeGroupOrders,
  reorderTermsWithinGroup,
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
  UIPreferences,
  UNCATEGORIZED_DOMAIN_ID,
} from '../shared/types';
import { lexinoteApi } from './api';
import { MobileNavBar, MobileTab } from './components/MobileNavBar';
import { ResizableDivider } from './components/ResizableDivider';
import { SettingsModal } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { TermDetail, TermDraft } from './components/TermDetail';
import { TermList } from './components/TermList';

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

  // Mobile navigation state
  const [mobileTab, setMobileTab] = useState<MobileTab>('terms');
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  // Desktop settings modal state
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'appearance' | 'sync' | 'ai'>('appearance');
  const [toast, setToast] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const prefsSaveTimer = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);
  const lastViewedIdRef = useRef<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3000);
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
          lastViewedIdRef.current = initialList[0].id;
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

  // Dynamically apply resolved theme CSS variables & font scale (supports preset, system, and custom)
  useEffect(() => {
    const activeColors = resolveActiveThemeColors(prefs, systemPrefersDark);
    const vars = deriveThemeVariables(activeColors);
    const root = document.documentElement;
    for (const [key, val] of Object.entries(vars)) {
      root.style.setProperty(key, val);
    }
    root.setAttribute('data-font', prefs.fontScale);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', activeColors.sidebar);
    }
    if (Capacitor.isNativePlatform()) {
      const darkStatus = getRelativeLuminance(activeColors.sidebar) < 0.38;
      void StatusBar.setOverlaysWebView({ overlay: false }).catch(() => undefined);
      void StatusBar.setBackgroundColor({ color: activeColors.sidebar }).catch(() => undefined);
      void StatusBar.setStyle({ style: darkStatus ? Style.Dark : Style.Light }).catch(
        () => undefined
      );
    }
  }, [prefs, systemPrefersDark]);

  // Native Android hardware Back button handling
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let handle: { remove: () => Promise<void> } | null = null;
    void CapApp.addListener('backButton', () => {
      if (isCreating || isEditing) {
        setIsCreating(false);
        setIsEditing(false);
        if (mobileTab === 'new') {
          setMobileTab('terms');
          setMobileDetailOpen(false);
        }
        return;
      }
      if (mobileDetailOpen) {
        setMobileDetailOpen(false);
        return;
      }
      if (mobileTab !== 'terms') {
        setMobileTab('terms');
        return;
      }
      void CapApp.minimizeApp();
    }).then((h) => {
      handle = h;
    });

    return () => {
      void handle?.remove();
    };
  }, [isCreating, isEditing, mobileDetailOpen, mobileTab]);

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
      setGlossary((prev) => {
        const next = updater(prev);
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

  // Desktop global shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
        setIsCreating(true);
        setIsEditing(false);
        if (isMobile) {
          setMobileTab('new');
          setMobileDetailOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMobile, prefs.sidebarCollapsed, updatePreferences]);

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

  const handleRunSync = useCallback(async () => {
    setSyncing(true);
    const res = await lexinoteApi.syncNow(glossary);
    setSyncing(false);

    if (!res.ok || !res.data) {
      notify(res.error ?? '同步失败，请检查网络或 Token 权限');
      return;
    }

    setGlossary(res.data.data);
    setDataStatus(res.data.status);
    setSyncSettings((prev) => ({
      gistId: res.data!.gistId,
      hasToken: true,
      lastSyncedAt: res.data!.syncedAt,
      storageEncrypted: prev?.storageEncrypted ?? false,
    }));
    notify(res.data.summary);
  }, [glossary, notify]);

  const handleSelectTerm = useCallback(
    (id: string) => {
      setIsCreating(false);
      setIsEditing(false);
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

  const handleSaveDraft = useCallback(
    (draft: TermDraft) => {
      const now = new Date().toISOString();
      if (isCreating) {
        const newId = createId('term');
        const newEntry: TermEntry = {
          id: newId,
          term: draft.term,
          zhTranslation: draft.zhTranslation,
          plainExplanation: draft.plainExplanation,
          domainId: draft.domainId || UNCATEGORIZED_DOMAIN_ID,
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
        persistGlossary((prev) => ({
          ...prev,
          terms: normalizeGroupOrders([newEntry, ...prev.terms]),
        }));
        setSelectedId(newId);
        lastViewedIdRef.current = newId;
        setIsCreating(false);
        if (isMobile) {
          setMobileTab('terms');
          setMobileDetailOpen(true);
        }
        notify('词条已收录');
      } else if (draft.id) {
        persistGlossary((prev) => ({
          ...prev,
          terms: normalizeGroupOrders(
            prev.terms.map((t) =>
              t.id === draft.id
                ? {
                    ...t,
                    term: draft.term,
                    zhTranslation: draft.zhTranslation,
                    plainExplanation: draft.plainExplanation,
                    domainId: draft.domainId || UNCATEGORIZED_DOMAIN_ID,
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
        }));
        setIsEditing(false);
        notify('修改已保存');
      }
    },
    [isCreating, isMobile, persistGlossary, notify]
  );

  const handleDeleteTerm = useCallback(
    (id: string) => {
      const remainingVisible = visibleTerms.filter((t) => t.id !== id);
      persistGlossary((prev) => deleteTermWithTombstone(prev, id));
      setIsEditing(false);
      setSelectedId(remainingVisible[0]?.id ?? null);
      if (isMobile) setMobileDetailOpen(false);
      notify('词条已删除');
    },
    [visibleTerms, isMobile, persistGlossary, notify]
  );

  const handleTogglePin = useCallback(
    (id: string) => {
      persistGlossary((prev) => ({
        ...prev,
        terms: toggleTermPin(prev.terms, id),
      }));
    },
    [persistGlossary]
  );

  const handleToggleFavorite = useCallback(
    (id: string) => {
      const now = new Date().toISOString();
      persistGlossary((prev) => ({
        ...prev,
        terms: prev.terms.map((t) =>
          t.id === id ? { ...t, favorite: !t.favorite, updatedAt: now } : t
        ),
      }));
    },
    [persistGlossary]
  );

  const handleToggleCollapsed = useCallback(
    (id: string) => {
      const target = glossary.terms.find((t) => t.id === id);
      persistGlossary((prev) => ({
        ...prev,
        terms: toggleTermCollapsed(prev.terms, id),
      }));
      if (target) {
        notify(target.collapsed ? '已恢复到主列表' : '已折叠到底部小箭头收纳');
      }
    },
    [glossary.terms, persistGlossary, notify]
  );

  const handleToggleArchived = useCallback(
    (id: string) => {
      const target = glossary.terms.find((t) => t.id === id);
      persistGlossary((prev) => ({
        ...prev,
        terms: toggleTermArchived(prev.terms, id),
      }));
      if (target) {
        const nextArchived = !target.archived;
        notify(nextArchived ? '已移入归档箱隐藏' : '已从归档箱恢复显示');
        if (nextArchived && filter.type !== 'archived' && isMobile) {
          setMobileDetailOpen(false);
        }
      }
    },
    [glossary.terms, filter.type, isMobile, persistGlossary, notify]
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

  const handleAddDomain = useCallback(
    (name: string, color: string) => {
      const newDomain: DomainItem = {
        id: createId('domain'),
        name,
        color,
        order: glossary.domains.length,
      };
      persistGlossary((prev) => ({
        ...prev,
        domains: [...prev.domains, newDomain],
      }));
      notify(`已新增领域「${name}」`);
    },
    [glossary.domains.length, persistGlossary, notify]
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
      }
      notify('已删除领域，原词条已安全归入「未分类」');
    },
    [filter, persistGlossary, notify]
  );

  const defaultNewDomainId =
    filter.type === 'domain'
      ? filter.domainId
      : glossary.domains[0]?.id ?? UNCATEGORIZED_DOMAIN_ID;

  if (!loaded) {
    return (
      <div
        className="flex h-full w-full items-center justify-center text-[13px]"
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-muted)' }}
      >
        正在加载 LexiNote...
      </div>
    );
  }

  // ==================== MOBILE PWA LAYOUT (< 768px) ====================
  if (isMobile) {
    const handleMobileTabChange = (tab: MobileTab) => {
      setMobileTab(tab);
      if (tab === 'new') {
        setIsCreating(true);
        setIsEditing(false);
        setMobileDetailOpen(true);
      } else {
        setIsCreating(false);
        setIsEditing(false);
        setMobileDetailOpen(false);
      }
    };

    const showFullDetail =
      mobileTab === 'new' || (mobileTab === 'terms' && (mobileDetailOpen || isEditing));

    return (
      <div className="flex h-full w-full flex-col overflow-hidden">
        <div className="min-h-0 flex-1 overflow-hidden">
          {mobileTab === 'settings' ? (
            <SettingsModal
              open
              fullScreen
              initialTab="appearance"
              preferences={prefs}
              systemPrefersDark={systemPrefersDark}
              dataStatus={dataStatus}
              glossaryData={glossary}
              aiSettings={aiSettings}
              syncSettings={syncSettings}
              syncing={syncing}
              onClose={() => setMobileTab('terms')}
              onUpdatePreferences={updatePreferences}
              onResetLayout={() => undefined}
              onDataReplaced={(nextData, nextStatus, message) => {
                setGlossary(nextData);
                setDataStatus(nextStatus);
                setSelectedId(nextData.terms[0]?.id ?? null);
                notify(message);
              }}
              onAISettingsUpdated={setAiSettings}
              onSyncSettingsUpdated={setSyncSettings}
              onRunSync={handleRunSync}
              onNotify={notify}
            />
          ) : mobileTab === 'categories' ? (
            <Sidebar
              width={0}
              fullWidth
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
              onSelectFilter={(next) => {
                setFilter(next);
                setMobileTab('terms');
                setMobileDetailOpen(false);
              }}
              onAddDomain={handleAddDomain}
              onUpdateDomain={handleUpdateDomain}
              onDeleteDomain={handleDeleteDomain}
              onQuickPresetTheme={(theme: PresetThemeId) =>
                updatePreferences({ themeMode: 'preset', theme })
              }
              onQuickSystemTheme={() => updatePreferences({ themeMode: 'system' })}
              onQuickSync={() => void handleRunSync()}
              onOpenSettings={() => setMobileTab('settings')}
            />
          ) : showFullDetail ? (
            <TermDetail
              term={selectedTerm}
              isMobile
              isCreating={isCreating}
              isEditing={isEditing}
              defaultDomainId={defaultNewDomainId}
              domains={glossary.domains}
              allTags={allTags}
              aiSettings={aiSettings}
              onBackMobile={() => {
                setIsCreating(false);
                setIsEditing(false);
                setMobileDetailOpen(false);
                setMobileTab('terms');
              }}
              onStartEdit={() => {
                setIsCreating(false);
                setIsEditing(true);
              }}
              onCancelEdit={() => {
                setIsCreating(false);
                setIsEditing(false);
                if (mobileTab === 'new') {
                  setMobileTab('terms');
                  setMobileDetailOpen(false);
                }
              }}
              onSaveDraft={handleSaveDraft}
              onDeleteTerm={handleDeleteTerm}
              onTogglePin={handleTogglePin}
              onToggleFavorite={handleToggleFavorite}
              onToggleCollapsed={handleToggleCollapsed}
              onToggleArchived={handleToggleArchived}
              onSelectTag={(tag) => {
                setFilter({ type: 'tag', tag });
                setMobileDetailOpen(false);
                setMobileTab('terms');
              }}
              onNewTerm={() => handleMobileTabChange('new')}
              onNotify={notify}
            />
          ) : (
            <TermList
              width={0}
              isMobile
              isArchivedView={filter.type === 'archived'}
              sidebarCollapsed={false}
              viewTitle={viewTitle}
              terms={visibleTerms}
              domainsById={domainsById}
              selectedId={null}
              searchQuery={searchQuery}
              sortMode={prefs.sortMode}
              hasSyncToken={Boolean(syncSettings?.hasToken)}
              syncing={syncing}
              searchInputRef={searchInputRef}
              onExpandSidebar={() => setMobileTab('categories')}
              onSearchChange={setSearchQuery}
              onSortModeChange={(sortMode: SortMode) => updatePreferences({ sortMode })}
              onSelectTerm={handleSelectTerm}
              onNewTerm={() => handleMobileTabChange('new')}
              onTogglePin={handleTogglePin}
              onToggleFavorite={handleToggleFavorite}
              onToggleCollapsed={handleToggleCollapsed}
              onToggleArchived={handleToggleArchived}
              onReorder={handleReorder}
              onQuickSync={() => void handleRunSync()}
            />
          )}
        </div>

        <MobileNavBar activeTab={mobileTab} onSelectTab={handleMobileTabChange} />

        {toast && (
          <div
            className="fixed bottom-16 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-lg px-4 py-2 text-[12.5px]"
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
            onSelectFilter={(next) => {
              setFilter(next);
              setIsCreating(false);
              setIsEditing(false);
            }}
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
        onNewTerm={() => {
          setIsCreating(true);
          setIsEditing(false);
        }}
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
        allTags={allTags}
        aiSettings={aiSettings}
        onStartEdit={() => {
          setIsCreating(false);
          setIsEditing(true);
        }}
        onCancelEdit={() => {
          setIsCreating(false);
          setIsEditing(false);
        }}
        onSaveDraft={handleSaveDraft}
        onDeleteTerm={handleDeleteTerm}
        onTogglePin={handleTogglePin}
        onToggleFavorite={handleToggleFavorite}
        onToggleCollapsed={handleToggleCollapsed}
        onToggleArchived={handleToggleArchived}
        onSelectTag={(tag) => setFilter({ type: 'tag', tag })}
        onNewTerm={() => {
          setIsCreating(true);
          setIsEditing(false);
        }}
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
        onDataReplaced={(nextData, nextStatus, message) => {
          setGlossary(nextData);
          setDataStatus(nextStatus);
          setSelectedId(nextData.terms[0]?.id ?? null);
          setIsCreating(false);
          setIsEditing(false);
          notify(message);
        }}
        onAISettingsUpdated={setAiSettings}
        onSyncSettingsUpdated={setSyncSettings}
        onRunSync={handleRunSync}
        onNotify={notify}
      />

      {toast && (
        <div
          className="fixed bottom-5 right-5 z-50 rounded-lg px-4 py-2 text-[12.5px]"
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
