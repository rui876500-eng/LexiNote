import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  GitFork,
  Link2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { getIncomingRelations } from '../../shared/termLogic';
import {
  DomainItem,
  RELATION_PRESET_LABELS,
  TermEntry,
  TermRelation,
} from '../../shared/types';

interface TermMindMapProps {
  term: TermEntry;
  allTerms: TermEntry[];
  domainsById: Record<string, DomainItem>;
  isMobile?: boolean;
  onUpdateRelations: (termId: string, nextRelations: TermRelation[]) => void;
  onJumpToTerm: (termId: string) => void;
}

interface GraphBranch {
  key: string;
  label: string;
  relation: string;
  direction: 'out' | 'in';
  jumpTermId?: string;
}

function createRelationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `rel-${crypto.randomUUID()}`;
  }
  return `rel-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Measure visual character width roughly (CJK ~ 2 units, ASCII ~ 1 unit) for clean SVG line wrapping */
function visualLen(str: string): number {
  let len = 0;
  for (const ch of str) {
    len += /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 2 : 1.05;
  }
  return len;
}

function wrapSvgLines(raw: string, maxUnits: number): string[] {
  const text = raw.trim();
  if (!text) return [''];
  if (visualLen(text) <= maxUnits) return [text];

  const lines: string[] = [];
  let cur = '';
  let curUnits = 0;
  for (const ch of text) {
    const u = /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 2 : 1.05;
    if (curUnits + u > maxUnits && cur.length > 0) {
      lines.push(cur);
      cur = ch;
      curUnits = u;
      if (lines.length === 2) break;
    } else {
      cur += ch;
      curUnits += u;
    }
  }
  if (lines.length < 2 && cur) {
    lines.push(cur);
  } else if (lines.length === 2 && cur) {
    lines[1] = `${lines[1].slice(0, Math.max(1, lines[1].length - 1))}…`;
  }
  return lines;
}

/** Evaluate cubic Bezier point at t in [0, 1] */
function cubicAt(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number
): number {
  const mt = 1 - t;
  return (
    mt * mt * mt * p0 +
    3 * mt * mt * t * p1 +
    3 * mt * t * t * p2 +
    t * t * t * p3
  );
}

export const TermMindMap: React.FC<TermMindMapProps> = ({
  term,
  allTerms,
  domainsById,
  isMobile = false,
  onUpdateRelations,
  onJumpToTerm,
}) => {
  // Always collapsed by default so the reading page stays clean and uncluttered
  const [expanded, setExpanded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState(false);

  const [relationLabel, setRelationLabel] = useState<string>('相关');
  const [targetInput, setTargetInput] = useState('');
  const [linkedTargetId, setLinkedTargetId] = useState<string | undefined>(undefined);

  useEffect(() => {
    setExpanded(false);
    setAdding(false);
    setManaging(false);
    setRelationLabel('相关');
    setTargetInput('');
    setLinkedTargetId(undefined);
  }, [term.id]);

  const outgoing = term.relations ?? [];
  const incoming = useMemo(
    () => getIncomingRelations(allTerms, term.id),
    [allTerms, term.id]
  );

  const termLookup = useMemo(() => {
    const map = new Map<string, TermEntry>();
    for (const t of allTerms) {
      if (!t.archived) map.set(t.id, t);
    }
    return map;
  }, [allTerms]);

  const branches: GraphBranch[] = useMemo(() => {
    const list: GraphBranch[] = [];
    for (const r of outgoing) {
      const targetObj = r.targetTermId ? termLookup.get(r.targetTermId) : undefined;
      list.push({
        key: r.id,
        label: targetObj ? targetObj.zhTranslation || targetObj.term : r.targetLabel,
        relation: r.relation || '相关',
        direction: 'out',
        jumpTermId: targetObj?.id,
      });
    }
    for (const inc of incoming) {
      // Avoid visual duplicate if an outgoing relation already links to the same term
      if (outgoing.some((o) => o.targetTermId === inc.sourceTermId)) continue;
      list.push({
        key: inc.id,
        label: inc.sourceLabel,
        relation: inc.relation,
        direction: 'in',
        jumpTermId: inc.sourceTermId,
      });
    }
    return list;
  }, [outgoing, incoming, termLookup]);

  const totalCount = branches.length;
  const hasLinkedNodes = branches.some((b) => Boolean(b.jumpTermId));
  const hasIncomingNodes = branches.some((b) => b.direction === 'in');

  const candidateTerms = useMemo(() => {
    const q = targetInput.trim().toLowerCase();
    return allTerms
      .filter((t) => {
        if (t.id === term.id || t.archived) return false;
        if (!q) return true;
        return (
          t.zhTranslation.toLowerCase().includes(q) ||
          t.term.toLowerCase().includes(q)
        );
      })
      .slice(0, 5);
  }, [allTerms, term.id, targetInput]);

  const handleAddRelation = () => {
    const cleanTarget = targetInput.trim();
    if (!cleanTarget) return;
    const cleanRel = relationLabel.trim() || '相关';

    // Auto-match exact existing term if user typed its exact title without clicking suggestion
    let resolvedTargetId = linkedTargetId;
    if (!resolvedTargetId) {
      const exact = allTerms.find(
        (t) =>
          t.id !== term.id &&
          !t.archived &&
          (t.zhTranslation.toLowerCase() === cleanTarget.toLowerCase() ||
            t.term.toLowerCase() === cleanTarget.toLowerCase())
      );
      if (exact) resolvedTargetId = exact.id;
    }

    const nextRelation: TermRelation = {
      id: createRelationId(),
      targetLabel: cleanTarget,
      relation: cleanRel,
      ...(resolvedTargetId ? { targetTermId: resolvedTargetId } : {}),
    };

    onUpdateRelations(term.id, [...outgoing, nextRelation]);
    setTargetInput('');
    setLinkedTargetId(undefined);
    setAdding(false);
  };

  const handleDeleteRelation = (relId: string) => {
    const next = outgoing.filter((r) => r.id !== relId);
    onUpdateRelations(term.id, next);
    if (next.length === 0) setManaging(false);
  };

  const rootTitle = (term.zhTranslation || term.term).trim();

  // ==================== SVG MIND-MAP RENDERER ====================
  const renderMindMapSvg = () => {
    if (branches.length === 0) return null;

    const bilateral = !isMobile && branches.length >= 4;
    const rowStep = 58;
    const padY = 24;

    if (!bilateral) {
      // Clean Left-to-Right Horizontal Mind-Map (mobile & 1-3 branches desktop)
      const svgW = isMobile ? 356 : 560;
      const rootW = isMobile ? 96 : 128;
      const rootX = 10;
      const nodeW = isMobile ? 132 : 186;
      const nodeX = svgW - nodeW - 10;
      const svgH = Math.max(118, branches.length * rowStep + padY * 2 - 14);
      const rootCy = svgH / 2;
      const rootLines = wrapSvgLines(rootTitle, isMobile ? 10 : 14);
      const rootH = rootLines.length > 1 ? 52 : 40;

      const x0 = rootX + rootW;
      const x1 = nodeX;
      const dx = x1 - x0;
      const cx1 = x0 + dx * 0.45;
      const cx2 = x0 + dx * 0.52;

      return (
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="block w-full h-auto select-none"
          role="img"
          aria-label={`${rootTitle} 关系思维图谱`}
        >
          {/* Curves & Relation Pills */}
          {branches.map((b, idx) => {
            const totalSpan = (branches.length - 1) * rowStep;
            const y1 = svgH / 2 - totalSpan / 2 + idx * rowStep;
            const dPath = `M ${x0} ${rootCy} C ${cx1} ${rootCy}, ${cx2} ${y1}, ${x1} ${y1}`;
            const pillX = cubicAt(x0, cx1, cx2, x1, 0.56);
            const pillY = cubicAt(rootCy, rootCy, y1, y1, 0.56);
            const relText = b.relation.length > 5 ? `${b.relation.slice(0, 5)}…` : b.relation;
            const pillW = Math.max(36, Math.min(72, Math.round(visualLen(relText) * 6.4 + 14)));

            return (
              <g key={`edge-${b.key}`}>
                <path
                  d={dPath}
                  fill="none"
                  stroke="var(--border-strong)"
                  strokeWidth={b.direction === 'in' ? 1.35 : 1.6}
                  strokeDasharray={b.direction === 'in' ? '4 3' : undefined}
                />
                <rect
                  x={pillX - pillW / 2}
                  y={pillY - 10}
                  width={pillW}
                  height={20}
                  rx={10}
                  fill="var(--bg-canvas)"
                  stroke="var(--border-subtle)"
                  strokeWidth={1}
                />
                <text
                  x={pillX}
                  y={pillY + 4}
                  textAnchor="middle"
                  fill="var(--text-muted)"
                  fontSize="11"
                >
                  {relText}
                </text>
              </g>
            );
          })}

          {/* Center Root Hub */}
          <g>
            <rect
              x={rootX}
              y={rootCy - rootH / 2}
              width={rootW}
              height={rootH}
              rx={12}
              fill="var(--accent)"
            />
            {rootLines.map((line, i) => (
              <text
                key={i}
                x={rootX + rootW / 2}
                y={
                  rootLines.length === 1
                    ? rootCy + 4.5
                    : rootCy + (i === 0 ? -4 : 12)
                }
                textAnchor="middle"
                fill="var(--accent-foreground)"
                fontSize={isMobile ? '12.5' : '13'}
                fontWeight="600"
              >
                {line}
              </text>
            ))}
          </g>

          {/* Target Branch Nodes */}
          {branches.map((b, idx) => {
            const totalSpan = (branches.length - 1) * rowStep;
            const y1 = svgH / 2 - totalSpan / 2 + idx * rowStep;
            const lines = wrapSvgLines(b.label, isMobile ? 14 : 20);
            const boxH = lines.length > 1 ? 46 : 36;
            const clickable = Boolean(b.jumpTermId);

            return (
              <g
                key={`node-${b.key}`}
                onClick={() => b.jumpTermId && onJumpToTerm(b.jumpTermId)}
                style={{ cursor: clickable ? 'pointer' : 'default' }}
              >
                <rect
                  x={nodeX}
                  y={y1 - boxH / 2}
                  width={nodeW}
                  height={boxH}
                  rx={10}
                  fill="var(--bg-canvas)"
                  stroke={clickable ? 'var(--accent)' : 'var(--border-strong)'}
                  strokeWidth={clickable ? 1.3 : 1}
                  strokeDasharray={b.direction === 'in' ? '4 2' : undefined}
                />
                {lines.map((line, i) => (
                  <text
                    key={i}
                    x={nodeX + (clickable ? nodeW / 2 - 5 : nodeW / 2)}
                    y={
                      lines.length === 1
                        ? y1 + 4
                        : y1 + (i === 0 ? -3.5 : 11.5)
                    }
                    textAnchor="middle"
                    fill="var(--text-primary)"
                    fontSize="12"
                    fontWeight={clickable ? '500' : '400'}
                  >
                    {line}
                  </text>
                ))}
                {clickable && (
                  <text
                    x={nodeX + nodeW - 11}
                    y={y1 + 4}
                    textAnchor="middle"
                    fill="var(--accent)"
                    fontSize="11"
                  >
                    ↗
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      );
    }

    // Balanced Bilateral Mind-Map (Desktop with 4+ branches)
    const svgW = 600;
    const mid = Math.ceil(branches.length / 2);
    const rightBranches = branches.slice(0, mid);
    const leftBranches = branches.slice(mid);
    const maxSide = Math.max(rightBranches.length, leftBranches.length);
    const svgH = Math.max(150, maxSide * rowStep + padY * 2 - 14);
    const rootW = 116;
    const rootX = (svgW - rootW) / 2;
    const rootCy = svgH / 2;
    const rootLines = wrapSvgLines(rootTitle, 12);
    const rootH = rootLines.length > 1 ? 52 : 42;
    const nodeW = 148;

    const renderSide = (sideBranches: GraphBranch[], side: 'left' | 'right') => {
      const totalSpan = (sideBranches.length - 1) * rowStep;
      const x0 = side === 'right' ? rootX + rootW : rootX;
      const nodeX = side === 'right' ? svgW - nodeW - 8 : 8;
      const x1 = side === 'right' ? nodeX : nodeX + nodeW;
      const dx = x1 - x0;
      const cx1 = x0 + dx * 0.45;
      const cx2 = x0 + dx * 0.52;

      return sideBranches.map((b, idx) => {
        const y1 = svgH / 2 - totalSpan / 2 + idx * rowStep;
        const dPath = `M ${x0} ${rootCy} C ${cx1} ${rootCy}, ${cx2} ${y1}, ${x1} ${y1}`;
        const pillX = cubicAt(x0, cx1, cx2, x1, 0.56);
        const pillY = cubicAt(rootCy, rootCy, y1, y1, 0.56);
        const relText = b.relation.length > 5 ? `${b.relation.slice(0, 5)}…` : b.relation;
        const pillW = Math.max(34, Math.min(68, Math.round(visualLen(relText) * 6.2 + 12)));
        const lines = wrapSvgLines(b.label, 16);
        const boxH = lines.length > 1 ? 46 : 36;
        const clickable = Boolean(b.jumpTermId);

        return (
          <g key={`bi-${b.key}`}>
            <path
              d={dPath}
              fill="none"
              stroke="var(--border-strong)"
              strokeWidth={b.direction === 'in' ? 1.35 : 1.6}
              strokeDasharray={b.direction === 'in' ? '4 3' : undefined}
            />
            <rect
              x={pillX - pillW / 2}
              y={pillY - 10}
              width={pillW}
              height={20}
              rx={10}
              fill="var(--bg-canvas)"
              stroke="var(--border-subtle)"
              strokeWidth={1}
            />
            <text
              x={pillX}
              y={pillY + 4}
              textAnchor="middle"
              fill="var(--text-muted)"
              fontSize="11"
            >
              {relText}
            </text>
            <g
              onClick={() => b.jumpTermId && onJumpToTerm(b.jumpTermId)}
              style={{ cursor: clickable ? 'pointer' : 'default' }}
            >
              <rect
                x={nodeX}
                y={y1 - boxH / 2}
                width={nodeW}
                height={boxH}
                rx={10}
                fill="var(--bg-canvas)"
                stroke={clickable ? 'var(--accent)' : 'var(--border-strong)'}
                strokeWidth={clickable ? 1.3 : 1}
                strokeDasharray={b.direction === 'in' ? '4 2' : undefined}
              />
              {lines.map((line, i) => (
                <text
                  key={i}
                  x={nodeX + (clickable ? nodeW / 2 - 5 : nodeW / 2)}
                  y={lines.length === 1 ? y1 + 4 : y1 + (i === 0 ? -3.5 : 11.5)}
                  textAnchor="middle"
                  fill="var(--text-primary)"
                  fontSize="12"
                  fontWeight={clickable ? '500' : '400'}
                >
                  {line}
                </text>
              ))}
              {clickable && (
                <text
                  x={nodeX + nodeW - 10}
                  y={y1 + 4}
                  textAnchor="middle"
                  fill="var(--accent)"
                  fontSize="11"
                >
                  ↗
                </text>
              )}
            </g>
          </g>
        );
      });
    };

    return (
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="block w-full h-auto select-none"
        role="img"
        aria-label={`${rootTitle} 关系思维图谱`}
      >
        {renderSide(rightBranches, 'right')}
        {renderSide(leftBranches, 'left')}
        <g>
          <rect
            x={rootX}
            y={rootCy - rootH / 2}
            width={rootW}
            height={rootH}
            rx={12}
            fill="var(--accent)"
          />
          {rootLines.map((line, i) => (
            <text
              key={i}
              x={rootX + rootW / 2}
              y={rootLines.length === 1 ? rootCy + 4.5 : rootCy + (i === 0 ? -4 : 12)}
              textAnchor="middle"
              fill="var(--accent-foreground)"
              fontSize="13"
              fontWeight="600"
            >
              {line}
            </text>
          ))}
        </g>
      </svg>
    );
  };

  // ==================== DEFAULT COLLAPSED QUIET BAR ====================
  if (!expanded) {
    return (
      <section className="pt-0.5">
        <button
          type="button"
          onClick={() => {
            setExpanded(true);
            if (totalCount === 0) setAdding(true);
          }}
          aria-expanded={false}
          className={`tap-press hover-surface flex w-full items-center justify-between gap-2 rounded-xl px-3.5 transition-colors cursor-pointer select-none ${
            isMobile ? 'py-2.5 text-[13px]' : 'py-2 text-[12.5px]'
          }`}
          style={{
            color: 'var(--text-muted)',
            border: '1px dashed var(--border-subtle)',
          }}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <ChevronRight size={14} className="shrink-0" />
            <GitFork size={13} className="shrink-0 opacity-80" />
            <span className="truncate font-medium">关系思维图谱</span>
            {totalCount > 0 && (
              <span
                className="rounded-full px-1.5 py-0.5 text-[11px] tabular-nums"
                style={{
                  backgroundColor: 'var(--tag-bg)',
                  color: 'var(--text-secondary)',
                }}
              >
                {totalCount}
              </span>
            )}
          </span>
          <span className="text-[11.5px] shrink-0 opacity-80">
            {totalCount > 0 ? '点击展开' : '展开添加'}
          </span>
        </button>
      </section>
    );
  }

  // ==================== ACTIVELY EXPANDED MIND-MAP CARD ====================
  return (
    <section
      className={`rounded-2xl space-y-3 ${isMobile ? 'px-3.5 py-3.5' : 'px-5 py-4'}`}
      style={{
        backgroundColor: 'var(--bg-surface)',
        border: '1px solid var(--border-subtle)',
      }}
    >
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded(false)}
          aria-expanded={true}
          className="tap-press flex items-center gap-1.5 text-[12.5px] font-medium cursor-pointer select-none"
          style={{ color: 'var(--text-secondary)' }}
        >
          <ChevronDown size={15} />
          <GitFork size={13} />
          <span>关系思维图谱</span>
          {totalCount > 0 && (
            <span className="text-[11.5px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
              · {totalCount}
            </span>
          )}
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {outgoing.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setManaging((prev) => !prev);
                setAdding(false);
              }}
              className="tap-press rounded-lg px-2.5 py-1 text-[12px] cursor-pointer"
              style={{
                backgroundColor: managing ? 'var(--accent-soft)' : 'transparent',
                color: managing ? 'var(--accent)' : 'var(--text-muted)',
              }}
            >
              {managing ? '完成' : '管理'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setAdding((prev) => !prev);
              setManaging(false);
            }}
            className="tap-press inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[12px] font-medium cursor-pointer"
            style={{
              backgroundColor: adding ? 'var(--tag-bg)' : 'var(--accent-soft)',
              color: adding ? 'var(--text-secondary)' : 'var(--accent)',
            }}
          >
            {adding ? <X size={12} /> : <Plus size={12} />}
            <span>{adding ? '收起' : '添加关系'}</span>
          </button>
        </div>
      </div>

      {/* SVG Mind-Map Graph */}
      {branches.length > 0 ? (
        <div className="space-y-1.5">
          <div
            className="rounded-xl px-1 py-2 overflow-x-auto"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {renderMindMapSvg()}
          </div>
          {(hasLinkedNodes || hasIncomingNodes) && (
            <div className="px-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {hasLinkedNodes && '点击带 ↗ 的词条节点可直接跳转查阅'}
              {hasLinkedNodes && hasIncomingNodes && ' · '}
              {hasIncomingNodes && '虚线表示其他词条反向关联到当前词'}
            </div>
          )}
        </div>
      ) : (
        <div
          className="rounded-xl px-3.5 py-4 text-center text-[12.5px]"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            color: 'var(--text-muted)',
          }}
        >
          还没有添加概念关系，在下方添加关联词条或生活类比即可生成关系思维图谱。
        </div>
      )}

      {/* Manage Outgoing Relations (1-tap delete) */}
      {managing && outgoing.length > 0 && (
        <div className="space-y-1.5 pt-1">
          {outgoing.map((rel) => {
            const linked = rel.targetTermId ? termLookup.get(rel.targetTermId) : undefined;
            return (
              <div
                key={rel.id}
                className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[12.5px]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="rounded-md px-2 py-0.5 text-[11px] shrink-0"
                    style={{ backgroundColor: 'var(--tag-bg)', color: 'var(--text-secondary)' }}
                  >
                    {rel.relation}
                  </span>
                  <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                    {linked ? linked.zhTranslation || linked.term : rel.targetLabel}
                  </span>
                  {linked && (
                    <Link2 size={12} className="shrink-0" style={{ color: 'var(--accent)' }} />
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteRelation(rel.id)}
                  aria-label={`删除关系 ${rel.targetLabel}`}
                  className="tap-press flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer shrink-0"
                  style={{ color: 'var(--danger)' }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Inline Add Relation Composer */}
      {adding && (
        <div
          className="rounded-xl p-3 space-y-2.5"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          {/* Relation Type Quick Chips + Custom Input */}
          <div className="space-y-1.5">
            <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              1. 关系类型（点选或自填）
            </div>
            <div className="flex flex-wrap gap-1.5">
              {RELATION_PRESET_LABELS.map((preset) => {
                const active = relationLabel === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRelationLabel(preset)}
                    className="tap-press rounded-lg px-2.5 py-1 text-[12px] cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface)',
                      color: active ? 'var(--accent-foreground)' : 'var(--text-secondary)',
                      border: `1px solid ${active ? 'var(--accent)' : 'var(--border-subtle)'}`,
                    }}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Relation custom text + Target concept input */}
          <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-2">
            <input
              type="text"
              value={relationLabel}
              onChange={(e) => setRelationLabel(e.target.value)}
              placeholder="关系词"
              className="rounded-lg px-3 py-2 text-[13px] outline-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-subtle)',
              }}
            />
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={targetInput}
                onChange={(e) => {
                  setTargetInput(e.target.value);
                  setLinkedTargetId(undefined);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddRelation();
                  }
                }}
                placeholder="输入关联概念，或点下方已有词条..."
                className="min-w-0 flex-1 rounded-lg px-3 py-2 text-[13px] outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                }}
              />
              <button
                type="button"
                onClick={handleAddRelation}
                disabled={!targetInput.trim()}
                className="tap-press shrink-0 rounded-lg px-3.5 py-2 text-[13px] font-medium cursor-pointer disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-foreground)',
                }}
              >
                添加
              </button>
            </div>
          </div>

          {/* Quick-link existing terms in glossary */}
          {candidateTerms.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                点击直接关联词库内已有词条（图谱中可点选跳转）：
              </div>
              <div className="flex flex-wrap gap-1.5">
                {candidateTerms.map((cand) => {
                  const label = cand.zhTranslation || cand.term;
                  const dom = domainsById[cand.domainId];
                  const selected = linkedTargetId === cand.id;
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => {
                        setTargetInput(label);
                        setLinkedTargetId(cand.id);
                      }}
                      className="tap-press inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[12px] cursor-pointer"
                      style={{
                        backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-surface)',
                        color: selected ? 'var(--accent)' : 'var(--text-secondary)',
                        border: `1px solid ${selected ? 'var(--accent)' : 'var(--border-subtle)'}`,
                      }}
                    >
                      <Link2 size={11} />
                      <span>{label}</span>
                      {dom && (
                        <span className="text-[10.5px] opacity-65">· {dom.name}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
