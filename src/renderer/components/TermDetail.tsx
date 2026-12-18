import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  Sparkles,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { formatTermCopyText, splitTagInput } from '../../shared/termLogic';
import {
  AISettingsPublic,
  DOMAIN_COLOR_PALETTE,
  DomainItem,
  TermEntry,
  TermRelation,
  UNCATEGORIZED_DOMAIN_ID,
} from '../../shared/types';
import { lexinoteApi } from '../api';
import { copyTextToClipboard } from '../utils/clipboard';
import { PopoverAnchorRect } from './TermActionDrawer';
import { TermMindMap } from './TermMindMap';

export interface TermDraft {
  id?: string;
  term: string;
  zhTranslation: string;
  plainExplanation: string;
  domainId: string;
  tags: string[];
  note: string;
  pinned: boolean;
  favorite: boolean;
}

interface TermDetailProps {
  term: TermEntry | null;
  isMobile?: boolean;
  isCreating: boolean;
  isEditing: boolean;
  defaultDomainId: string;
  domains: DomainItem[];
  domainsById: Record<string, DomainItem>;
  allTerms: TermEntry[];
  allTags: string[];
  aiSettings: AISettingsPublic | null;
  discardConfirmOpen?: boolean;
  shortcutsDisabled?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onRequestCancelEdit?: () => void;
  onCloseDiscardConfirm?: () => void;
  onConfirmDiscardEdit?: () => void;
  onBackMobile?: () => void;
  onOpenMobileActions?: (term: TermEntry, anchor: PopoverAnchorRect) => void;
  actionMenuOpen?: boolean;
  onQuickAddDomain?: (name: string, color: string) => DomainItem;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveDraft: (draft: TermDraft) => void;
  onDeleteTerm: (id: string) => void;
  onTogglePin: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onToggleCollapsed: (id: string) => void;
  onToggleArchived: (id: string) => void;
  onUpdateRelations: (termId: string, nextRelations: TermRelation[]) => void;
  onJumpToTerm: (termId: string) => void;
  onSelectTag: (tag: string) => void;
  onNewTerm: () => void;
  onNotify: (msg: string) => void;
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function serializeDraftSnapshot(draft: TermDraft): string {
  return JSON.stringify({
    term: draft.term.trim(),
    zhTranslation: draft.zhTranslation.trim(),
    plainExplanation: draft.plainExplanation.trim(),
    domainId: draft.domainId,
    tags: draft.tags,
    note: draft.note.trim(),
    pinned: draft.pinned,
    favorite: draft.favorite,
  });
}

const DELIMITER_REGEX = /[,，、;；\r\n]/;

export const TermDetail: React.FC<TermDetailProps> = ({
  term,
  isMobile = false,
  isCreating,
  isEditing,
  defaultDomainId,
  domains,
  domainsById,
  allTerms,
  allTags,
  aiSettings,
  discardConfirmOpen = false,
  shortcutsDisabled = false,
  onDirtyChange,
  onRequestCancelEdit,
  onCloseDiscardConfirm,
  onConfirmDiscardEdit,
  onBackMobile,
  onOpenMobileActions,
  actionMenuOpen = false,
  onQuickAddDomain,
  onStartEdit,
  onCancelEdit,
  onSaveDraft,
  onDeleteTerm,
  onTogglePin,
  onToggleFavorite,
  onToggleCollapsed,
  onToggleArchived,
  onUpdateRelations,
  onJumpToTerm,
  onSelectTag,
  onNewTerm,
  onNotify,
}) => {
  const editingActive = isCreating || isEditing;
  const aiEnabled = Boolean(aiSettings?.enabled);

  const [draft, setDraft] = useState<TermDraft>({
    term: '',
    zhTranslation: '',
    plainExplanation: '',
    domainId: defaultDomainId || UNCATEGORIZED_DOMAIN_ID,
    tags: [],
    note: '',
    pinned: false,
    favorite: false,
  });
  const [initialSnapshot, setInitialSnapshot] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);

  // Quick inline domain creation inside editor
  const [creatingDomainInline, setCreatingDomainInline] = useState(false);
  const [inlineDomainName, setInlineDomainName] = useState('');
  const [inlineDomainColor, setInlineDomainColor] = useState<string>(DOMAIN_COLOR_PALETTE[0]);

  const isComposingRef = useRef(false);
  const articleRef = useRef<HTMLElement | null>(null);
  const termRef = useRef(term);
  termRef.current = term;
  const domainsRef = useRef(domains);
  domainsRef.current = domains;
  const defaultDomainIdRef = useRef(defaultDomainId);
  defaultDomainIdRef.current = defaultDomainId;

  // Reset transient reading-view UI state and scroll position whenever the selected term changes
  useEffect(() => {
    setConfirmDelete(false);
    setCopied(false);
    if (articleRef.current) {
      articleRef.current.scrollTop = 0;
    }
  }, [term?.id]);

  // Initialize draft ONLY when entering create/edit mode or switching edited term ID.
  // Never depend on `domains` or full `term` object reference, otherwise adding a domain
  // or syncing in background would wipe the user's in-progress writing!
  const editingTermId = isEditing ? (term?.id ?? null) : null;
  useEffect(() => {
    setConfirmDelete(false);
    setAiNotice(null);
    setTagInput('');
    setCreatingDomainInline(false);
    setInlineDomainName('');

    if (isCreating) {
      const nextDraft: TermDraft = {
        term: '',
        zhTranslation: '',
        plainExplanation: '',
        domainId:
          defaultDomainIdRef.current || domainsRef.current[0]?.id || UNCATEGORIZED_DOMAIN_ID,
        tags: [],
        note: '',
        pinned: false,
        favorite: false,
      };
      setDraft(nextDraft);
      setInitialSnapshot(serializeDraftSnapshot(nextDraft));
    } else if (isEditing && editingTermId && termRef.current) {
      const target = termRef.current;
      const nextDraft: TermDraft = {
        id: target.id,
        term: target.term,
        zhTranslation: target.zhTranslation,
        plainExplanation: target.plainExplanation,
        domainId: target.domainId,
        tags: [...target.tags],
        note: target.note,
        pinned: target.pinned,
        favorite: target.favorite,
      };
      setDraft(nextDraft);
      setInitialSnapshot(serializeDraftSnapshot(nextDraft));
    }
  }, [isCreating, isEditing, editingTermId]);

  const isDirty = useMemo(() => {
    if (!editingActive) return false;
    if (tagInput.trim().length > 0) return true;
    return serializeDraftSnapshot(draft) !== initialSnapshot;
  }, [editingActive, draft, tagInput, initialSnapshot]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const triggerCancel = () => {
    if (onRequestCancelEdit) {
      onRequestCancelEdit();
    } else {
      onCancelEdit();
    }
  };

  const commitTagsFromRaw = (raw: string) => {
    const tokens = splitTagInput(raw);
    if (tokens.length === 0) {
      setTagInput('');
      return;
    }
    setDraft((prev) => {
      const next = [...prev.tags];
      for (const token of tokens) {
        if (!next.includes(token)) next.push(token);
      }
      return { ...prev, tags: next };
    });
    setTagInput('');
  };

  const handleTagInputChange = (value: string) => {
    if (!isComposingRef.current && DELIMITER_REGEX.test(value)) {
      const endsWithDelimiter = /[,，、;；\r\n]\s*$/.test(value);
      const parts = value.split(/[,，、;；\r\n]+/);
      const completedText = endsWithDelimiter ? value : parts.slice(0, -1).join(',');
      const trailing = endsWithDelimiter ? '' : (parts[parts.length - 1] ?? '');
      const tokens = splitTagInput(completedText);
      if (tokens.length > 0) {
        setDraft((prev) => {
          const next = [...prev.tags];
          for (const token of tokens) {
            if (!next.includes(token)) next.push(token);
          }
          return { ...prev, tags: next };
        });
      }
      setTagInput(trailing);
      return;
    }
    setTagInput(value);
  };

  const handleRemoveTag = (tag: string) => {
    setDraft((prev) => ({ ...prev, tags: prev.tags.filter((t) => t !== tag) }));
  };

  const handleSubmit = (): boolean => {
    if (!draft.term.trim() && !draft.zhTranslation.trim()) {
      onCloseDiscardConfirm?.();
      onNotify('请至少填写「专业原词」或「中文译名」其中一项。');
      return false;
    }
    const pendingTokens = splitTagInput(tagInput);
    const mergedTags = Array.from(new Set([...draft.tags, ...pendingTokens]));

    onSaveDraft({
      ...draft,
      term: draft.term.trim(),
      zhTranslation: draft.zhTranslation.trim(),
      plainExplanation: draft.plainExplanation.trim(),
      note: draft.note.trim(),
      tags: mergedTags,
    });
    setTagInput('');
    return true;
  };

  const handleQuickCreateDomain = () => {
    if (!onQuickAddDomain) return;
    const trimmed = inlineDomainName.trim();
    if (!trimmed) {
      onNotify('请输入新领域名称');
      return;
    }
    const created = onQuickAddDomain(trimmed, inlineDomainColor);
    setDraft((prev) => ({ ...prev, domainId: created.id }));
    setInlineDomainName('');
    setInlineDomainColor(DOMAIN_COLOR_PALETTE[(domains.length + 1) % DOMAIN_COLOR_PALETTE.length]);
    setCreatingDomainInline(false);
  };

  useEffect(() => {
    if (!editingActive || shortcutsDisabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSubmit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (discardConfirmOpen) {
          onCloseDiscardConfirm?.();
        } else {
          triggerCancel();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleAIGenerate = async () => {
    const sourceTerm = draft.term.trim() || draft.zhTranslation.trim();
    if (!sourceTerm) {
      setAiNotice('请先输入专业原词。');
      return;
    }

    setAiLoading(true);
    setAiNotice(null);
    const domainName = domains.find((d) => d.id === draft.domainId)?.name;
    const res = await lexinoteApi.generateWithAI({
      term: sourceTerm,
      domainName: domainName === '未分类' ? undefined : domainName,
    });
    setAiLoading(false);

    if (!res.ok || !res.data) {
      setAiNotice(res.error ?? 'AI 生成失败，请检查网络或设置。');
      return;
    }

    setDraft((prev) => ({
      ...prev,
      zhTranslation: res.data!.zhTranslation || prev.zhTranslation,
      plainExplanation: res.data!.plainExplanation || prev.plainExplanation,
      note: prev.note ? prev.note : res.data!.noteSuggestion,
    }));
    setAiNotice('已生成参考草稿，可按需微调后再保存。');
  };

  const handleCopyPlain = async () => {
    if (!term) return;
    const text = formatTermCopyText(term);
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(true);
      onNotify('已复制词条与解释');
      setTimeout(() => setCopied(false), 1600);
    } else {
      onNotify('复制失败，请手动选中文本复制。');
    }
  };

  // ==================== EDITING OR CREATING MODE ====================
  if (editingActive) {
    const suggestedTags = allTags.filter((t) => !draft.tags.includes(t)).slice(0, 8);

    return (
      <main
        className="relative flex h-full flex-1 flex-col overflow-hidden"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        {/* Top Editor Header */}
        <div
          className={`flex shrink-0 items-center justify-between ${
            isMobile ? 'h-14 px-3' : 'h-12 px-6'
          }`}
          style={{ borderBottom: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {isMobile && (
              <button
                type="button"
                onClick={triggerCancel}
                aria-label="返回"
                className="tap-press inline-flex h-10 items-center gap-1 rounded-lg px-2 text-[14.5px] cursor-pointer"
                style={{ color: 'var(--text-primary)' }}
              >
                <ArrowLeft size={19} />
                <span>返回</span>
              </button>
            )}
            <span
              className={`truncate font-semibold ${isMobile ? 'text-[16px]' : 'text-[14px]'}`}
              style={{ color: 'var(--text-primary)' }}
            >
              {isCreating ? '收录新词条' : '编辑词条'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isMobile && (
              <button
                type="button"
                onClick={triggerCancel}
                className="hover-surface rounded-md px-3 py-1.5 text-[12.5px] transition-colors cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                取消 (Esc)
              </button>
            )}
            <button
              type="button"
              onClick={handleSubmit}
              className={`inline-flex items-center gap-1.5 font-medium transition-colors cursor-pointer ${
                isMobile
                  ? 'tap-press h-9 rounded-lg px-4 text-[14px]'
                  : 'rounded-md px-3.5 py-1.5 text-[12.5px]'
              }`}
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-foreground)',
              }}
            >
              <Check size={isMobile ? 16 : 14} />
              <span>{isMobile ? '保存' : '保存 (Ctrl+S)'}</span>
            </button>
          </div>
        </div>

        {/* Editor Scrollable Body */}
        <div
          className={`flex-1 overflow-y-auto ${
            isMobile ? 'px-4 py-5 pb-12' : 'px-6 py-6'
          }`}
        >
          <div className="mx-auto max-w-2xl space-y-5">
            {/* Term (AI button is completely hidden unless explicitly enabled in Settings) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  className={`${isMobile ? 'text-[13.5px]' : 'text-[12.5px]'} font-medium`}
                  style={{ color: 'var(--text-secondary)' }}
                >
                  专业原词 / 缩写
                </label>
                {aiEnabled && (
                  <button
                    type="button"
                    onClick={handleAIGenerate}
                    disabled={aiLoading}
                    className={`inline-flex items-center gap-1 rounded-md transition-opacity cursor-pointer disabled:opacity-40 ${
                      isMobile
                        ? 'tap-press px-2.5 py-1 text-[12.5px]'
                        : 'px-2 py-0.5 text-[11.5px] opacity-75 hover:opacity-100'
                    }`}
                    style={{
                      backgroundColor: isMobile ? 'var(--accent-soft)' : 'transparent',
                      color: isMobile ? 'var(--accent)' : 'var(--text-muted)',
                    }}
                  >
                    {aiLoading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                    <span>{aiLoading ? '生成草稿...' : 'AI 草稿辅助'}</span>
                  </button>
                )}
              </div>
              <input
                type="text"
                value={draft.term}
                onChange={(e) => setDraft((prev) => ({ ...prev, term: e.target.value }))}
                placeholder="例如：Idempotency、Sunk Cost、熵增..."
                autoFocus={!isMobile && isCreating}
                className={`w-full rounded-xl px-3.5 outline-none ${
                  isMobile ? 'py-2.5 text-[15px]' : 'py-2 text-[14px]'
                }`}
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                }}
              />

              {aiEnabled && aiNotice && (
                <div
                  className="rounded-xl px-3.5 py-2.5 text-[12.5px] leading-relaxed break-words"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {aiNotice}
                </div>
              )}
            </div>

            {/* Chinese Translation + Domain (with inline quick-create domain!) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  className={`${isMobile ? 'text-[13.5px]' : 'text-[12.5px]'} font-medium`}
                  style={{ color: 'var(--text-secondary)' }}
                >
                  中文译名
                </label>
                <input
                  type="text"
                  value={draft.zhTranslation}
                  onChange={(e) => setDraft((prev) => ({ ...prev, zhTranslation: e.target.value }))}
                  placeholder="例如：幂等性"
                  className={`w-full rounded-xl px-3.5 outline-none ${
                    isMobile ? 'py-2.5 text-[15px]' : 'py-2 text-[14px]'
                  }`}
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    className={`${isMobile ? 'text-[13.5px]' : 'text-[12.5px]'} font-medium`}
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    所属领域
                  </label>
                  {onQuickAddDomain && (
                    <button
                      type="button"
                      onClick={() => setCreatingDomainInline((prev) => !prev)}
                      className="tap-press inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[12px] font-medium cursor-pointer"
                      style={{ color: 'var(--accent)' }}
                    >
                      <Plus size={12} />
                      <span>{creatingDomainInline ? '收起' : '新建领域'}</span>
                    </button>
                  )}
                </div>
                <select
                  value={draft.domainId}
                  onChange={(e) => setDraft((prev) => ({ ...prev, domainId: e.target.value }))}
                  className={`w-full rounded-xl px-3 outline-none cursor-pointer ${
                    isMobile ? 'py-2.5 text-[15px]' : 'py-2 text-[14px]'
                  }`}
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {domains.map((d) => (
                    <option
                      key={d.id}
                      value={d.id}
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {creatingDomainInline && onQuickAddDomain && (
              <div
                className="rounded-xl p-3.5 space-y-3"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-strong)',
                }}
              >
                <div className="text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  快捷新建领域（保存后自动选中，不丢失当前草稿）
                </div>
                <input
                  type="text"
                  value={inlineDomainName}
                  onChange={(e) => setInlineDomainName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleQuickCreateDomain();
                    }
                  }}
                  placeholder="输入新领域名称，如：人工智能、法学..."
                  className="w-full rounded-lg px-3 py-2 text-[14px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {DOMAIN_COLOR_PALETTE.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setInlineDomainColor(c)}
                        aria-label={`选择领域颜色 ${c}`}
                        className="h-5 w-5 rounded-full cursor-pointer"
                        style={{
                          backgroundColor: c,
                          outline: inlineDomainColor === c ? '2px solid var(--text-primary)' : 'none',
                          outlineOffset: '1.5px',
                        }}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCreatingDomainInline(false)}
                      className="tap-press rounded-lg px-3 py-1.5 text-[12.5px] cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={handleQuickCreateDomain}
                      className="tap-press rounded-lg px-3.5 py-1.5 text-[12.5px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-foreground)',
                      }}
                    >
                      创建并选中
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Explanation */}
            <div className="space-y-1.5">
              <label
                className={`${isMobile ? 'text-[13.5px]' : 'text-[12.5px]'} font-medium`}
                style={{ color: 'var(--text-secondary)' }}
              >
                解释
              </label>
              <textarea
                rows={isMobile ? 7 : 6}
                value={draft.plainExplanation}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, plainExplanation: e.target.value }))
                }
                placeholder="输入对概念的解释，可用自己的语言或结合参考整理，支持换行举例..."
                className={`w-full resize-y rounded-xl px-3.5 py-2.5 leading-relaxed outline-none ${
                  isMobile ? 'text-[15px]' : 'text-[14px]'
                }`}
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                }}
              />
            </div>

            {/* Tags (IME-safe multi-delimiter auto-split + explicit Add button) */}
            <div className="space-y-2">
              <label
                className={`${isMobile ? 'text-[13.5px]' : 'text-[12.5px]'} font-medium`}
                style={{ color: 'var(--text-secondary)' }}
              >
                自由标签（支持逗号 / 顿号自动拆分，或点右侧添加）
              </label>
              <div
                className="flex flex-wrap items-center gap-1.5 rounded-xl px-3 py-2"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {draft.tags.map((tag) => (
                  <span
                    key={tag}
                    className={`inline-flex items-center gap-1 rounded-lg ${
                      isMobile ? 'px-2.5 py-1 text-[13px]' : 'px-2 py-0.5 text-[12px]'
                    }`}
                    style={{
                      backgroundColor: 'var(--tag-bg)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    #{tag}
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(tag)}
                      aria-label={`移除标签 ${tag}`}
                      className="cursor-pointer opacity-70 hover:opacity-100 p-0.5"
                    >
                      <X size={isMobile ? 13 : 11} />
                    </button>
                  </span>
                ))}
                <div className="flex min-w-[160px] flex-1 items-center gap-1.5">
                  <input
                    type="text"
                    enterKeyHint="done"
                    value={tagInput}
                    onCompositionStart={() => {
                      isComposingRef.current = true;
                    }}
                    onCompositionEnd={(e) => {
                      isComposingRef.current = false;
                      handleTagInputChange(e.currentTarget.value);
                    }}
                    onChange={(e) => handleTagInputChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (isComposingRef.current) return;
                      if (e.key === 'Enter' || e.key === ',' || e.key === '，' || e.key === '、') {
                        e.preventDefault();
                        commitTagsFromRaw(tagInput);
                      } else if (e.key === 'Backspace' && !tagInput && draft.tags.length > 0) {
                        handleRemoveTag(draft.tags[draft.tags.length - 1]);
                      }
                    }}
                    placeholder={
                      draft.tags.length === 0 ? '输入标签，如：高频、决策' : '继续添加标签...'
                    }
                    className={`min-w-0 flex-1 bg-transparent outline-none ${
                      isMobile ? 'py-1 text-[14.5px]' : 'text-[13px]'
                    }`}
                    style={{ color: 'var(--text-primary)' }}
                  />
                  <button
                    type="button"
                    onClick={() => commitTagsFromRaw(tagInput)}
                    disabled={!tagInput.trim()}
                    className={`shrink-0 inline-flex items-center gap-0.5 rounded-lg font-medium cursor-pointer disabled:opacity-35 ${
                      isMobile ? 'tap-press px-2.5 py-1.5 text-[12.5px]' : 'px-2 py-1 text-[11.5px]'
                    }`}
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent)',
                    }}
                  >
                    <Plus size={13} />
                    <span>添加</span>
                  </button>
                </div>
              </div>

              {suggestedTags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                  <span style={{ color: 'var(--text-muted)' }}>已有标签：</span>
                  {suggestedTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => commitTagsFromRaw(tag)}
                      className={`rounded-lg transition-colors cursor-pointer ${
                        isMobile ? 'tap-press px-2.5 py-1 text-[12.5px]' : 'px-2 py-0.5'
                      }`}
                      style={{
                        backgroundColor: 'var(--tag-bg)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      + {tag}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Optional Note */}
            <div className="space-y-1.5">
              <label
                className={`${isMobile ? 'text-[13.5px]' : 'text-[12.5px]'} font-medium`}
                style={{ color: 'var(--text-secondary)' }}
              >
                补充备注（选填）
              </label>
              <textarea
                rows={3}
                value={draft.note}
                onChange={(e) => setDraft((prev) => ({ ...prev, note: e.target.value }))}
                placeholder="可记录出处、常见场景或易混提醒，留空不显示..."
                className={`w-full resize-y rounded-xl px-3.5 py-2.5 leading-relaxed outline-none ${
                  isMobile ? 'text-[14.5px]' : 'text-[13.5px]'
                }`}
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                }}
              />
            </div>

            {/* Pin & Favorite switches */}
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, pinned: !prev.pinned }))}
                className={`inline-flex items-center gap-1.5 rounded-xl transition-colors cursor-pointer ${
                  isMobile ? 'tap-press px-4 py-2 text-[13.5px]' : 'px-3 py-1.5 text-[12.5px]'
                }`}
                style={{
                  backgroundColor: draft.pinned ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  color: draft.pinned ? 'var(--pin-color)' : 'var(--text-secondary)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <Pin size={14} fill={draft.pinned ? 'currentColor' : 'none'} />
                <span>{draft.pinned ? '已置顶' : '置顶词条'}</span>
              </button>

              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, favorite: !prev.favorite }))}
                className={`inline-flex items-center gap-1.5 rounded-xl transition-colors cursor-pointer ${
                  isMobile ? 'tap-press px-4 py-2 text-[13.5px]' : 'px-3 py-1.5 text-[12.5px]'
                }`}
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: draft.favorite ? 'var(--star-color)' : 'var(--text-secondary)',
                  border: `1px solid ${draft.favorite ? 'var(--star-color)' : 'var(--border-subtle)'}`,
                }}
              >
                <Star size={14} fill={draft.favorite ? 'currentColor' : 'none'} />
                <span>{draft.favorite ? '已收藏' : '加入收藏'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Unsaved Draft Confirmation Modal */}
        {discardConfirmOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-5 animate-backdrop-in"
            style={{ backgroundColor: 'rgba(0, 0, 0, 0.45)' }}
            onClick={onCloseDiscardConfirm}
            role="dialog"
            aria-modal="true"
            aria-label="未保存修改确认"
          >
            <div
              className="w-full max-w-sm rounded-2xl p-5 space-y-4 shadow-2xl"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-strong)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="space-y-1.5">
                <h3 className="text-[16px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  有未保存的修改
                </h3>
                <p className="text-[13.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  直接退出将丢失本次填写的内容，是否先保存？
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleSubmit();
                  }}
                  className="tap-press w-full rounded-xl py-2.5 text-[14px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-foreground)',
                  }}
                >
                  保存并退出
                </button>
                <button
                  type="button"
                  onClick={() => onConfirmDiscardEdit?.()}
                  className="tap-press w-full rounded-xl py-2.5 text-[14px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--danger-soft)',
                    color: 'var(--danger)',
                  }}
                >
                  放弃修改并离开
                </button>
                <button
                  type="button"
                  onClick={() => onCloseDiscardConfirm?.()}
                  className="tap-press w-full rounded-xl py-2.5 text-[14px] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--text-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  继续编辑
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    );
  }

  // ==================== EMPTY STATE ====================
  if (!term) {
    return (
      <main
        className="flex h-full flex-1 flex-col items-center justify-center px-6 text-center"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        <div className="max-w-sm space-y-3">
          <p className="text-[15px] font-medium" style={{ color: 'var(--text-primary)' }}>
            选择一条词条开始阅读
          </p>
          <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            用你自己的语言记下难懂的专业概念，随时查阅、折叠或归档。
          </p>
          <button
            type="button"
            onClick={onNewTerm}
            className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-[13px] font-medium cursor-pointer"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-foreground)',
            }}
          >
            <Plus size={14} />
            <span>收录新词条</span>
          </button>
        </div>
      </main>
    );
  }

  const domain = domains.find((d) => d.id === term.domainId);
  const isArchived = Boolean(term.archived);
  const isCollapsed = Boolean(term.collapsed);

  // ==================== READING CANVAS ====================
  return (
    <main
      className="flex h-full flex-1 flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      {/* Top Action Bar */}
      <div
        className={`flex shrink-0 items-center justify-between gap-2 ${
          isMobile ? 'h-14 px-3' : 'h-12 px-6'
        }`}
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div
          className="flex items-center gap-2 text-[12px] min-w-0"
          style={{ color: 'var(--text-muted)' }}
        >
          {isMobile && onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              className="tap-press inline-flex h-10 items-center gap-1 rounded-lg px-2 text-[15px] font-medium cursor-pointer shrink-0"
              style={{ color: 'var(--text-primary)' }}
            >
              <ArrowLeft size={19} />
              <span>返回</span>
            </button>
          )}
          {domain && !isMobile && (
            <span className="inline-flex items-center gap-1.5 truncate">
              <span
                className="inline-block h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: domain.color }}
              />
              <span>{domain.name}</span>
            </span>
          )}
        </div>

        {isMobile ? (
          /* Minimalist Mobile Reading Top Bar: ONLY Edit + '⋯' (opens anchored popover menu) */
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onStartEdit}
              className="tap-press inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-[13.5px] font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <Pencil size={14} />
              <span>编辑</span>
            </button>

            {onOpenMobileActions && (
              <button
                type="button"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  onOpenMobileActions(term, {
                    top: r.top,
                    bottom: r.bottom,
                    left: r.left,
                    right: r.right,
                  });
                }}
                aria-label="打开更多操作"
                aria-expanded={actionMenuOpen}
                className="tap-press flex h-10 w-10 items-center justify-center rounded-lg cursor-pointer transition-colors"
                style={{
                  backgroundColor: actionMenuOpen ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  color: actionMenuOpen ? 'var(--accent)' : 'var(--text-primary)',
                  border: `1px solid ${actionMenuOpen ? 'var(--accent)' : 'var(--border-subtle)'}`,
                }}
              >
                <MoreHorizontal size={20} />
              </button>
            )}
          </div>
        ) : (
          /* Desktop Action Bar */
          <div className="flex items-center gap-1 shrink-0">
            {!isArchived && (
              <>
                <button
                  type="button"
                  onClick={() => onTogglePin(term.id)}
                  title={term.pinned ? '取消置顶' : '置顶词条'}
                  className="hover-surface inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] transition-colors cursor-pointer"
                  style={{
                    backgroundColor: term.pinned ? 'var(--accent-soft)' : undefined,
                    color: term.pinned ? 'var(--pin-color)' : 'var(--text-secondary)',
                  }}
                >
                  <Pin size={13} fill={term.pinned ? 'currentColor' : 'none'} />
                  <span>{term.pinned ? '已置顶' : '置顶'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleFavorite(term.id)}
                  title={term.favorite ? '取消收藏' : '加入收藏'}
                  className="hover-surface inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] transition-colors cursor-pointer"
                  style={{
                    color: term.favorite ? 'var(--star-color)' : 'var(--text-secondary)',
                  }}
                >
                  <Star size={13} fill={term.favorite ? 'currentColor' : 'none'} />
                  <span>{term.favorite ? '已收藏' : '收藏'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleCollapsed(term.id)}
                  title={isCollapsed ? '取消折叠（恢复到主列表）' : '折叠到底部小箭头收纳'}
                  className="hover-surface inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] transition-colors cursor-pointer"
                  style={{
                    backgroundColor: isCollapsed ? 'var(--tag-bg)' : undefined,
                    color: 'var(--text-secondary)',
                  }}
                >
                  {isCollapsed ? <Eye size={13} /> : <EyeOff size={13} />}
                  <span>{isCollapsed ? '取消折叠' : '折叠'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => onToggleArchived(term.id)}
              title={isArchived ? '从归档箱恢复显示' : '移入侧边栏归档箱隐藏'}
              className="hover-surface inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] transition-colors cursor-pointer"
              style={{
                backgroundColor: isArchived ? 'var(--accent-soft)' : undefined,
                color: isArchived ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              {isArchived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
              <span>{isArchived ? '恢复' : '归档'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyPlain()}
              title="复制词条与解释"
              className="hover-surface inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              <span>{copied ? '已复制' : '复制'}</span>
            </button>

            <button
              type="button"
              onClick={onStartEdit}
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <Pencil size={12} />
              <span>编辑</span>
            </button>

            {confirmDelete ? (
              <div className="flex items-center gap-1 pl-1">
                <button
                  type="button"
                  onClick={() => onDeleteTerm(term.id)}
                  className="rounded-md px-2 py-1 text-[12px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--danger-soft)',
                    color: 'var(--danger)',
                  }}
                >
                  确认删
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-md p-1 cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={13} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                title="彻底删除词条"
                className="hover-surface rounded-md p-1.5 transition-colors cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Pure Reading Canvas */}
      <article
        ref={articleRef}
        className={`flex-1 overflow-y-auto ${isMobile ? 'px-4 py-5 pb-10' : 'px-8 py-8'}`}
      >
        <div className="mx-auto max-w-2xl space-y-5 sm:space-y-6">
          {isArchived && (
            <div
              className="flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-[13px]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <span>此词条当前已收纳在归档箱中，不会出现在日常列表和搜索中。</span>
              <button
                type="button"
                onClick={() => onToggleArchived(term.id)}
                className="tap-press shrink-0 rounded-lg px-3 py-1.5 text-[12.5px] font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent)',
                }}
              >
                恢复显示
              </button>
            </div>
          )}

          {/* Term Heading */}
          <header className="space-y-2">
            <h1
              className="read-title font-semibold tracking-tight break-words"
              style={{ color: 'var(--text-primary)' }}
            >
              {term.zhTranslation || term.term}
            </h1>
            {term.zhTranslation && term.term && (
              <div
                className="font-mono text-[14.5px] tracking-wide break-words"
                style={{ color: 'var(--text-muted)' }}
              >
                {term.term}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {domain && isMobile && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12.5px]"
                  style={{
                    backgroundColor: 'var(--tag-bg)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span
                    className="inline-block h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: domain.color }}
                  />
                  {domain.name}
                </span>
              )}
              {isMobile && term.pinned && !isArchived && (
                <span
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px]"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <Pin size={11} fill="currentColor" />
                  已置顶
                </span>
              )}
              {isMobile && term.favorite && (
                <span
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px]"
                  style={{ backgroundColor: 'var(--tag-bg)', color: 'var(--star-color)' }}
                >
                  <Star size={11} fill="currentColor" />
                  已收藏
                </span>
              )}
              {term.tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onSelectTag(tag)}
                  className={`inline-flex items-center gap-1 rounded-lg transition-colors cursor-pointer ${
                    isMobile ? 'tap-press px-2.5 py-1 text-[12.5px]' : 'px-2 py-0.5 text-[12px]'
                  }`}
                  style={{
                    backgroundColor: 'var(--tag-bg)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Tag size={11} />
                  <span>{tag}</span>
                </button>
              ))}
            </div>
          </header>

          {/* Explanation Reading Card */}
          <section
            className={`rounded-2xl space-y-2.5 ${isMobile ? 'px-4 py-4.5' : 'px-6 py-5'}`}
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div
              className="text-[12px] font-medium tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              解释
            </div>
            <div
              className="read-body whitespace-pre-line break-words select-text"
              style={{ color: 'var(--text-primary)' }}
            >
              {term.plainExplanation || '（暂无解释，点击右上角「编辑」补充）'}
            </div>
          </section>

          {/* Optional Note */}
          {term.note && (
            <section className="space-y-1.5 px-1">
              <div
                className="text-[12px] font-medium tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                补充备注
              </div>
              <div
                className="read-note whitespace-pre-line break-words select-text"
                style={{ color: 'var(--text-secondary)' }}
              >
                {term.note}
              </div>
            </section>
          )}

          {/* Optional Collapsible Relation Mind-Map (Hidden by default; expands on user tap) */}
          <TermMindMap
            term={term}
            allTerms={allTerms}
            domainsById={domainsById}
            isMobile={isMobile}
            onUpdateRelations={onUpdateRelations}
            onJumpToTerm={onJumpToTerm}
          />

          {/* Subtle Metadata Footer */}
          <footer
            className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-4 text-[12px]"
            style={{
              color: 'var(--text-muted)',
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <span>查阅 {term.viewCount} 次</span>
            <span>更新于 {formatDateTime(term.updatedAt)}</span>
            <span>收录于 {formatDateTime(term.createdAt)}</span>
          </footer>
        </div>
      </article>
    </main>
  );
};
