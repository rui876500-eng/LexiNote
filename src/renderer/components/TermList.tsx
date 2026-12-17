import React, { useMemo, useState } from 'react';
import {
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  GripVertical,
  Loader2,
  PanelLeftOpen,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Star,
  X,
} from 'lucide-react';
import { DomainItem, SortMode, TermEntry } from '../../shared/types';

interface TermListProps {
  width: number;
  isMobile?: boolean;
  isArchivedView?: boolean;
  sidebarCollapsed: boolean;
  viewTitle: string;
  terms: TermEntry[];
  domainsById: Record<string, DomainItem>;
  selectedId: string | null;
  searchQuery: string;
  sortMode: SortMode;
  hasSyncToken?: boolean;
  syncing?: boolean;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onExpandSidebar: () => void;
  onSearchChange: (q: string) => void;
  onSortModeChange: (mode: SortMode) => void;
  onSelectTerm: (id: string) => void;
  onNewTerm: () => void;
  onTogglePin: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onToggleCollapsed: (id: string) => void;
  onToggleArchived: (id: string) => void;
  onReorder: (activeId: string, overId: string) => void;
  onQuickSync?: () => void;
}

const SORT_LABELS: Array<{ value: SortMode; label: string }> = [
  { value: 'manual', label: '手动顺序' },
  { value: 'alpha', label: '拼音 / 字母 A→Z' },
  { value: 'created', label: '最新添加' },
  { value: 'updated', label: '最近修改' },
  { value: 'views', label: '查阅最多' },
];

interface SortableTermRowProps {
  item: TermEntry;
  domain?: DomainItem;
  selected: boolean;
  isMobile: boolean;
  isArchivedView: boolean;
  dragEnabled: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onSelect: () => void;
  onTogglePin: () => void;
  onToggleFavorite: () => void;
  onToggleCollapsed: () => void;
  onToggleArchived: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

const SortableTermRow: React.FC<SortableTermRowProps> = ({
  item,
  domain,
  selected,
  isMobile,
  isArchivedView,
  dragEnabled,
  canMoveUp,
  canMoveDown,
  onSelect,
  onTogglePin,
  onToggleFavorite,
  onToggleCollapsed,
  onToggleArchived,
  onMoveUp,
  onMoveDown,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: !dragEnabled || isMobile,
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : item.collapsed ? 0.8 : 1,
    backgroundColor: selected ? 'var(--bg-surface)' : 'transparent',
    borderColor: selected ? 'var(--border-strong)' : 'transparent',
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onSelect}
      className="group relative flex items-start gap-1.5 rounded-lg border px-2.5 py-2.5 transition-colors cursor-pointer"
      onMouseEnter={(e) => {
        if (!selected) e.currentTarget.style.backgroundColor = 'var(--bg-hover)';
      }}
      onMouseLeave={(e) => {
        if (!selected) e.currentTarget.style.backgroundColor = 'transparent';
      }}
    >
      {/* Desktop Drag Handle */}
      {dragEnabled && !isMobile && (
        <button
          type="button"
          {...attributes}
          {...listeners}
          onClick={(e) => e.stopPropagation()}
          title="按住拖拽调整顺序"
          className="mt-0.5 -ml-1 rounded p-0.5 opacity-0 group-hover:opacity-60 hover:!opacity-100 cursor-grab active:cursor-grabbing shrink-0 transition-opacity"
          style={{ color: 'var(--text-muted)' }}
        >
          <GripVertical size={13} />
        </button>
      )}

      {/* Term Main Summary */}
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="truncate text-[14px] font-medium" style={{ color: 'var(--text-primary)' }}>
              {item.zhTranslation || item.term}
            </span>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {isArchivedView ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleArchived();
                }}
                title="从归档箱恢复显示"
                className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent)',
                }}
              >
                <ArchiveRestore size={12} />
                <span>恢复</span>
              </button>
            ) : (
              <>
                {dragEnabled && isMobile && (canMoveUp || canMoveDown) && (
                  <>
                    <button
                      type="button"
                      disabled={!canMoveUp}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMoveUp?.();
                      }}
                      title="上移"
                      className="rounded p-1 disabled:opacity-25 cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveDown}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMoveDown?.();
                      }}
                      title="下移"
                      className="rounded p-1 disabled:opacity-25 cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <ArrowDown size={12} />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleCollapsed();
                  }}
                  title={item.collapsed ? '取消折叠（恢复到主列表）' : '折叠到底部小箭头收纳'}
                  className={`rounded p-0.5 transition-opacity cursor-pointer ${
                    item.collapsed
                      ? 'opacity-80'
                      : isMobile
                        ? 'opacity-50'
                        : 'opacity-0 group-hover:opacity-55 hover:!opacity-100'
                  }`}
                  style={{ color: 'var(--text-muted)' }}
                >
                  {item.collapsed ? <Eye size={12} /> : <EyeOff size={12} />}
                </button>

                {!item.collapsed && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTogglePin();
                    }}
                    title={item.pinned ? '取消置顶' : '置顶词条'}
                    className={`rounded p-0.5 transition-opacity cursor-pointer ${
                      item.pinned
                        ? 'opacity-90'
                        : isMobile
                          ? 'opacity-45'
                          : 'opacity-0 group-hover:opacity-55 hover:!opacity-100'
                    }`}
                    style={{ color: item.pinned ? 'var(--pin-color)' : 'var(--text-muted)' }}
                  >
                    <Pin size={12} fill={item.pinned ? 'currentColor' : 'none'} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavorite();
                  }}
                  title={item.favorite ? '取消收藏' : '标记收藏'}
                  className={`rounded p-0.5 transition-opacity cursor-pointer ${
                    item.favorite
                      ? 'opacity-95'
                      : isMobile
                        ? 'opacity-45'
                        : 'opacity-0 group-hover:opacity-55 hover:!opacity-100'
                  }`}
                  style={{ color: item.favorite ? 'var(--star-color)' : 'var(--text-muted)' }}
                >
                  <Star size={12} fill={item.favorite ? 'currentColor' : 'none'} />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 text-[12px] min-w-0" style={{ color: 'var(--text-muted)' }}>
          {item.zhTranslation && item.term && (
            <span className="truncate font-mono text-[11.5px]">{item.term}</span>
          )}
          {domain && (
            <span className="inline-flex items-center gap-1 shrink-0">
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: domain.color }}
              />
              <span className="text-[11px]">{domain.name}</span>
            </span>
          )}
        </div>

        {item.plainExplanation && (
          <p
            className="line-clamp-1 pt-0.5 text-[12px]"
            style={{ color: 'var(--text-secondary)' }}
          >
            {item.plainExplanation}
          </p>
        )}
      </div>
    </div>
  );
};

export const TermList: React.FC<TermListProps> = ({
  width,
  isMobile = false,
  isArchivedView = false,
  sidebarCollapsed,
  viewTitle,
  terms,
  domainsById,
  selectedId,
  searchQuery,
  sortMode,
  hasSyncToken = false,
  syncing = false,
  searchInputRef,
  onExpandSidebar,
  onSearchChange,
  onSortModeChange,
  onSelectTerm,
  onNewTerm,
  onTogglePin,
  onToggleFavorite,
  onToggleCollapsed,
  onToggleArchived,
  onReorder,
  onQuickSync,
}) => {
  const [collapsedOpen, setCollapsedOpen] = useState(false);

  const dragEnabled = !isArchivedView && sortMode === 'manual' && searchQuery.trim().length === 0;

  const { pinnedTerms, regularTerms, collapsedTerms } = useMemo(() => {
    if (isArchivedView) {
      return { pinnedTerms: [] as TermEntry[], regularTerms: terms, collapsedTerms: [] as TermEntry[] };
    }
    const pinned: TermEntry[] = [];
    const regular: TermEntry[] = [];
    const collapsed: TermEntry[] = [];
    for (const t of terms) {
      if (t.collapsed) collapsed.push(t);
      else if (t.pinned) pinned.push(t);
      else regular.push(t);
    }
    return { pinnedTerms: pinned, regularTerms: regular, collapsedTerms: collapsed };
  }, [terms, isArchivedView]);

  const showCollapsedBody = collapsedOpen || searchQuery.trim().length > 0;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    onReorder(String(active.id), String(over.id));
  };

  const renderGroupRows = (group: TermEntry[]) =>
    group.map((item, idx) => (
      <SortableTermRow
        key={item.id}
        item={item}
        domain={domainsById[item.domainId]}
        selected={item.id === selectedId}
        isMobile={isMobile}
        isArchivedView={isArchivedView}
        dragEnabled={dragEnabled && !item.collapsed}
        canMoveUp={idx > 0}
        canMoveDown={idx < group.length - 1}
        onSelect={() => onSelectTerm(item.id)}
        onTogglePin={() => onTogglePin(item.id)}
        onToggleFavorite={() => onToggleFavorite(item.id)}
        onToggleCollapsed={() => onToggleCollapsed(item.id)}
        onToggleArchived={() => onToggleArchived(item.id)}
        onMoveUp={() => idx > 0 && onReorder(item.id, group[idx - 1].id)}
        onMoveDown={() => idx < group.length - 1 && onReorder(item.id, group[idx + 1].id)}
      />
    ));

  return (
    <section
      style={{
        width: isMobile ? '100%' : `${width}px`,
        backgroundColor: 'var(--bg-list)',
      }}
      className="flex h-full shrink-0 flex-col"
    >
      {/* Top Bar */}
      <div
        className="flex h-12 shrink-0 items-center justify-between gap-2 px-3"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {!isMobile && sidebarCollapsed && (
            <button
              type="button"
              onClick={onExpandSidebar}
              title="展开侧边栏 (Ctrl+B)"
              className="rounded-md p-1 transition-colors cursor-pointer shrink-0"
              style={{ color: 'var(--text-secondary)' }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--bg-hover)')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
            >
              <PanelLeftOpen size={16} />
            </button>
          )}
          <h2 className="truncate text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            {viewTitle}
          </h2>
          <span className="text-[11.5px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {terms.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isMobile && hasSyncToken && onQuickSync && (
            <button
              type="button"
              onClick={onQuickSync}
              disabled={syncing}
              title="一键同步"
              className="rounded-md p-1.5 cursor-pointer disabled:opacity-50"
              style={{ color: 'var(--text-secondary)' }}
            >
              {syncing ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
            </button>
          )}

          {!isArchivedView && (
            <button
              type="button"
              onClick={onNewTerm}
              title="收录新词条 (Ctrl+N)"
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-foreground)',
              }}
            >
              <Plus size={13} />
              <span>收录</span>
            </button>
          )}
        </div>
      </div>

      {/* Search & Sort Controls */}
      <div
        className="space-y-2 px-3 py-2.5"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div
          className="flex items-center gap-2 rounded-md px-2.5 py-1.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <Search size={14} style={{ color: 'var(--text-muted)' }} className="shrink-0" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={isArchivedView ? '在归档箱内搜索...' : '搜索原词、译名、大白话或标签...'}
            className="w-full bg-transparent text-[13px] outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="rounded p-0.5 cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
              title="清空搜索"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 text-[12px]">
          <label className="flex items-center gap-1.5 min-w-0" style={{ color: 'var(--text-muted)' }}>
            <ArrowUpDown size={12} className="shrink-0" />
            <select
              value={sortMode}
              onChange={(e) => onSortModeChange(e.target.value as SortMode)}
              className="bg-transparent text-[12px] outline-none cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              {SORT_LABELS.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          {dragEnabled && pinnedTerms.length + regularTerms.length > 1 && (
            <span className="text-[11px] shrink-0" style={{ color: 'var(--text-muted)' }}>
              {isMobile ? '点箭头调序' : '悬停左侧可拖拽'}
            </span>
          )}
        </div>
      </div>

      {/* Term List Body */}
      <div className="flex-1 overflow-y-auto px-2 py-2">
        {terms.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center px-4 text-center space-y-2">
            <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
              {searchQuery.trim()
                ? '没有找到匹配的词条'
                : isArchivedView
                  ? '归档箱是空的，不需要的词条可一键移入此处'
                  : '当前分类下还没有词条'}
            </p>
            {!searchQuery.trim() && !isArchivedView && (
              <button
                type="button"
                onClick={onNewTerm}
                className="rounded-md px-3 py-1 text-[12px] cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent)',
                }}
              >
                + 收录第一条词条
              </button>
            )}
          </div>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <div className="space-y-3">
              {pinnedTerms.length > 0 && (
                <div className="space-y-1">
                  {(regularTerms.length > 0 || collapsedTerms.length > 0) && (
                    <div
                      className="px-2 pt-0.5 text-[11px] font-medium tracking-wide"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      已置顶 · {pinnedTerms.length}
                    </div>
                  )}
                  <SortableContext
                    items={pinnedTerms.map((t) => t.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    {renderGroupRows(pinnedTerms)}
                  </SortableContext>
                </div>
              )}

              {regularTerms.length > 0 && (
                <div className="space-y-1">
                  {pinnedTerms.length > 0 && !isArchivedView && (
                    <div
                      className="px-2 pt-1 text-[11px] font-medium tracking-wide"
                      style={{
                        color: 'var(--text-muted)',
                        borderTop: '1px solid var(--border-subtle)',
                      }}
                    >
                      词条 · {regularTerms.length}
                    </div>
                  )}
                  <SortableContext
                    items={regularTerms.map((t) => t.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    {renderGroupRows(regularTerms)}
                  </SortableContext>
                </div>
              )}

              {/* Bottom Quiet Arrow-Toggle Collapsed Section */}
              {collapsedTerms.length > 0 && !isArchivedView && (
                <div
                  className="pt-2"
                  style={{ borderTop: '1px solid var(--border-subtle)' }}
                >
                  <button
                    type="button"
                    onClick={() => setCollapsedOpen((prev) => !prev)}
                    className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-[12px] transition-colors cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--bg-hover)')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                  >
                    {showCollapsedBody ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    <span>已折叠收纳</span>
                    <span className="text-[11px] tabular-nums">· {collapsedTerms.length}</span>
                  </button>

                  {showCollapsedBody && (
                    <div className="mt-1 space-y-1">
                      {renderGroupRows(collapsedTerms)}
                    </div>
                  )}
                </div>
              )}
            </div>
          </DndContext>
        )}
      </div>
    </section>
  );
};
