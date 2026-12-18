import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Copy,
  Eye,
  EyeOff,
  Pencil,
  Pin,
  Star,
  Trash2,
} from 'lucide-react';
import { formatTermCopyText } from '../../shared/termLogic';
import { DomainItem, TermEntry } from '../../shared/types';
import { copyTextToClipboard } from '../utils/clipboard';

export interface PopoverAnchorRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface TermActionDrawerProps {
  term: TermEntry | null;
  domain?: DomainItem;
  anchorRect?: PopoverAnchorRect | null;
  onClose: () => void;
  onTogglePin: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onToggleCollapsed: (id: string) => void;
  onToggleArchived: (id: string) => void;
  onEditTerm: (term: TermEntry) => void;
  onDeleteTerm: (id: string) => void;
  onNotify: (msg: string) => void;
}

const MENU_WIDTH = 216;
const VIEWPORT_MARGIN = 12;
const ANCHOR_GAP = 6;

interface ComputedPlacement {
  left: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  direction: 'down' | 'up';
}

function computePlacement(
  anchor: PopoverAnchorRect | null | undefined,
  menuHeight: number
): ComputedPlacement {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  if (!anchor) {
    return {
      left: Math.max(VIEWPORT_MARGIN, vw - MENU_WIDTH - VIEWPORT_MARGIN),
      top: 64,
      maxHeight: Math.max(200, vh - 96),
      direction: 'down',
    };
  }

  const left = Math.max(
    VIEWPORT_MARGIN,
    Math.min(anchor.right - MENU_WIDTH, vw - MENU_WIDTH - VIEWPORT_MARGIN)
  );

  const spaceBelow = Math.max(0, vh - anchor.bottom - ANCHOR_GAP - VIEWPORT_MARGIN);
  const spaceAbove = Math.max(0, anchor.top - ANCHOR_GAP - VIEWPORT_MARGIN);

  const openDown = spaceBelow >= menuHeight || spaceBelow >= spaceAbove;
  if (openDown) {
    return {
      left,
      top: Math.max(VIEWPORT_MARGIN, anchor.bottom + ANCHOR_GAP),
      maxHeight: Math.max(180, spaceBelow),
      direction: 'down',
    };
  }

  return {
    left,
    bottom: Math.max(VIEWPORT_MARGIN, vh - anchor.top + ANCHOR_GAP),
    maxHeight: Math.max(180, spaceAbove),
    direction: 'up',
  };
}

export const TermActionDrawer: React.FC<TermActionDrawerProps> = ({
  term,
  anchorRect,
  onClose,
  onTogglePin,
  onToggleFavorite,
  onToggleCollapsed,
  onToggleArchived,
  onEditTerm,
  onDeleteTerm,
  onNotify,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [measuredHeight, setMeasuredHeight] = useState<number>(332);

  useEffect(() => {
    setConfirmDelete(false);
  }, [term?.id]);

  // Close cleanly on Escape or viewport resize
  useEffect(() => {
    if (!term) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const onResize = () => onClose();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [term, onClose]);

  useLayoutEffect(() => {
    if (!term || !menuRef.current) return;
    const h = menuRef.current.scrollHeight;
    if (h > 0 && Math.abs(h - measuredHeight) > 2) {
      setMeasuredHeight(h);
    }
  }, [term, confirmDelete, measuredHeight]);

  if (!term) return null;

  const isArchived = Boolean(term.archived);
  const isCollapsed = Boolean(term.collapsed);
  const estimatedHeight = isArchived ? 210 : 344;
  const placement = computePlacement(anchorRect, Math.max(estimatedHeight, measuredHeight));

  const handleCopy = async () => {
    const text = formatTermCopyText(term);
    const ok = await copyTextToClipboard(text);
    onNotify(ok ? '已复制词条与解释' : '复制失败，请进入阅读页手动选中复制');
    onClose();
  };

  const runAndClose = (action: () => void) => {
    action();
    onClose();
  };

  const rowClass =
    'tap-press hover-surface flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] transition-colors cursor-pointer select-none';

  return (
    <div
      className="fixed inset-0 z-40 animate-backdrop-in"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.14)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="词条快捷操作菜单"
    >
      <div
        ref={menuRef}
        className={`fixed overflow-y-auto rounded-2xl p-1.5 ${
          placement.direction === 'up' ? 'animate-popover-up' : 'animate-popover-down'
        }`}
        style={{
          width: `${MENU_WIDTH}px`,
          maxWidth: `calc(100vw - ${VIEWPORT_MARGIN * 2}px)`,
          left: `${placement.left}px`,
          top: placement.top !== undefined ? `${placement.top}px` : undefined,
          bottom: placement.bottom !== undefined ? `${placement.bottom}px` : undefined,
          maxHeight: `${placement.maxHeight}px`,
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border-strong)',
          boxShadow: '0 12px 32px rgba(0, 0, 0, 0.16), 0 2px 8px rgba(0, 0, 0, 0.08)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {!isArchived ? (
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => runAndClose(() => onTogglePin(term.id))}
              className={rowClass}
              style={{ color: 'var(--text-primary)' }}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Pin
                  size={16}
                  fill={term.pinned ? 'currentColor' : 'none'}
                  style={{ color: term.pinned ? 'var(--pin-color)' : 'var(--text-secondary)' }}
                  className="shrink-0"
                />
                <span className="truncate">{term.pinned ? '取消置顶' : '置顶词条'}</span>
              </span>
              {term.pinned && (
                <span
                  className="rounded px-1.5 py-0.5 text-[10.5px] shrink-0"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  已置顶
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => runAndClose(() => onToggleFavorite(term.id))}
              className={rowClass}
              style={{ color: 'var(--text-primary)' }}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Star
                  size={16}
                  fill={term.favorite ? 'currentColor' : 'none'}
                  style={{ color: term.favorite ? 'var(--star-color)' : 'var(--text-secondary)' }}
                  className="shrink-0"
                />
                <span className="truncate">{term.favorite ? '取消收藏' : '加入收藏'}</span>
              </span>
              {term.favorite && (
                <span
                  className="rounded px-1.5 py-0.5 text-[10.5px] shrink-0"
                  style={{ backgroundColor: 'var(--tag-bg)', color: 'var(--star-color)' }}
                >
                  已收藏
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => runAndClose(() => onToggleCollapsed(term.id))}
              className={rowClass}
              style={{ color: 'var(--text-primary)' }}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                {isCollapsed ? (
                  <Eye size={16} style={{ color: 'var(--accent)' }} className="shrink-0" />
                ) : (
                  <EyeOff size={16} style={{ color: 'var(--text-secondary)' }} className="shrink-0" />
                )}
                <span className="truncate">{isCollapsed ? '取消折叠' : '折叠收纳'}</span>
              </span>
              {isCollapsed && (
                <span
                  className="rounded px-1.5 py-0.5 text-[10.5px] shrink-0"
                  style={{ backgroundColor: 'var(--tag-bg)', color: 'var(--text-muted)' }}
                >
                  已折叠
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => runAndClose(() => onToggleArchived(term.id))}
              className={rowClass}
              style={{ color: 'var(--text-primary)' }}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Archive size={16} style={{ color: 'var(--text-secondary)' }} className="shrink-0" />
                <span className="truncate">移入归档箱</span>
              </span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => runAndClose(() => onToggleArchived(term.id))}
            className={rowClass}
            style={{ color: 'var(--accent)', fontWeight: 500 }}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <ArchiveRestore size={16} className="shrink-0" />
              <span className="truncate">恢复显示</span>
            </span>
          </button>
        )}

        <div className="my-1 mx-2" style={{ borderTop: '1px solid var(--border-subtle)' }} />

        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className={rowClass}
            style={{ color: 'var(--text-primary)' }}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Copy size={16} style={{ color: 'var(--text-secondary)' }} className="shrink-0" />
              <span className="truncate">复制解释</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => runAndClose(() => onEditTerm(term))}
            className={rowClass}
            style={{ color: 'var(--text-primary)' }}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Pencil size={16} style={{ color: 'var(--text-secondary)' }} className="shrink-0" />
              <span className="truncate">编辑词条</span>
            </span>
          </button>
        </div>

        <div className="my-1 mx-2" style={{ borderTop: '1px solid var(--border-subtle)' }} />

        {confirmDelete ? (
          <div
            className="rounded-xl p-2 space-y-2"
            style={{ backgroundColor: 'var(--danger-soft)' }}
          >
            <div className="px-1 text-[12px] font-medium" style={{ color: 'var(--danger)' }}>
              确认彻底删除此词条？
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => runAndClose(() => onDeleteTerm(term.id))}
                className="tap-press flex-1 rounded-lg py-1.5 text-[12.5px] font-medium cursor-pointer"
                style={{ backgroundColor: 'var(--danger)', color: '#FFFFFF' }}
              >
                确认删除
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="tap-press rounded-lg px-2.5 py-1.5 text-[12.5px] cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-secondary)',
                }}
              >
                取消
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className={rowClass}
            style={{ color: 'var(--danger)' }}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Trash2 size={16} className="shrink-0" />
              <span className="truncate">彻底删除</span>
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
