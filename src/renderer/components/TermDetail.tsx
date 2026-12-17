import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Pin,
  Plus,
  Sparkles,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  AISettingsPublic,
  DomainItem,
  TermEntry,
  UNCATEGORIZED_DOMAIN_ID,
} from '../../shared/types';
import { lexinoteApi } from '../api';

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
  allTags: string[];
  aiSettings: AISettingsPublic | null;
  onBackMobile?: () => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveDraft: (draft: TermDraft) => void;
  onDeleteTerm: (id: string) => void;
  onTogglePin: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onToggleCollapsed: (id: string) => void;
  onToggleArchived: (id: string) => void;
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

export const TermDetail: React.FC<TermDetailProps> = ({
  term,
  isMobile = false,
  isCreating,
  isEditing,
  defaultDomainId,
  domains,
  allTags,
  aiSettings,
  onBackMobile,
  onStartEdit,
  onCancelEdit,
  onSaveDraft,
  onDeleteTerm,
  onTogglePin,
  onToggleFavorite,
  onToggleCollapsed,
  onToggleArchived,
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
  const [tagInput, setTagInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
    setAiNotice(null);
    setTagInput('');
    if (isCreating) {
      setDraft({
        term: '',
        zhTranslation: '',
        plainExplanation: '',
        domainId: defaultDomainId || domains[0]?.id || UNCATEGORIZED_DOMAIN_ID,
        tags: [],
        note: '',
        pinned: false,
        favorite: false,
      });
    } else if (isEditing && term) {
      setDraft({
        id: term.id,
        term: term.term,
        zhTranslation: term.zhTranslation,
        plainExplanation: term.plainExplanation,
        domainId: term.domainId,
        tags: [...term.tags],
        note: term.note,
        pinned: term.pinned,
        favorite: term.favorite,
      });
    }
  }, [isCreating, isEditing, term, defaultDomainId, domains]);

  useEffect(() => {
    if (!editingActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSubmit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onCancelEdit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleAddTag = (raw: string) => {
    const clean = raw.trim().replace(/^#/, '');
    if (!clean) return;
    if (!draft.tags.includes(clean)) {
      setDraft((prev) => ({ ...prev, tags: [...prev.tags, clean] }));
    }
    setTagInput('');
  };

  const handleRemoveTag = (tag: string) => {
    setDraft((prev) => ({ ...prev, tags: prev.tags.filter((t) => t !== tag) }));
  };

  const handleSubmit = () => {
    if (!draft.term.trim() && !draft.zhTranslation.trim()) {
      onNotify('请至少填写「专业原词」或「中文译名」其中一项。');
      return;
    }
    const pendingTags = tagInput.trim()
      ? Array.from(new Set([...draft.tags, tagInput.trim().replace(/^#/, '')]))
      : draft.tags;

    onSaveDraft({
      ...draft,
      term: draft.term.trim(),
      zhTranslation: draft.zhTranslation.trim(),
      plainExplanation: draft.plainExplanation.trim(),
      note: draft.note.trim(),
      tags: pendingTags,
    });
  };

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
    setAiNotice('已生成参考草稿，请改写成你自己的语言后再保存。');
  };

  const handleCopyPlain = async () => {
    if (!term) return;
    const title = term.zhTranslation ? `${term.zhTranslation}（${term.term}）` : term.term;
    const text = [title, term.plainExplanation, term.note ? `备注：${term.note}` : '']
      .filter(Boolean)
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      onNotify('复制失败，请手动选中文本复制。');
    }
  };

  // Editing or Creating Mode (100% focused on writing in user's own words)
  if (editingActive) {
    const suggestedTags = allTags.filter((t) => !draft.tags.includes(t)).slice(0, 8);

    return (
      <main
        className="flex h-full flex-1 flex-col overflow-hidden"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        <div
          className="flex h-12 shrink-0 items-center justify-between px-4 sm:px-6"
          style={{ borderBottom: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            {isMobile && onBackMobile && (
              <button
                type="button"
                onClick={onCancelEdit}
                className="rounded-md p-1 cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                <ArrowLeft size={17} />
              </button>
            )}
            <span className="text-[14px] font-medium" style={{ color: 'var(--text-primary)' }}>
              {isCreating ? '收录新词条' : '编辑词条'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {!isMobile && (
              <button
                type="button"
                onClick={onCancelEdit}
                className="rounded-md px-3 py-1.5 text-[12.5px] transition-colors cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                取消 (Esc)
              </button>
            )}
            <button
              type="button"
              onClick={handleSubmit}
              className="inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-[12.5px] font-medium transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-foreground)',
              }}
            >
              <Check size={14} />
              <span>{isMobile ? '保存' : '保存 (Ctrl+S)'}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 sm:py-6">
          <div className="mx-auto max-w-2xl space-y-5">
            {/* Term (AI button is completely hidden unless explicitly enabled in Settings) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  专业原词 / 缩写
                </label>
                {aiEnabled && (
                  <button
                    type="button"
                    onClick={handleAIGenerate}
                    disabled={aiLoading}
                    className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11.5px] transition-opacity cursor-pointer opacity-75 hover:opacity-100 disabled:opacity-40"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {aiLoading ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                    <span>{aiLoading ? '生成草稿...' : 'AI 草稿辅助'}</span>
                  </button>
                )}
              </div>
              <input
                type="text"
                value={draft.term}
                onChange={(e) => setDraft((prev) => ({ ...prev, term: e.target.value }))}
                placeholder="例如：Idempotency、Sunk Cost、熵增..."
                autoFocus
                className="w-full rounded-lg px-3.5 py-2 text-[14px] outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                }}
              />

              {aiEnabled && aiNotice && (
                <div
                  className="rounded-lg px-3 py-2 text-[12px]"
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

            {/* Chinese Translation + Domain */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  中文译名
                </label>
                <input
                  type="text"
                  value={draft.zhTranslation}
                  onChange={(e) => setDraft((prev) => ({ ...prev, zhTranslation: e.target.value }))}
                  placeholder="例如：幂等性"
                  className="w-full rounded-lg px-3.5 py-2 text-[14px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  所属领域
                </label>
                <select
                  value={draft.domainId}
                  onChange={(e) => setDraft((prev) => ({ ...prev, domainId: e.target.value }))}
                  className="w-full rounded-lg px-3 py-2 text-[14px] outline-none cursor-pointer"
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

            {/* Plain-language Explanation */}
            <div className="space-y-1.5">
              <label className="text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                大白话解释（用自己的话讲透它）
              </label>
              <textarea
                rows={6}
                value={draft.plainExplanation}
                onChange={(e) => setDraft((prev) => ({ ...prev, plainExplanation: e.target.value }))}
                placeholder="用最直白、贴近生活的话记下你的理解，可以换行举个小例子..."
                className="w-full resize-y rounded-lg px-3.5 py-2.5 text-[14px] leading-relaxed outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                }}
              />
            </div>

            {/* Tags */}
            <div className="space-y-2">
              <label className="text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                自由标签（回车添加）
              </label>
              <div
                className="flex flex-wrap items-center gap-1.5 rounded-lg px-3 py-2"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {draft.tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px]"
                    style={{
                      backgroundColor: 'var(--tag-bg)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    #{tag}
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(tag)}
                      className="cursor-pointer opacity-60 hover:opacity-100"
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
                      e.preventDefault();
                      handleAddTag(tagInput);
                    } else if (e.key === 'Backspace' && !tagInput && draft.tags.length > 0) {
                      handleRemoveTag(draft.tags[draft.tags.length - 1]);
                    }
                  }}
                  placeholder={draft.tags.length === 0 ? '输入标签后按回车，如：高频、决策' : '继续添加...'}
                  className="min-w-28 flex-1 bg-transparent text-[13px] outline-none"
                  style={{ color: 'var(--text-primary)' }}
                />
              </div>

              {suggestedTags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                  <span style={{ color: 'var(--text-muted)' }}>已有标签：</span>
                  {suggestedTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleAddTag(tag)}
                      className="rounded px-2 py-0.5 transition-colors cursor-pointer"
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
              <label className="text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                补充备注（选填）
              </label>
              <textarea
                rows={3}
                value={draft.note}
                onChange={(e) => setDraft((prev) => ({ ...prev, note: e.target.value }))}
                placeholder="可记录出处、常见场景或易混提醒，留空不显示..."
                className="w-full resize-y rounded-lg px-3.5 py-2 text-[13.5px] leading-relaxed outline-none"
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
                className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] transition-colors cursor-pointer"
                style={{
                  backgroundColor: draft.pinned ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  color: draft.pinned ? 'var(--pin-color)' : 'var(--text-secondary)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <Pin size={13} fill={draft.pinned ? 'currentColor' : 'none'} />
                <span>{draft.pinned ? '已置顶' : '置顶词条'}</span>
              </button>

              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, favorite: !prev.favorite }))}
                className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] transition-colors cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: draft.favorite ? 'var(--star-color)' : 'var(--text-secondary)',
                  border: `1px solid ${draft.favorite ? 'var(--star-color)' : 'var(--border-subtle)'}`,
                }}
              >
                <Star size={13} fill={draft.favorite ? 'currentColor' : 'none'} />
                <span>{draft.favorite ? '已收藏' : '加入收藏'}</span>
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  // Empty State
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
            className="inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-[13px] font-medium cursor-pointer"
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

  return (
    <main
      className="flex h-full flex-1 flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      {/* Subtle Top Action Bar */}
      <div
        className="flex h-12 shrink-0 items-center justify-between gap-2 px-4 sm:px-6"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2 text-[12px] min-w-0" style={{ color: 'var(--text-muted)' }}>
          {isMobile && onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              className="inline-flex items-center gap-1 rounded-md py-1 pr-1.5 text-[13px] cursor-pointer shrink-0"
              style={{ color: 'var(--text-primary)' }}
            >
              <ArrowLeft size={16} />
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

        <div className="flex items-center gap-1 shrink-0">
          {!isArchived && (
            <>
              <button
                type="button"
                onClick={() => onTogglePin(term.id)}
                title={term.pinned ? '取消置顶' : '置顶词条'}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] transition-colors cursor-pointer"
                style={{
                  backgroundColor: term.pinned ? 'var(--accent-soft)' : 'transparent',
                  color: term.pinned ? 'var(--pin-color)' : 'var(--text-secondary)',
                }}
              >
                <Pin size={13} fill={term.pinned ? 'currentColor' : 'none'} />
                {!isMobile && <span>{term.pinned ? '已置顶' : '置顶'}</span>}
              </button>

              <button
                type="button"
                onClick={() => onToggleFavorite(term.id)}
                title={term.favorite ? '取消收藏' : '加入收藏'}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] transition-colors cursor-pointer"
                style={{
                  color: term.favorite ? 'var(--star-color)' : 'var(--text-secondary)',
                }}
              >
                <Star size={13} fill={term.favorite ? 'currentColor' : 'none'} />
                {!isMobile && <span>{term.favorite ? '已收藏' : '收藏'}</span>}
              </button>

              <button
                type="button"
                onClick={() => onToggleCollapsed(term.id)}
                title={isCollapsed ? '取消折叠（恢复到主列表）' : '折叠到底部小箭头收纳'}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] transition-colors cursor-pointer"
                style={{
                  backgroundColor: isCollapsed ? 'var(--tag-bg)' : 'transparent',
                  color: 'var(--text-secondary)',
                }}
              >
                {isCollapsed ? <Eye size={13} /> : <EyeOff size={13} />}
                {!isMobile && <span>{isCollapsed ? '取消折叠' : '折叠'}</span>}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onToggleArchived(term.id)}
            title={isArchived ? '从归档箱恢复显示' : '移入侧边栏归档箱隐藏'}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] transition-colors cursor-pointer"
            style={{
              backgroundColor: isArchived ? 'var(--accent-soft)' : 'transparent',
              color: isArchived ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            {isArchived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
            {!isMobile && <span>{isArchived ? '恢复' : '归档'}</span>}
          </button>

          {!isMobile && (
            <button
              type="button"
              onClick={handleCopyPlain}
              title="复制词条与大白话"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              <span>{copied ? '已复制' : '复制'}</span>
            </button>
          )}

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
              className="rounded-md p-1.5 transition-colors cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Pure Reading Canvas */}
      <article className="flex-1 overflow-y-auto px-5 sm:px-8 py-6 sm:py-8">
        <div className="mx-auto max-w-2xl space-y-6">
          {isArchived && (
            <div
              className="flex items-center justify-between gap-3 rounded-lg px-4 py-2.5 text-[12.5px]"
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
                className="shrink-0 rounded-md px-2.5 py-1 text-[12px] font-medium cursor-pointer"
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
            <h1 className="read-title font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {term.zhTranslation || term.term}
            </h1>
            {term.zhTranslation && term.term && (
              <div
                className="font-mono text-[14px] tracking-wide"
                style={{ color: 'var(--text-muted)' }}
              >
                {term.term}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {domain && isMobile && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[12px]"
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
              {term.tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onSelectTag(tag)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px] transition-colors cursor-pointer"
                  style={{
                    backgroundColor: 'var(--tag-bg)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Tag size={10} />
                  <span>{tag}</span>
                </button>
              ))}
            </div>
          </header>

          {/* Plain-Language Reading Card */}
          <section
            className="rounded-xl px-5 sm:px-6 py-5 space-y-2.5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div
              className="text-[11.5px] font-medium tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              大白话解释
            </div>
            <div
              className="read-body whitespace-pre-line"
              style={{ color: 'var(--text-primary)' }}
            >
              {term.plainExplanation || '（暂无大白话解释，点击右上角「编辑」补充）'}
            </div>
          </section>

          {/* Optional Note */}
          {term.note && (
            <section className="space-y-1.5 px-1">
              <div
                className="text-[11.5px] font-medium tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                补充备注
              </div>
              <div
                className="read-note whitespace-pre-line"
                style={{ color: 'var(--text-secondary)' }}
              >
                {term.note}
              </div>
            </section>
          )}

          {/* Subtle Metadata Footer */}
          <footer
            className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-4 text-[11.5px]"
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
