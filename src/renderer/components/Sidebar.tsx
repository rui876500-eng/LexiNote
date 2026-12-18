import React, { useEffect, useState } from 'react';
import {
  Archive,
  BookOpen,
  Check,
  Loader2,
  Monitor,
  Moon,
  PanelLeftClose,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Settings,
  Star,
  Sun,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  DOMAIN_COLOR_PALETTE,
  DomainItem,
  FilterView,
  PresetThemeId,
  ThemeMode,
  UNCATEGORIZED_DOMAIN_ID,
} from '../../shared/types';

interface SidebarProps {
  width: number;
  drawerMode?: boolean;
  domains: DomainItem[];
  totalCount: number;
  pinnedCount: number;
  favoriteCount: number;
  archivedCount: number;
  domainCounts: Record<string, number>;
  tagCounts: Array<{ tag: string; count: number }>;
  filter: FilterView;
  themeMode: ThemeMode;
  presetTheme: PresetThemeId;
  hasSyncToken: boolean;
  syncing: boolean;
  onSelectFilter: (filter: FilterView) => void;
  onCollapse?: () => void;
  onCloseDrawer?: () => void;
  onAddDomain: (name: string, color: string) => void;
  onUpdateDomain: (id: string, name: string, color: string) => void;
  onDeleteDomain: (id: string) => void;
  onQuickPresetTheme: (theme: PresetThemeId) => void;
  onQuickSystemTheme: () => void;
  onQuickSync: () => void;
  onOpenSettings: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  width,
  drawerMode = false,
  domains,
  totalCount,
  pinnedCount,
  favoriteCount,
  archivedCount,
  domainCounts,
  tagCounts,
  filter,
  themeMode,
  presetTheme,
  hasSyncToken,
  syncing,
  onSelectFilter,
  onCollapse,
  onCloseDrawer,
  onAddDomain,
  onUpdateDomain,
  onDeleteDomain,
  onQuickPresetTheme,
  onQuickSystemTheme,
  onQuickSync,
  onOpenSettings,
}) => {
  const [addingDomain, setAddingDomain] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<string>(DOMAIN_COLOR_PALETTE[0]);

  const [manageDomains, setManageDomains] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState<string>(DOMAIN_COLOR_PALETTE[0]);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleCreateDomain = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    onAddDomain(trimmed, newColor);
    setNewName('');
    setNewColor(DOMAIN_COLOR_PALETTE[(domains.length + 1) % DOMAIN_COLOR_PALETTE.length]);
    setAddingDomain(false);
  };

  const startEdit = (d: DomainItem) => {
    setConfirmDeleteId(null);
    setAddingDomain(false);
    setEditingId(d.id);
    setEditName(d.name);
    setEditColor(d.color);
  };

  const commitEdit = () => {
    if (!editingId) return;
    const trimmed = editName.trim();
    if (trimmed) {
      onUpdateDomain(editingId, trimmed, editColor);
    }
    setEditingId(null);
  };

  const isSelected = (candidate: FilterView): boolean => {
    if (filter.type !== candidate.type) return false;
    if (filter.type === 'domain' && candidate.type === 'domain') {
      return filter.domainId === candidate.domainId;
    }
    if (filter.type === 'tag' && candidate.type === 'tag') {
      return filter.tag === candidate.tag;
    }
    return true;
  };

  const navItemClass = (active: boolean) =>
    `w-full flex items-center justify-between gap-2 rounded-lg transition-colors cursor-pointer select-none ${
      drawerMode ? 'px-3 py-2.5 text-[15px] min-h-[44px] tap-press' : 'px-2.5 py-1.5 text-[13px] hover-surface'
    } ${active ? 'font-medium' : 'font-normal'}`;

  const themeButtons: Array<{
    key: string;
    label: string;
    active: boolean;
    icon: React.ReactNode;
    onClick: () => void;
  }> = [
    {
      key: 'system',
      label: '跟随系统浅/深色',
      active: themeMode === 'system',
      icon: <Monitor size={drawerMode ? 16 : 14} />,
      onClick: onQuickSystemTheme,
    },
    {
      key: 'light',
      label: '极简浅白',
      active: themeMode === 'preset' && presetTheme === 'light',
      icon: <Sun size={drawerMode ? 16 : 14} />,
      onClick: () => onQuickPresetTheme('light'),
    },
    {
      key: 'dark',
      label: '护眼深黑',
      active: themeMode === 'preset' && presetTheme === 'dark',
      icon: <Moon size={drawerMode ? 16 : 14} />,
      onClick: () => onQuickPresetTheme('dark'),
    },
  ];

  const hasCustomDomains = domains.some((d) => d.id !== UNCATEGORIZED_DOMAIN_ID);

  useEffect(() => {
    if (!hasCustomDomains && manageDomains) {
      setManageDomains(false);
    }
  }, [hasCustomDomains, manageDomains]);

  return (
    <aside
      style={{
        width: drawerMode ? '100%' : `${width}px`,
        backgroundColor: 'var(--bg-sidebar)',
      }}
      className="flex h-full shrink-0 flex-col select-none"
    >
      {/* Top Brand Header */}
      <div
        className={`flex shrink-0 items-center justify-between ${drawerMode ? 'h-14 px-4' : 'h-12 px-3.5'}`}
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="./favicon.svg"
            alt=""
            className={`${drawerMode ? 'h-6 w-6' : 'h-5 w-5'} shrink-0 rounded`}
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
          <span
            className={`${drawerMode ? 'text-[16px]' : 'text-[14.5px]'} font-semibold tracking-wide truncate`}
          >
            LexiNote
          </span>
        </div>

        <div className="flex items-center gap-1">
          {hasSyncToken && (
            <button
              type="button"
              onClick={onQuickSync}
              disabled={syncing}
              title="立即与私密 Gist 双向同步"
              aria-label="立即与私密 Gist 双向同步"
              className={`rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${
                drawerMode ? 'flex h-10 w-10 items-center justify-center tap-press' : 'p-1 hover-surface'
              }`}
              style={{ color: 'var(--text-secondary)' }}
            >
              {syncing ? (
                <Loader2 size={drawerMode ? 18 : 15} className="animate-spin" />
              ) : (
                <RefreshCw size={drawerMode ? 18 : 15} />
              )}
            </button>
          )}
          {drawerMode && onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label="关闭菜单"
              className="tap-press flex h-10 w-10 items-center justify-center rounded-lg cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <X size={20} />
            </button>
          )}
          {!drawerMode && onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              title="收起侧边栏 (Ctrl+B)"
              className="hover-surface rounded-md p-1 transition-colors cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <PanelLeftClose size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Navigation Body */}
      <div className={`flex-1 overflow-y-auto ${drawerMode ? 'px-3 py-3.5 space-y-6' : 'px-2.5 py-3 space-y-5'}`}>
        {/* Core Views */}
        <nav className="space-y-1" aria-label="快捷视图">
          {[
            {
              view: { type: 'all' } as FilterView,
              label: '全部词条',
              count: totalCount,
              icon: <BookOpen size={drawerMode ? 17 : 14} />,
            },
            {
              view: { type: 'pinned' } as FilterView,
              label: '已置顶',
              count: pinnedCount,
              icon: <Pin size={drawerMode ? 17 : 14} />,
            },
            {
              view: { type: 'favorite' } as FilterView,
              label: '我的收藏',
              count: favoriteCount,
              icon: <Star size={drawerMode ? 17 : 14} />,
            },
          ].map((item) => {
            const active = isSelected(item.view);
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => onSelectFilter(item.view)}
                className={navItemClass(active)}
                style={{
                  backgroundColor: active ? 'var(--bg-active)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                <span className="flex items-center gap-2.5 min-w-0 truncate">
                  <span style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}>
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                <span
                  className={`${drawerMode ? 'text-[12.5px]' : 'text-[11px]'} tabular-nums`}
                  style={{ color: 'var(--text-muted)' }}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Domains Section */}
        <section className="space-y-1.5">
          <div className="flex items-center justify-between px-2.5">
            <span
              className={`${drawerMode ? 'text-[12px]' : 'text-[11px]'} font-medium tracking-wider`}
              style={{ color: 'var(--text-muted)' }}
            >
              领域分类
            </span>
            <div className="flex items-center gap-1.5">
              {drawerMode && hasCustomDomains && (
                <button
                  type="button"
                  onClick={() => {
                    setManageDomains((prev) => !prev);
                    setEditingId(null);
                    setConfirmDeleteId(null);
                  }}
                  className="tap-press rounded-md px-2 py-1 text-[12px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: manageDomains ? 'var(--accent-soft)' : 'transparent',
                    color: manageDomains ? 'var(--accent)' : 'var(--text-muted)',
                  }}
                >
                  {manageDomains ? '完成' : '管理'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setAddingDomain((prev) => !prev);
                  setEditingId(null);
                  setConfirmDeleteId(null);
                }}
                title="新建领域"
                aria-label="新建领域"
                className={`inline-flex items-center gap-0.5 rounded-md cursor-pointer ${
                  drawerMode
                    ? 'tap-press px-2 py-1 text-[12px] font-medium'
                    : 'hover-surface p-0.5'
                }`}
                style={{
                  color: addingDomain ? 'var(--accent)' : 'var(--text-muted)',
                  backgroundColor: drawerMode && addingDomain ? 'var(--accent-soft)' : 'transparent',
                }}
              >
                <Plus size={drawerMode ? 14 : 14} />
                {drawerMode && <span>新建</span>}
              </button>
            </div>
          </div>

          {addingDomain && (
            <div
              className="mx-1 rounded-xl p-3 space-y-2.5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateDomain();
                  if (e.key === 'Escape') setAddingDomain(false);
                }}
                placeholder="输入新领域名称..."
                autoFocus
                className={`w-full rounded-lg px-2.5 outline-none ${drawerMode ? 'py-2 text-[14px]' : 'py-1 text-[12px]'}`}
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                }}
              />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {DOMAIN_COLOR_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewColor(c)}
                      aria-label={`选择颜色 ${c}`}
                      className={`${drawerMode ? 'h-5 w-5' : 'h-3.5 w-3.5'} rounded-full cursor-pointer transition-transform`}
                      style={{
                        backgroundColor: c,
                        transform: newColor === c ? 'scale(1.18)' : 'scale(1)',
                        outline: newColor === c ? '2px solid var(--text-primary)' : 'none',
                        outlineOffset: '1.5px',
                      }}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handleCreateDomain}
                    disabled={!newName.trim()}
                    className={`rounded-md cursor-pointer disabled:opacity-40 ${drawerMode ? 'px-2.5 py-1 text-[12.5px] font-medium' : 'p-1'}`}
                    style={{
                      backgroundColor: drawerMode ? 'var(--accent)' : 'transparent',
                      color: drawerMode ? 'var(--accent-foreground)' : 'var(--accent)',
                    }}
                    title="保存"
                  >
                    {drawerMode ? '保存' : <Check size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddingDomain(false)}
                    className={`rounded-md cursor-pointer ${drawerMode ? 'p-1.5' : 'p-1'}`}
                    style={{ color: 'var(--text-muted)' }}
                    title="取消"
                  >
                    <X size={drawerMode ? 15 : 13} />
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="space-y-0.5">
            {domains.map((d) => {
              const active = isSelected({ type: 'domain', domainId: d.id });
              const isUncategorized = d.id === UNCATEGORIZED_DOMAIN_ID;

              if (editingId === d.id) {
                return (
                  <div
                    key={d.id}
                    className="mx-1 rounded-xl p-3 space-y-2.5"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitEdit();
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      autoFocus
                      className={`w-full rounded-lg px-2.5 outline-none ${drawerMode ? 'py-2 text-[14px]' : 'py-1 text-[12px]'}`}
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    />
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {DOMAIN_COLOR_PALETTE.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setEditColor(c)}
                            aria-label={`选择颜色 ${c}`}
                            className={`${drawerMode ? 'h-5 w-5' : 'h-3.5 w-3.5'} rounded-full cursor-pointer`}
                            style={{
                              backgroundColor: c,
                              outline: editColor === c ? '2px solid var(--text-primary)' : 'none',
                              outlineOffset: '1.5px',
                            }}
                          />
                        ))}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={commitEdit}
                          disabled={!editName.trim()}
                          className={`rounded-md cursor-pointer disabled:opacity-40 ${drawerMode ? 'px-2.5 py-1 text-[12.5px] font-medium' : 'p-1'}`}
                          style={{
                            backgroundColor: drawerMode ? 'var(--accent)' : 'transparent',
                            color: drawerMode ? 'var(--accent-foreground)' : 'var(--accent)',
                          }}
                        >
                          {drawerMode ? '保存' : <Check size={13} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className={`rounded-md cursor-pointer ${drawerMode ? 'p-1.5' : 'p-1'}`}
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <X size={drawerMode ? 15 : 13} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              }

              // Mobile drawer explicit manage mode row
              if (drawerMode && manageDomains && !isUncategorized) {
                return (
                  <div
                    key={d.id}
                    className="flex min-h-[44px] items-center justify-between gap-2 rounded-lg px-3 py-2"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <span className="flex items-center gap-2.5 min-w-0 truncate text-[14.5px]">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: d.color }}
                      />
                      <span className="truncate">{d.name}</span>
                    </span>

                    <div className="flex items-center gap-1 shrink-0">
                      {confirmDeleteId === d.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteDomain(d.id);
                              setConfirmDeleteId(null);
                            }}
                            className="tap-press rounded-md px-2.5 py-1 text-[12px] font-medium cursor-pointer"
                            style={{
                              backgroundColor: 'var(--danger)',
                              color: '#FFFFFF',
                            }}
                          >
                            确认删
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="tap-press rounded-md px-2 py-1 text-[12px] cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            取消
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => startEdit(d)}
                            aria-label={`重命名或换色 ${d.name}`}
                            className="tap-press flex h-9 w-9 items-center justify-center rounded-lg cursor-pointer"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(d.id)}
                            aria-label={`删除领域 ${d.name}`}
                            className="tap-press flex h-9 w-9 items-center justify-center rounded-lg cursor-pointer"
                            style={{ color: 'var(--danger)' }}
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              }

              return (
                <div key={d.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => onSelectFilter({ type: 'domain', domainId: d.id })}
                    className={navItemClass(active)}
                    style={{
                      backgroundColor: active ? 'var(--bg-active)' : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    <span className="flex items-center gap-2.5 min-w-0 truncate">
                      <span
                        className={`inline-block ${drawerMode ? 'h-2.5 w-2.5' : 'h-2 w-2'} rounded-full shrink-0`}
                        style={{ backgroundColor: d.color }}
                      />
                      <span className="truncate">{d.name}</span>
                    </span>
                    <span
                      className={`${
                        drawerMode
                          ? 'text-[12.5px]'
                          : 'text-[11px] group-hover:opacity-0 transition-opacity'
                      } tabular-nums`}
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {domainCounts[d.id] ?? 0}
                    </span>
                  </button>

                  {!drawerMode && !isUncategorized && (
                    <div className="absolute right-1.5 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center gap-0.5">
                      {confirmDeleteId === d.id ? (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteDomain(d.id);
                              setConfirmDeleteId(null);
                            }}
                            title="确认删除（词条将移至未分类）"
                            className="rounded px-1.5 py-0.5 text-[11px] cursor-pointer"
                            style={{
                              backgroundColor: 'var(--danger-soft)',
                              color: 'var(--danger)',
                            }}
                          >
                            删
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(null);
                            }}
                            className="rounded p-0.5 cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <X size={12} />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              startEdit(d);
                            }}
                            title="重命名或换色"
                            className="rounded p-1 cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(d.id);
                            }}
                            title="删除领域"
                            className="rounded p-1 cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Tags Section */}
        {tagCounts.length > 0 && (
          <section className="space-y-2">
            <div
              className={`px-2.5 ${drawerMode ? 'text-[12px]' : 'text-[11px]'} font-medium tracking-wider`}
              style={{ color: 'var(--text-muted)' }}
            >
              标签
            </div>
            <div className="flex flex-wrap gap-1.5 px-2">
              {tagCounts.map(({ tag, count }) => {
                const active = isSelected({ type: 'tag', tag });
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() =>
                      onSelectFilter(active ? { type: 'all' } : { type: 'tag', tag })
                    }
                    className={`inline-flex items-center gap-1 rounded-lg transition-colors cursor-pointer ${
                      drawerMode ? 'tap-press px-2.5 py-1.5 text-[13px]' : 'px-2 py-0.5 text-[12px]'
                    }`}
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--tag-bg)',
                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    <Tag size={drawerMode ? 12 : 10} />
                    <span>{tag}</span>
                    <span className={`${drawerMode ? 'text-[11px]' : 'text-[10px]'} opacity-70`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Quiet Archive Box Section */}
        <section
          className="pt-3"
          style={{ borderTop: '1px solid var(--border-subtle)' }}
        >
          {(() => {
            const active = isSelected({ type: 'archived' });
            return (
              <button
                type="button"
                onClick={() => onSelectFilter({ type: 'archived' })}
                className={navItemClass(active)}
                style={{
                  backgroundColor: active ? 'var(--bg-active)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                <span className="flex items-center gap-2.5 min-w-0 truncate">
                  <Archive size={drawerMode ? 17 : 14} />
                  <span className="truncate">归档箱</span>
                </span>
                <span
                  className={`${drawerMode ? 'text-[12.5px]' : 'text-[11px]'} tabular-nums`}
                  style={{ color: 'var(--text-muted)' }}
                >
                  {archivedCount}
                </span>
              </button>
            );
          })()}
        </section>
      </div>

      {/* Bottom Theme Switch & Settings Footer (Both Desktop Sidebar & Mobile Left Drawer) */}
      <div
        className={`flex items-center justify-between gap-2 ${
          drawerMode ? 'px-3.5 py-3' : 'px-3 py-2.5'
        }`}
        style={{ borderTop: '1px solid var(--border-subtle)' }}
      >
        <div
          className="inline-flex items-center rounded-lg p-0.5"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            border: '1px solid var(--border-subtle)',
          }}
          role="group"
          aria-label="快捷切换浅深色模式"
        >
          {themeButtons.map((btn) => (
            <button
              key={btn.key}
              type="button"
              onClick={btn.onClick}
              title={btn.label}
              aria-label={btn.label}
              className={`rounded-md transition-colors cursor-pointer ${
                drawerMode ? 'tap-press flex h-8 w-9 items-center justify-center' : 'p-1'
              }`}
              style={{
                backgroundColor: btn.active ? 'var(--bg-surface)' : 'transparent',
                color: btn.active ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              {btn.icon}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          title="配色自定义、云同步与偏好设置"
          className={`inline-flex items-center gap-1.5 rounded-lg transition-colors cursor-pointer ${
            drawerMode
              ? 'tap-press min-h-[40px] px-3.5 py-2 text-[14px] font-medium'
              : 'hover-surface px-2 py-1 text-[12px]'
          }`}
          style={{
            backgroundColor: drawerMode ? 'var(--bg-surface)' : 'transparent',
            border: drawerMode ? '1px solid var(--border-subtle)' : 'none',
            color: 'var(--text-primary)',
          }}
        >
          <Settings size={drawerMode ? 16 : 14} />
          <span>{drawerMode ? '偏好与设置' : '设置'}</span>
        </button>
      </div>
    </aside>
  );
};
