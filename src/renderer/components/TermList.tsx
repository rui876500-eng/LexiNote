import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  GripVertical,
  Loader2,
  Menu,
  MoreHorizontal,
  PanelLeftOpen,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Star,
  X,
} from 'lucide-react';
import { DomainItem, SortMode, TermEntry } from '../../shared/types';
import { PopoverAnchorRect } from './TermActionDrawer';

interface TermListProps {
  width: number;
  isMobile?: boolean;
  isArchivedView?: boolean;
  sidebarCollapsed: boolean;
  viewTitle: string;
  terms: TermEntry[];
  domainsById: Record<string, DomainItem>;
  selectedId: string | null;
  activeActionTermId?: string | null;
  searchQuery: string;
  sortMode: SortMode;
  reorderMode?: boolean;
  hasSyncToken?: boolean;
  syncing?: boolean;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onExpandSidebar: () => void;
  onSearchChange: (q: string) => void;
  onSortModeChange: (mode: SortMode) => void;
  onToggleReorderMode?: (next: boolean) => void;
  onSelectTerm: (id: string) => void;
  onOpenTermActions?: (term: TermEntry, anchor: PopoverAnchorRect) => void;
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

const LONG_PRESS_MS = 420;
const LONG_PRESS_MOVE_THRESHOLD_PX = 10;

interface SortableTermRowProps {
  item: TermEntry;
  domain?: DomainItem;
  selected: boolean;
  actionMenuOpen: boolean;
  isMobile: boolean;
  isArchivedView: boolean;
  dragEnabled: boolean;
  reorderMode: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onSelect: () => void;
  onOpenActions?: (anchor: PopoverAnchorRect) => void;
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
  actionMenuOpen,
  isMobile,
  isArchivedView,
  dragEnabled,
  reorderMode,
  canMoveUp,
  canMoveDown,
  onSelect,
  onOpenActions,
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

  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const cardElRef = useRef<HTMLDivElement | null>(null);

  const getAnchorRect = (fallbackEl?: HTMLElement | null): PopoverAnchorRect => {
    const targetEl = moreBtnRef.current ?? fallbackEl ?? cardElRef.current;
    if (targetEl) {
      const r = targetEl.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    }
    return { top: 80, bottom: 120, left: 260, right: 360 };
  };

  // Mobile long-press gesture detector (cancels immediately on scroll/move)
  const longPressTimerRef = useRef<number | null>(null);
  const touchOriginRef = useRef<{ x: number; y: number } | null>(null);
  const longPressFiredRef = useRef(false);
  const suppressClickUntilRef = useRef(0);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (longPressFiredRef.current) {
      suppressClickUntilRef.current = Date.now() + 350;
      longPressFiredRef.current = false;
    }
    touchOriginRef.current = null;
  };

  useEffect(() => () => clearLongPress(), []);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isMobile || reorderMode || !onOpenActions) return;
    if (e.touches.length > 1) {
      clearLongPress();
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea')) return;
    const touch = e.touches[0];
    if (!touch) return;
    longPressFiredRef.current = false;
    suppressClickUntilRef.current = 0;
    touchOriginRef.current = { x: touch.clientX, y: touch.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressFiredRef.current = true;
      suppressClickUntilRef.current = Date.now() + 450;
      longPressTimerRef.current = null;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(12);
        } catch {
          // ignore vibration denial
        }
      }
      onOpenActions(getAnchorRect());
    }, LONG_PRESS_MS);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!touchOriginRef.current || longPressTimerRef.current === null) return;
    const touch = e.touches[0];
    if (!touch) return;
    const dx = Math.abs(touch.clientX - touchOriginRef.current.x);
    const dy = Math.abs(touch.clientY - touchOriginRef.current.y);
    if (dx > LONG_PRESS_MOVE_THRESHOLD_PX || dy > LONG_PRESS_MOVE_THRESHOLD_PX) {
      clearLongPress();
    }
  };

  const handleCardClick = () => {
    if (Date.now() < suppressClickUntilRef.current) {
      suppressClickUntilRef.current = 0;
      return;
    }
    if (isMobile && reorderMode) return;
    onSelect();
  };

  // ==================== MOBILE CLEAN CARD LAYOUT ====================
  if (isMobile) {
    return (
      <div
        ref={(node) => {
          setNodeRef(node);
          cardElRef.current = node;
        }}
        onClick={handleCardClick}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={clearLongPress}
        onTouchCancel={clearLongPress}
        onContextMenu={(e) => {
          if (onOpenActions && !reorderMode) {
            e.preventDefault();
          }
        }}
        style={{
          opacity: item.collapsed ? 0.78 : 1,
          backgroundColor: 'var(--bg-surface)',
          borderColor: actionMenuOpen
            ? 'var(--accent)'
            : reorderMode
              ? 'var(--border-strong)'
              : 'var(--border-subtle)',
        }}
        className={`relative flex items-center gap-2.5 rounded-xl border px-3.5 py-3 select-none ${
          reorderMode ? '' : 'tap-press cursor-pointer'
        }`}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="truncate text-[15.5px] font-semibold leading-snug"
              style={{ color: 'var(--text-primary)' }}
            >
              {item.zhTranslation || item.term}
            </span>
            {!isArchivedView && item.pinned && !item.collapsed && (
              <Pin
                size={12}
                fill="currentColor"
                className="shrink-0"
                style={{ color: 'var(--pin-color)' }}
              />
            )}
            {!isArchivedView && item.favorite && (
              <Star
                size={12}
                fill="currentColor"
                className="shrink-0"
                style={{ color: 'var(--star-color)' }}
              />
            )}
          </div>

          <div
            className="flex items-center gap-2 text-[12.5px] min-w-0"
            style={{ color: 'var(--text-muted)' }}
          >
            {item.zhTranslation && item.term && (
              <span className="truncate font-mono text-[12px]">{item.term}</span>
            )}
            {domain && (
              <span className="inline-flex items-center gap-1 shrink-0">
                <span
                  className="inline-block h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: domain.color }}
                />
                <span className="text-[11.5px]">{domain.name}</span>
              </span>
            )}
          </div>

          {item.plainExplanation && (
            <p
              className="line-clamp-2 pt-0.5 text-[13.5px] leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              {item.plainExplanation}
            </p>
          )}
        </div>

        {/* Right Action Area: Reorder Arrows OR Clean Single '⋯' Trigger */}
        <div className="flex items-center gap-1.5 shrink-0">
          {reorderMode && dragEnabled ? (
            <>
              <button
                type="button"
                disabled={!canMoveUp}
                onClick={(e) => {
                  e.stopPropagation();
                  onMoveUp?.();
                }}
                aria-label="上移词条"
                className="tap-press flex h-10 w-10 items-center justify-center rounded-lg border cursor-pointer disabled:opacity-25"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <ArrowUp size={18} />
              </button>
              <button
                type="button"
                disabled={!canMoveDown}
                onClick={(e) => {
                  e.stopPropagation();
                  onMoveDown?.();
                }}
                aria-label="下移词条"
                className="tap-press flex h-10 w-10 items-center justify-center rounded-lg border cursor-pointer disabled:opacity-25"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <ArrowDown size={18} />
              </button>
            </>
          ) : isArchivedView ? (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleArchived();
                }}
                className="tap-press inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent)',
                }}
              >
                <ArchiveRestore size={14} />
                <span>恢复</span>
              </button>
              {onOpenActions && (
                <button
                  ref={moreBtnRef}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenActions(getAnchorRect(e.currentTarget));
                  }}
                  aria-label="打开更多操作"
                  aria-expanded={actionMenuOpen}
                  className="tap-press flex h-9 w-9 items-center justify-center rounded-lg cursor-pointer transition-colors"
                  style={{
                    color: actionMenuOpen ? 'var(--accent)' : 'var(--text-muted)',
                    backgroundColor: actionMenuOpen ? 'var(--accent-soft)' : 'transparent',
                  }}
                >
                  <MoreHorizontal size={19} />
                </button>
              )}
            </>
          ) : (
            onOpenActions && (
              <button
                ref={moreBtnRef}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenActions(getAnchorRect(e.currentTarget));
                }}
                aria-label="打开词条快捷操作"
                aria-expanded={actionMenuOpen}
                className="tap-press flex h-10 w-10 items-center justify-center rounded-lg cursor-pointer transition-colors"
                style={{
                  color: actionMenuOpen ? 'var(--accent)' : 'var(--text-muted)',
                  backgroundColor: actionMenuOpen ? 'var(--accent-soft)' : 'transparent',
                }}
              >
                <MoreHorizontal size={20} />
              </button>
            )
          )}
        </div>
      </div>
    );
  }

  // ==================== DESKTOP COMPACT ROW LAYOUT ====================
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : item.collapsed ? 0.8 : 1,
    backgroundColor: selected ? 'var(--bg-surface)' : undefined,
    borderColor: selected ? 'var(--border-strong)' : 'transparent',
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onSelect}
      className={`group relative flex items-start gap-1.5 rounded-lg border px-2.5 py-2.5 transition-colors cursor-pointer ${
        selected ? '' : 'hover-surface'
      }`}
    >
      {dragEnabled && (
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
  activeActionTermId = null,
  searchQuery,
  sortMode,
  reorderMode = false,
  hasSyncToken = false,
  syncing = false,
  searchInputRef,
  onExpandSidebar,
  onSearchChange,
  onSortModeChange,
  onToggleReorderMode,
  onSelectTerm,
  onOpenTermActions,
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
      return {
        pinnedTerms: [] as TermEntry[],
        regularTerms: terms,
        collapsedTerms: [] as TermEntry[],
      };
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

  const hasReorderableGroup = pinnedTerms.length > 1 || regularTerms.length > 1;
  const canEnterReorder = isMobile && dragEnabled && hasReorderableGroup;
  const activeReorderMode = canEnterReorder && reorderMode;

  useEffect(() => {
    if (reorderMode && !canEnterReorder && onToggleReorderMode) {
      onToggleReorderMode(false);
    }
  }, [reorderMode, canEnterReorder, onToggleReorderMode]);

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
        actionMenuOpen={item.id === activeActionTermId}
        isMobile={isMobile}
        isArchivedView={isArchivedView}
        dragEnabled={dragEnabled && !item.collapsed}
        reorderMode={activeReorderMode && !item.collapsed}
        canMoveUp={idx > 0}
        canMoveDown={idx < group.length - 1}
        onSelect={() => onSelectTerm(item.id)}
        onOpenActions={
          onOpenTermActions ? (anchor) => onOpenTermActions(item, anchor) : undefined
        }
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
        backgroundColor: isMobile ? 'var(--bg-canvas)' : 'var(--bg-list)',
      }}
      className="flex h-full shrink-0 flex-col"
    >
      {/* Top Bar */}
      <div
        className={`flex shrink-0 items-center justify-between gap-2 ${
          isMobile ? 'h-14 px-3' : 'h-12 px-3'
        }`}
        style={{
          backgroundColor: isMobile ? 'var(--bg-canvas)' : undefined,
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {isMobile ? (
            <button
              type="button"
              onClick={onExpandSidebar}
              aria-label="打开导航菜单"
              className="tap-press flex h-9 w-9 shrink-0 items-center justify-center rounded-lg cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <Menu size={21} />
            </button>
          ) : (
            sidebarCollapsed && (
              <button
                type="button"
                onClick={onExpandSidebar}
                title="展开侧边栏 (Ctrl+B)"
                className="hover-surface rounded-md p-1 transition-colors cursor-pointer shrink-0"
                style={{ color: 'var(--text-secondary)' }}
              >
                <PanelLeftOpen size={16} />
              </button>
            )
          )}
          <h2
            className={`truncate font-semibold ${isMobile ? 'text-[16.5px]' : 'text-[14px]'}`}
            style={{ color: 'var(--text-primary)' }}
          >
            {viewTitle}
          </h2>
          <span
            className={`${isMobile ? 'text-[12px]' : 'text-[11.5px]'} tabular-nums shrink-0`}
            style={{ color: 'var(--text-muted)' }}
          >
            {terms.length}
          </span>
        </div>

        <div className={`flex items-center shrink-0 ${isMobile ? 'gap-1' : 'gap-1.5'}`}>
          {isMobile && hasSyncToken && onQuickSync && !activeReorderMode && (
            <button
              type="button"
              onClick={onQuickSync}
              disabled={syncing}
              title="一键同步"
              aria-label="一键双向同步"
              className="tap-press flex h-9 w-9 items-center justify-center rounded-lg cursor-pointer disabled:opacity-50"
              style={{ color: 'var(--text-secondary)' }}
            >
              {syncing ? <Loader2 size={17} className="animate-spin" /> : <RefreshCw size={17} />}
            </button>
          )}

          {canEnterReorder && onToggleReorderMode && (
            <button
              type="button"
              onClick={() => onToggleReorderMode(!activeReorderMode)}
              className="tap-press inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-[12.5px] font-medium transition-colors cursor-pointer"
              style={{
                backgroundColor: activeReorderMode ? 'var(--accent)' : 'var(--bg-surface)',
                color: activeReorderMode ? 'var(--accent-foreground)' : 'var(--text-secondary)',
                border: activeReorderMode ? 'none' : '1px solid var(--border-subtle)',
              }}
            >
              {activeReorderMode ? <Check size={14} /> : <ArrowUpDown size={13} />}
              <span>{activeReorderMode ? '完成调序' : '调序'}</span>
            </button>
          )}

          {!isArchivedView && !activeReorderMode && (
            <button
              type="button"
              onClick={onNewTerm}
              title="收录新词条 (Ctrl+N)"
              className={`inline-flex items-center gap-1 font-medium transition-colors cursor-pointer ${
                isMobile
                  ? 'tap-press h-9 rounded-lg px-2.5 text-[13px]'
                  : 'rounded-md px-2.5 py-1 text-[12px]'
              }`}
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-foreground)',
              }}
            >
              <Plus size={isMobile ? 15 : 13} />
              <span>收录</span>
            </button>
          )}
        </div>
      </div>

      {/* Search & Sort Controls */}
      <div
        className={`${isMobile ? 'space-y-2.5 px-3.5 py-2.5' : 'space-y-2 px-3 py-2.5'}`}
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div
          className={`flex items-center gap-2 ${
            isMobile ? 'h-10 rounded-xl px-3' : 'rounded-md px-2.5 py-1.5'
          }`}
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <Search size={isMobile ? 16 : 14} style={{ color: 'var(--text-muted)' }} className="shrink-0" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={isArchivedView ? '在归档箱内搜索...' : '搜索原词、译名、解释或标签...'}
            className={`w-full bg-transparent outline-none ${isMobile ? 'text-[14.5px]' : 'text-[13px]'}`}
            style={{ color: 'var(--text-primary)' }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className={`rounded-md cursor-pointer ${
                isMobile ? 'tap-press flex h-7 w-7 items-center justify-center' : 'p-0.5'
              }`}
              style={{ color: 'var(--text-muted)' }}
              title="清空搜索"
              aria-label="清空搜索"
            >
              <X size={isMobile ? 15 : 13} />
            </button>
          )}
        </div>

        <div className={`flex items-center justify-between gap-2 ${isMobile ? 'text-[13px]' : 'text-[12px]'}`}>
          <label className="flex items-center gap-1.5 min-w-0" style={{ color: 'var(--text-muted)' }}>
            <ArrowUpDown size={isMobile ? 13 : 12} className="shrink-0" />
            <select
              value={sortMode}
              onChange={(e) => onSortModeChange(e.target.value as SortMode)}
              className={`bg-transparent outline-none cursor-pointer ${isMobile ? 'text-[13px] py-0.5' : 'text-[12px]'}`}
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
          {!isMobile && dragEnabled && hasReorderableGroup && (
            <span className="text-[11px] shrink-0" style={{ color: 'var(--text-muted)' }}>
              悬停左侧可拖拽
            </span>
          )}
          {isMobile && !activeReorderMode && !isArchivedView && terms.length > 0 && (
            <span className="text-[11.5px] shrink-0" style={{ color: 'var(--text-muted)' }}>
              点 ⋯ 或长按快捷操作
            </span>
          )}
        </div>

        {activeReorderMode && (
          <div
            className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-[12.5px]"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--text-primary)',
            }}
          >
            <span>调序模式：点击右侧 ↑ / ↓ 精准调整顺序</span>
          </div>
        )}
      </div>

      {/* Term List Body */}
      <div className={`flex-1 overflow-y-auto ${isMobile ? 'px-3.5 py-3 pb-6' : 'px-2 py-2'}`}>
        {terms.length === 0 ? (
          <div className="flex h-56 flex-col items-center justify-center px-6 text-center space-y-3">
            <p className={`${isMobile ? 'text-[14.5px]' : 'text-[13px]'}`} style={{ color: 'var(--text-muted)' }}>
              {searchQuery.trim()
                ? '没有找到匹配的词条'
                : isArchivedView
                  ? '归档箱是空的，不需要的词条可从操作面板移入此处'
                  : '当前分类下还没有词条'}
            </p>
            {searchQuery.trim() ? (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="tap-press rounded-lg px-3.5 py-2 text-[13px] font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent)',
                }}
              >
                清空搜索条件
              </button>
            ) : (
              !isArchivedView && (
                <button
                  type="button"
                  onClick={onNewTerm}
                  className="tap-press rounded-lg px-4 py-2 text-[13px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                >
                  + 收录第一条词条
                </button>
              )
            )}
          </div>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <div className={isMobile ? 'space-y-4' : 'space-y-3'}>
              {pinnedTerms.length > 0 && (
                <div className={isMobile ? 'space-y-2.5' : 'space-y-1'}>
                  {(regularTerms.length > 0 || collapsedTerms.length > 0) && (
                    <div
                      className={`${isMobile ? 'px-1 text-[12px]' : 'px-2 text-[11px]'} pt-0.5 font-medium tracking-wide`}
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
                <div className={isMobile ? 'space-y-2.5' : 'space-y-1'}>
                  {pinnedTerms.length > 0 && !isArchivedView && (
                    <div
                      className={`${isMobile ? 'px-1 pt-2 text-[12px]' : 'px-2 pt-1 text-[11px]'} font-medium tracking-wide`}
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
                  className="pt-2.5"
                  style={{ borderTop: '1px solid var(--border-subtle)' }}
                >
                  <button
                    type="button"
                    onClick={() => setCollapsedOpen((prev) => !prev)}
                    className={`flex w-full items-center gap-1.5 rounded-lg transition-colors cursor-pointer ${
                      isMobile
                        ? 'tap-press min-h-[42px] px-2.5 py-2 text-[13.5px]'
                        : 'hover-surface px-2 py-1.5 text-[12px]'
                    }`}
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {showCollapsedBody ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    <span>已折叠收纳</span>
                    <span className="text-[12px] tabular-nums">· {collapsedTerms.length}</span>
                  </button>

                  {showCollapsedBody && (
                    <div className={isMobile ? 'mt-2 space-y-2.5' : 'mt-1 space-y-1'}>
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
