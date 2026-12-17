import React, { useState } from 'react';
import {
  Archive,
  BookOpen,
  Check,
  Loader2,
  Monitor,
  PanelLeftClose,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Settings,
  Star,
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
  fullWidth?: boolean;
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
  onAddDomain: (name: string, color: string) => void;
  onUpdateDomain: (id: string, name: string, color: string) => void;
  onDeleteDomain: (id: string) => void;
  onQuickPresetTheme: (theme: PresetThemeId) => void;
  onQuickSystemTheme: () => void;
  onQuickSync: () => void;
  onOpenSettings: () => void;
}

const QUICK_THEMES: Array<{ id: PresetThemeId; label: string; swatch: string; ring: string }> = [
  { id: 'celadon', label: '青瓷白', swatch: '#F4F7F7', ring: '#B7CECE' },
  { id: 'cloud', label: '月白灰', swatch: '#F6F7F8', ring: '#C3CAD2' },
  { id: 'forest', label: '林雾绿', swatch: '#E9F2EC', ring: '#A2BFAE' },
  { id: 'pine-night', label: '松烟深绿', swatch: '#182420', ring: '#446357' },
];

export const Sidebar: React.FC<SidebarProps> = ({
  width,
  fullWidth = false,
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
    `w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-[13px] transition-colors cursor-pointer select-none ${
      active ? 'font-medium' : 'font-normal'
    }`;

  return (
    <aside
      style={{
        width: fullWidth ? '100%' : `${width}px`,
        backgroundColor: 'var(--bg-sidebar)',
      }}
      className="flex h-full shrink-0 flex-col select-none"
    >
      {/* Top Brand Header */}
      <div
        className="flex h-12 shrink-0 items-center justify-between px-3.5"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <img
            src="./favicon.svg"
            alt=""
            className="h-5 w-5 shrink-0 rounded"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
          <span className="text-[14.5px] font-semibold tracking-wide truncate">LexiNote</span>
        </div>

        <div className="flex items-center gap-1">
          {hasSyncToken && (
            <button
              type="button"
              onClick={onQuickSync}
              disabled={syncing}
              title="立即与私密 Gist 双向同步"
              className="rounded-md p-1 transition-colors cursor-pointer disabled:opacity-50"
              style={{ color: 'var(--text-muted)' }}
            >
              {syncing ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
            </button>
          )}
          {!fullWidth && onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              title="收起侧边栏 (Ctrl+B)"
              className="rounded-md p-1 transition-colors cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--bg-hover)')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
            >
              <PanelLeftClose size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Navigation Body */}
      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
        {/* Core Views */}
        <nav className="space-y-0.5" aria-label="快捷视图">
          {[
            { view: { type: 'all' } as FilterView, label: '全部词条', count: totalCount, icon: <BookOpen size={14} /> },
            { view: { type: 'pinned' } as FilterView, label: '已置顶', count: pinnedCount, icon: <Pin size={14} /> },
            { view: { type: 'favorite' } as FilterView, label: '我的收藏', count: favoriteCount, icon: <Star size={14} /> },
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
                <span className="flex items-center gap-2 min-w-0 truncate">
                  <span style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}>
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {item.count}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Domains Section */}
        <section className="space-y-1">
          <div className="flex items-center justify-between px-2.5">
            <span className="text-[11px] font-medium tracking-wider" style={{ color: 'var(--text-muted)' }}>
              领域分类
            </span>
            <button
              type="button"
              onClick={() => {
                setAddingDomain((prev) => !prev);
                setEditingId(null);
              }}
              title="新建领域"
              className="rounded p-0.5 transition-colors cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <Plus size={14} />
            </button>
          </div>

          {addingDomain && (
            <div
              className="mx-1 rounded-md p-2 space-y-2"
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
                placeholder="输入领域名称..."
                autoFocus
                className="w-full rounded px-2 py-1 text-[12px] outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                }}
              />
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1 flex-wrap">
                  {DOMAIN_COLOR_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewColor(c)}
                      className="h-3.5 w-3.5 rounded-full cursor-pointer transition-transform"
                      style={{
                        backgroundColor: c,
                        transform: newColor === c ? 'scale(1.2)' : 'scale(1)',
                        outline: newColor === c ? '2px solid var(--text-primary)' : 'none',
                        outlineOffset: '1px',
                      }}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handleCreateDomain}
                    className="rounded p-1 cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                    title="保存"
                  >
                    <Check size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddingDomain(false)}
                    className="rounded p-1 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                    title="取消"
                  >
                    <X size={13} />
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
                    className="mx-1 rounded-md p-2 space-y-2"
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
                      className="w-full rounded px-2 py-1 text-[12px] outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    />
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1 flex-wrap">
                        {DOMAIN_COLOR_PALETTE.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setEditColor(c)}
                            className="h-3.5 w-3.5 rounded-full cursor-pointer"
                            style={{
                              backgroundColor: c,
                              outline: editColor === c ? '2px solid var(--text-primary)' : 'none',
                              outlineOffset: '1px',
                            }}
                          />
                        ))}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={commitEdit}
                          className="rounded p-1 cursor-pointer"
                          style={{ color: 'var(--accent)' }}
                        >
                          <Check size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded p-1 cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <X size={13} />
                        </button>
                      </div>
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
                    <span className="flex items-center gap-2 min-w-0 truncate">
                      <span
                        className="inline-block h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: d.color }}
                      />
                      <span className="truncate">{d.name}</span>
                    </span>
                    <span
                      className="text-[11px] tabular-nums group-hover:opacity-0 transition-opacity"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {domainCounts[d.id] ?? 0}
                    </span>
                  </button>

                  {!isUncategorized && (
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
          <section className="space-y-1.5">
            <div className="px-2.5 text-[11px] font-medium tracking-wider" style={{ color: 'var(--text-muted)' }}>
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
                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px] transition-colors cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--tag-bg)',
                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    <Tag size={10} />
                    <span>{tag}</span>
                    <span className="text-[10px] opacity-70">{count}</span>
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
                  color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                <span className="flex items-center gap-2 min-w-0 truncate">
                  <Archive size={14} />
                  <span className="truncate">归档箱</span>
                </span>
                <span className="text-[11px] tabular-nums">{archivedCount}</span>
              </button>
            );
          })()}
        </section>
      </div>

      {/* Bottom Theme Dots & Settings (Desktop Sidebar Footer) */}
      {!fullWidth && (
        <div
          className="flex items-center justify-between px-3 py-2.5"
          style={{ borderTop: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-center gap-1.5" title="快捷切换主题配色">
            {QUICK_THEMES.map((t) => {
              const active = themeMode === 'preset' && presetTheme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onQuickPresetTheme(t.id)}
                  title={`${t.label}主题`}
                  className="h-3.5 w-3.5 rounded-full transition-transform cursor-pointer"
                  style={{
                    backgroundColor: t.swatch,
                    border: `1.5px solid ${active ? 'var(--accent)' : t.ring}`,
                    transform: active ? 'scale(1.16)' : 'scale(1)',
                  }}
                />
              );
            })}
            <button
              type="button"
              onClick={onQuickSystemTheme}
              title="跟随系统浅/深色自动切换"
              className="rounded p-0.5 transition-colors cursor-pointer"
              style={{
                color: themeMode === 'system' ? 'var(--accent)' : 'var(--text-muted)',
              }}
            >
              <Monitor size={13} />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            title="配色自定义、云同步与偏好设置"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--bg-hover)')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
          >
            <Settings size={14} />
            <span>设置</span>
          </button>
        </div>
      )}
    </aside>
  );
};
