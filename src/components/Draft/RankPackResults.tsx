import React, { useId, useMemo, useState } from 'react';
import { Card, GradeTier } from '../../types/mtg';
import { LIMITED_GRADE_SCALE } from '../../services/seventeenLands';
import {
  CardBenchmarkInfo,
  PackOrderCardDiff,
  PackOrderGradeResult,
} from '../../services/draftSimulator';
import { CardImage } from '../UI/CardImage';
import { ManaCostRenderer } from '../UI/ManaSymbol';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Columns2,
  Equal,
  Info,
  Table as TableIcon,
} from 'lucide-react';

interface RankPackResultsProps {
  result: PackOrderGradeResult;
  packLength: number;
  onNextPack: () => void;
  onInspectCard: (card: Card, benchmark: CardBenchmarkInfo) => void;
}

const TIER_BADGE_MAP: Record<string, string> = Object.fromEntries(
  LIMITED_GRADE_SCALE.map((entry) => [entry.tier, entry.colorTheme.badge])
);

export function getTierBadgeClass(tier: GradeTier): string {
  return (
    TIER_BADGE_MAP[tier] ||
    'bg-slate-600 text-white dark:bg-slate-700 dark:text-slate-200 border-slate-600'
  );
}

function getOverallGradeTileClass(grade: GradeTier): string {
  if (grade.startsWith('A')) return 'bg-emerald-600 text-white border-emerald-400/60';
  if (grade.startsWith('B')) return 'bg-cyan-600 text-white border-cyan-400/60';
  if (grade.startsWith('C')) return 'bg-amber-500 text-slate-950 border-amber-300/60';
  return 'bg-rose-600 text-white border-rose-400/60';
}

function getRarityDotClass(rarity: string): string {
  switch (rarity) {
    case 'mythic':
      return 'bg-orange-500';
    case 'rare':
      return 'bg-amber-400';
    case 'uncommon':
      return 'bg-sky-400';
    default:
      return 'bg-slate-400 dark:bg-slate-500';
  }
}

function formatMetricShort(bench: CardBenchmarkInfo): string {
  if (!bench.hasRealRating) return 'Est.';
  if (bench.scale === 'win_rate' && bench.winRate !== undefined) {
    return `${(bench.winRate * 100).toFixed(1)}%`;
  }
  return `${bench.rawScore.toFixed(1)}/5`;
}

function formatIwdShort(iwd?: number): string {
  if (iwd === undefined || !Number.isFinite(iwd)) return '—';
  const pct = iwd * 100;
  return pct >= 0 ? `+${pct.toFixed(1)}pp` : `${pct.toFixed(1)}pp`;
}

function getStrengthBarWidth(bench: CardBenchmarkInfo): number {
  return Math.max(8, Math.min(100, Math.round(bench.normalizedScore)));
}

function getStrengthBarColor(tier: GradeTier): string {
  if (tier.startsWith('A')) return 'bg-amber-400';
  if (tier.startsWith('B')) return 'bg-cyan-400';
  if (tier.startsWith('C')) return 'bg-slate-400 dark:bg-slate-500';
  if (tier === 'D') return 'bg-orange-400';
  return 'bg-rose-500';
}

function formatGapText(a: CardBenchmarkInfo, b: CardBenchmarkInfo): string | null {
  if (!a.hasRealRating || !b.hasRealRating || a.scale !== b.scale) return null;
  if (a.scale === 'win_rate' && a.winRate !== undefined && b.winRate !== undefined) {
    const diff = (a.winRate - b.winRate) * 100;
    if (Math.abs(diff) < 0.05) return '0.0pp';
    return `${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)}pp`;
  }
  if (a.scale === 'grade_5') {
    const diff = a.rawScore - b.rawScore;
    if (Math.abs(diff) < 0.05) return '0.0';
    return `${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)}`;
  }
  return null;
}

type OutcomeTone = 'exact' | 'tie' | 'close' | 'warn' | 'miss' | 'neutral';

const TONE_STRIPE: Record<OutcomeTone, string> = {
  exact: 'border-l-emerald-500',
  tie: 'border-l-cyan-500',
  close: 'border-l-teal-500',
  warn: 'border-l-amber-500',
  miss: 'border-l-rose-500',
  neutral: 'border-l-slate-300 dark:border-l-slate-700',
};

const TONE_PILL: Record<OutcomeTone, string> = {
  exact: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40',
  tie: 'bg-cyan-100 text-cyan-800 border-cyan-300 dark:bg-cyan-500/20 dark:text-cyan-300 dark:border-cyan-500/40',
  close: 'bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-500/20 dark:text-teal-300 dark:border-teal-500/40',
  warn: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40',
  miss: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40',
  neutral: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
};

interface AnnotatedRow extends PackOrderCardDiff {
  displayRank: number;
  isTiedRank: boolean;
}

function getUserSideOutcome(
  row: AnnotatedRow,
  benchAtSameSlot: AnnotatedRow | undefined,
  isPartialTopK: boolean,
  targetRankCount: number
): { tone: OutcomeTone; label: string; sub?: string } {
  const rankTag = `${row.isTiedRank ? 'T-' : ''}#${row.displayRank}`;
  const gap = benchAtSameSlot ? formatGapText(row.benchmark, benchAtSameSlot.benchmark) : null;

  if (row.isExact) return { tone: 'exact', label: 'Exact match' };
  if (row.isNearTie) {
    return {
      tone: 'tie',
      label: `Near tie · Bench ${rankTag}`,
      sub: gap && gap !== '0.0pp' ? gap : undefined,
    };
  }
  const absDiff = Math.abs(row.rankDiff ?? 0);
  if (isPartialTopK && !row.isInTrueTopK) {
    const isTiedWithCutoff = row.displayRank <= targetRankCount;
    return {
      tone: isTiedWithCutoff ? 'warn' : 'miss',
      label: isTiedWithCutoff ? `Tied cutoff (${rankTag})` : `Bench ${rankTag} · Outside Top ${targetRankCount}`,
      sub: gap && gap !== '0.0pp' ? gap : undefined,
    };
  }
  if (absDiff === 1) {
    return {
      tone: 'close',
      label: `Bench ${rankTag} · 1 off`,
      sub: gap && gap !== '0.0pp' ? gap : undefined,
    };
  }
  if ((row.rankDiff ?? 0) > 0) {
    return {
      tone: absDiff >= 4 ? 'miss' : 'warn',
      label: `Bench ${rankTag} · ${absDiff} too high`,
      sub: gap && gap !== '0.0pp' ? gap : undefined,
    };
  }
  return {
    tone: absDiff >= 4 ? 'warn' : 'close',
    label: `Bench ${rankTag} · ${absDiff} too low`,
    sub: gap && gap !== '0.0pp' ? gap : undefined,
  };
}

function getBenchSideOutcome(
  row: AnnotatedRow,
  isPartialTopK: boolean
): { tone: OutcomeTone; label: string } {
  if (row.isExact) return { tone: 'exact', label: `Your #${row.userRank}` };
  if (row.isNearTie && row.userRank !== null) return { tone: 'tie', label: `Near tie · You #${row.userRank}` };
  if (row.userRank !== null) {
    const absDiff = Math.abs(row.rankDiff ?? 0);
    return {
      tone: absDiff <= 1 || (isPartialTopK && row.isInTrueTopK) ? 'close' : 'neutral',
      label: `You ranked #${row.userRank}`,
    };
  }
  if (row.isInTrueTopK) return { tone: 'warn', label: 'Missed cut' };
  return { tone: 'neutral', label: 'Unranked' };
}

function getTableOutcome(
  row: AnnotatedRow,
  isPartialTopK: boolean,
  targetRankCount: number
): { tone: OutcomeTone; label: string } {
  if (row.isExact) return { tone: 'exact', label: '✓ Exact' };
  if (row.isNearTie) return { tone: 'tie', label: '≈ Near tie' };
  if (row.userRank === null) {
    return row.isInTrueTopK
      ? { tone: 'warn', label: 'Missed cut' }
      : { tone: 'neutral', label: '—' };
  }
  const diff = row.rankDiff ?? 0;
  const absDiff = Math.abs(diff);
  if (isPartialTopK && !row.isInTrueTopK) {
    return row.displayRank <= targetRankCount
      ? { tone: 'warn', label: `Tied #${row.displayRank}` }
      : { tone: 'miss', label: `+${diff} · Out` };
  }
  if (absDiff === 1) {
    return { tone: 'close', label: diff > 0 ? '1 high' : '1 low' };
  }
  if (diff > 0) {
    return { tone: absDiff >= 4 ? 'miss' : 'warn', label: `${diff} high` };
  }
  return { tone: absDiff >= 4 ? 'warn' : 'close', label: `${absDiff} low` };
}

const ComparisonCardTile: React.FC<{
  row: AnnotatedRow;
  sideLabel: 'You' | 'Bench';
  outcome: { tone: OutcomeTone; label: string; sub?: string };
  showIwd: boolean;
  onInspect: () => void;
}> = ({ row, sideLabel, outcome, showIwd, onInspect }) => {
  const displayName = row.card.name.includes(' // ') ? row.card.name.split(' // ')[0] : row.card.name;
  const barWidth = getStrengthBarWidth(row.benchmark);

  return (
    <button
      type="button"
      onClick={onInspect}
      className={`group w-full text-left rounded-xl bg-white dark:bg-[#16181d] border border-slate-200/90 dark:border-slate-800 border-l-[3px] ${TONE_STRIPE[outcome.tone]} hover:border-violet-400 dark:hover:border-violet-500 p-2 sm:p-2.5 flex items-center gap-2.5 sm:gap-3 transition-colors cursor-pointer shadow-2xs`}
    >
      {/* Card Art Thumbnail */}
      <div className="w-10 sm:w-12 aspect-[5/7] rounded-md overflow-hidden shrink-0 bg-slate-900 border border-slate-300/70 dark:border-slate-700/80 shadow-xs">
        <CardImage
          card={row.card}
          alt={row.card.name}
          loading="lazy"
          className="w-full h-full"
          imageClassName="w-full h-full object-cover"
        />
      </div>

      {/* Name, Mana, Outcome Pill */}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="lg:hidden text-[9px] font-mono font-bold uppercase tracking-wider px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
            {sideLabel}
          </span>
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${getRarityDotClass(row.card.rarity)}`}
            aria-hidden="true"
          />
          <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white group-hover:text-violet-600 dark:group-hover:text-violet-400 truncate">
            {displayName}
          </span>
          {row.card.mana_cost && (
            <span className="hidden sm:inline-flex shrink-0">
              <ManaCostRenderer manaCost={row.card.mana_cost.split('//')[0]} size="xs" />
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[10px] font-semibold leading-tight ${TONE_PILL[outcome.tone]}`}
          >
            {outcome.label}
          </span>
          {outcome.sub && (
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
              {outcome.sub}
            </span>
          )}
        </div>
      </div>

      {/* Right: Tier Badge + Metric + Micro Bar */}
      <div className="shrink-0 flex items-center gap-2 sm:gap-2.5 pl-1">
        <div className="text-right min-w-[54px]">
          <div className="text-xs sm:text-sm font-mono font-black text-slate-900 dark:text-white tabular-nums leading-tight">
            {formatMetricShort(row.benchmark)}
          </div>
          {showIwd && row.benchmark.iwd !== undefined && (
            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums leading-tight">
              {formatIwdShort(row.benchmark.iwd)}
            </div>
          )}
          <div
            className="mt-1 h-1 w-12 sm:w-14 ml-auto rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
            aria-hidden="true"
          >
            <div
              className={`h-full rounded-full ${getStrengthBarColor(row.benchmark.tier)}`}
              style={{ width: `${barWidth}%` }}
            />
          </div>
        </div>

        <span
          className={`w-8 h-7 rounded-lg border font-mono font-black text-[11px] flex items-center justify-center shrink-0 ${getTierBadgeClass(row.benchmark.tier)}`}
        >
          {row.benchmark.tier}
        </span>
      </div>
    </button>
  );
};

export const RankPackResults: React.FC<RankPackResultsProps> = ({
  result,
  packLength,
  onNextPack,
  onInspectCard,
}) => {
  const tableCaptionId = useId();
  const [viewMode, setViewMode] = useState<'compare' | 'table'>('compare');
  const isPartialTopK = result.targetRankCount < packLength;
  const is17L = result.benchmarkSource === '17L';

  // Annotate literal display ties (e.g. two cards both at 56.2% GIH WR share T-#5)
  const annotatedRows: AnnotatedRow[] = useMemo(() => {
    const out: AnnotatedRow[] = [];
    for (let i = 0; i < result.rows.length; i++) {
      const row = result.rows[i];
      const prev = out[i - 1];
      const sameMetricAsPrev =
        Boolean(prev) &&
        row.benchmark.hasRealRating &&
        prev.benchmark.hasRealRating &&
        row.benchmark.scale === prev.benchmark.scale &&
        formatMetricShort(row.benchmark) === formatMetricShort(prev.benchmark);
      out.push({
        ...row,
        displayRank: sameMetricAsPrev ? prev.displayRank : row.benchmarkRank,
        isTiedRank: sameMetricAsPrev,
      });
    }
    // Also mark the first element of a tie group as isTiedRank
    for (let i = 0; i < out.length - 1; i++) {
      if (out[i].displayRank === out[i + 1].displayRank) {
        out[i].isTiedRank = true;
      }
    }
    return out;
  }, [result.rows]);

  const userOrderedRows = useMemo(() => {
    return annotatedRows
      .filter((r) => r.userRank !== null)
      .sort((a, b) => (a.userRank ?? 99) - (b.userRank ?? 99));
  }, [annotatedRows]);

  const benchTopRows = useMemo(
    () => annotatedRows.slice(0, result.targetRankCount),
    [annotatedRows, result.targetRankCount]
  );

  const restOfPackRows = useMemo(
    () => (isPartialTopK ? annotatedRows.slice(result.targetRankCount) : []),
    [annotatedRows, isPartialTopK, result.targetRankCount]
  );

  const userPicksInRest = useMemo(
    () => restOfPackRows.filter((r) => r.userRank !== null).length,
    [restOfPackRows]
  );

  // One-line coaching callout when the pack's top cluster is very tight
  const tightPackNote = useMemo(() => {
    if (!is17L || annotatedRows.length < 4) return null;
    const k = Math.min(result.targetRankCount, annotatedRows.length);
    const first = annotatedRows[0].benchmark.winRate;
    const second = annotatedRows[1].benchmark.winRate;
    const kth = annotatedRows[k - 1].benchmark.winRate;
    const afterK = annotatedRows[k]?.benchmark.winRate;
    if (first === undefined || second === undefined || kth === undefined) return null;

    if (isPartialTopK && afterK !== undefined && Math.abs(kth - afterK) * 100 <= 0.3) {
      const gap = Math.abs(kth - afterK) * 100;
      return `Razor-thin cutoff: #${k} and #${k + 1} are only ${gap.toFixed(1)}pp apart (${(kth * 100).toFixed(1)}% vs ${(afterK * 100).toFixed(1)}%).`;
    }
    const topSpread = (first - kth) * 100;
    if (topSpread <= 1.5) {
      return `Very flat pack: #1 through #${k} are all within ${topSpread.toFixed(1)}pp GIH WR.`;
    }
    const midSpread = (second - kth) * 100;
    if (k >= 4 && midSpread <= 0.8) {
      return `Tight pack behind #1: #2 through #${k} are all within ${midSpread.toFixed(1)}pp GIH WR.`;
    }
    return null;
  }, [is17L, annotatedRows, result.targetRankCount, isPartialTopK]);

  const slots = Array.from({ length: result.targetRankCount }, (_, i) => i);

  return (
    <div className="space-y-3.5">
      {/* Score Summary Bar */}
      <div className="rounded-2xl bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-start sm:items-center gap-4 min-w-0">
          <div
            className={`w-16 h-16 rounded-2xl border-2 flex items-center justify-center font-heading font-black text-2xl shadow-md shrink-0 ${getOverallGradeTileClass(result.letterGrade)}`}
          >
            {result.letterGrade}
          </div>
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-baseline gap-2">
              <h3 className="text-xl font-black text-slate-900 dark:text-white font-mono tabular-nums">
                {result.scorePercent}%
              </h3>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                vs. {result.benchmarkLabel}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span
                className={`px-2 py-0.5 rounded-md font-semibold border ${
                  result.hitFirstPick
                    ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40'
                    : 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-500/40'
                }`}
              >
                #1 Pick: {result.hitFirstPick ? 'Hit' : 'Missed'}
              </span>
              {isPartialTopK && (
                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-mono">
                  Top-{result.targetRankCount}: {result.topKOverlap}/{result.targetRankCount}
                </span>
              )}
              <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-mono">
                Top-3: {result.top3Hits}/{Math.min(3, result.targetRankCount)}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-mono">
                Pairs: {result.pairwiseAccuracy}% ({result.concordantPairs}/{result.totalPairs})
              </span>
              {result.nearTiesForgiven > 0 && (
                <span
                  className="px-2 py-0.5 rounded-md bg-cyan-50 dark:bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-500/30"
                  title="Swaps within the near-tie deadzone (1.0% GIH WR or 0.15 grade) are not penalized"
                >
                  {result.nearTiesForgiven} near-tie {result.nearTiesForgiven === 1 ? 'swap' : 'swaps'} forgiven
                </span>
              )}
            </div>
            {tightPackNote && (
              <p className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 pt-0.5">
                <Info className="w-3.5 h-3.5 text-cyan-500 shrink-0" aria-hidden="true" />
                <span>{tightPackNote}</span>
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* View Toggle */}
          <div
            role="group"
            aria-label="Results layout"
            className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#17181c] border border-slate-200 dark:border-slate-800"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'compare'}
              onClick={() => setViewMode('compare')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                viewMode === 'compare'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Side-by-Side</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'table'}
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Table</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onNextPack}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black uppercase tracking-wider cursor-pointer transition-colors shadow-xs"
          >
            <span>Next Pack</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {viewMode === 'compare' ? (
        <div className="space-y-3">
          {/* Side-by-Side Aligned Comparison */}
          <div className="rounded-2xl bg-slate-50/80 dark:bg-[#121316] border border-slate-200 dark:border-slate-800 p-3 sm:p-4 space-y-2.5">
            {/* Desktop Column Headers */}
            <div className="hidden lg:grid grid-cols-[1fr_40px_1fr] items-center gap-3 px-1 pb-1 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-mono font-bold uppercase tracking-wider">
              <span className="text-violet-700 dark:text-violet-300">
                Your {isPartialTopK ? `Top ${result.targetRankCount}` : 'Order'}
              </span>
              <span className="text-center text-slate-400">Slot</span>
              <span className="text-emerald-700 dark:text-emerald-300">
                {result.benchmarkLabel} {isPartialTopK ? `Top ${result.targetRankCount}` : 'Order'}
              </span>
            </div>

            <div className="space-y-2">
              {slots.map((idx) => {
                const slotNum = idx + 1;
                const userRow = userOrderedRows[idx];
                const benchRow = benchTopRows[idx];
                const isSlotExact = Boolean(userRow && benchRow && userRow.card.id === benchRow.card.id);
                const isSlotNearTie = Boolean(userRow && userRow.isNearTie);

                return (
                  <div
                    key={slotNum}
                    className="grid grid-cols-1 lg:grid-cols-[1fr_40px_1fr] items-center gap-1.5 lg:gap-3"
                  >
                    {/* Mobile slot divider header */}
                    <div className="lg:hidden flex items-center gap-2 pt-1 text-[11px] font-mono font-black text-slate-500 dark:text-slate-400">
                      <span>#{slotNum}</span>
                      <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                      {isSlotExact && (
                        <span className="text-emerald-600 dark:text-emerald-400">Exact</span>
                      )}
                      {!isSlotExact && isSlotNearTie && (
                        <span className="text-cyan-600 dark:text-cyan-400">Near tie</span>
                      )}
                    </div>

                    {/* Left: User's Pick for Slot #N */}
                    {userRow ? (
                      <ComparisonCardTile
                        row={userRow}
                        sideLabel="You"
                        outcome={getUserSideOutcome(
                          userRow,
                          benchRow,
                          isPartialTopK,
                          result.targetRankCount
                        )}
                        showIwd={is17L}
                        onInspect={() => onInspectCard(userRow.card, userRow.benchmark)}
                      />
                    ) : (
                      <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-3 text-xs text-slate-400 text-center">
                        —
                      </div>
                    )}

                    {/* Desktop Center Slot Badge */}
                    <div
                      className={`hidden lg:flex w-10 h-10 rounded-full border font-mono font-black text-xs items-center justify-center mx-auto shrink-0 ${
                        isSlotExact
                          ? 'bg-emerald-600 text-white border-emerald-400 shadow-xs'
                          : isSlotNearTie
                            ? 'bg-cyan-600 text-white border-cyan-400 shadow-xs'
                            : 'bg-white dark:bg-[#17181c] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                      title={
                        isSlotExact
                          ? `Slot #${slotNum}: Exact match`
                          : isSlotNearTie
                            ? `Slot #${slotNum}: Within near-tie deadzone`
                            : `Slot #${slotNum}`
                      }
                    >
                      {isSlotExact ? (
                        <Check className="w-4 h-4 stroke-[3]" aria-label={`Slot ${slotNum} exact match`} />
                      ) : isSlotNearTie ? (
                        <Equal className="w-4 h-4 stroke-[2.5]" aria-label={`Slot ${slotNum} near tie`} />
                      ) : (
                        `#${slotNum}`
                      )}
                    </div>

                    {/* Right: Benchmark Card for Slot #N */}
                    {benchRow && (
                      <ComparisonCardTile
                        row={benchRow}
                        sideLabel="Bench"
                        outcome={getBenchSideOutcome(benchRow, isPartialTopK)}
                        showIwd={is17L}
                        onInspect={() => onInspectCard(benchRow.card, benchRow.benchmark)}
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1 px-0.5">
              Tap any card to inspect its full text and stats.
            </p>
          </div>

          {/* Collapsible Rest of Pack (#6–#14) for Top-5 Sprint */}
          {restOfPackRows.length > 0 && (
            <details className="group rounded-2xl bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xs">
              <summary className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 cursor-pointer list-none hover:bg-slate-50 dark:hover:bg-[#17181c] text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    Rest of Pack (#{result.targetRankCount + 1}–#{packLength})
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                    {restOfPackRows.length} cards
                  </span>
                  {userPicksInRest > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 text-[11px] font-semibold">
                      {userPicksInRest} of your picks landed here
                    </span>
                  )}
                </div>
                <ChevronDown
                  className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180 shrink-0"
                  aria-hidden="true"
                />
              </summary>
              <div className="p-3 sm:p-4 pt-1 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {restOfPackRows.map((row) => {
                  const displayName = row.card.name.includes(' // ')
                    ? row.card.name.split(' // ')[0]
                    : row.card.name;
                  const rankTag = `${row.isTiedRank ? 'T-' : ''}#${row.displayRank}`;
                  const wasPicked = row.userRank !== null;
                  const isTiedCutoff = row.displayRank <= result.targetRankCount;

                  return (
                    <button
                      key={row.card.id}
                      type="button"
                      onClick={() => onInspectCard(row.card, row.benchmark)}
                      className={`w-full text-left rounded-xl p-2 bg-slate-50/70 dark:bg-[#16181d] border border-l-[3px] flex items-center gap-2.5 cursor-pointer hover:border-violet-400 transition-colors ${
                        wasPicked
                          ? isTiedCutoff
                            ? 'border-amber-300/70 dark:border-amber-700/50 border-l-amber-500'
                            : 'border-rose-300/70 dark:border-rose-700/50 border-l-rose-500'
                          : 'border-slate-200/80 dark:border-slate-800 border-l-slate-300 dark:border-l-slate-700'
                      }`}
                    >
                      <span className="font-mono font-bold text-[11px] text-slate-500 dark:text-slate-400 w-7 text-center shrink-0">
                        {rankTag}
                      </span>
                      <div className="w-8 aspect-[5/7] rounded overflow-hidden shrink-0 bg-slate-900">
                        <CardImage
                          card={row.card}
                          alt={row.card.name}
                          loading="lazy"
                          className="w-full h-full"
                          imageClassName="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {displayName}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          <span>{formatMetricShort(row.benchmark)}</span>
                          {is17L && row.benchmark.iwd !== undefined && (
                            <span>· {formatIwdShort(row.benchmark.iwd)}</span>
                          )}
                          {wasPicked && (
                            <span
                              className={`font-sans font-bold ${
                                isTiedCutoff
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              · Your #{row.userRank}
                            </span>
                          )}
                        </div>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded-md border font-mono font-bold text-[10px] shrink-0 ${getTierBadgeClass(row.benchmark.tier)}`}
                      >
                        {row.benchmark.tier}
                      </span>
                    </button>
                  );
                })}
              </div>
            </details>
          )}
        </div>
      ) : (
        /* Polished Full-Pack Table View (uniform row backgrounds, thumbnails, color-coded tiers, WR bars) */
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121316] overflow-hidden shadow-2xs max-w-5xl mx-auto">
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={tableCaptionId}
            className="draft-table-wrapper draft-table-wrapper--tall"
          >
            <table className="draft-responsive-table w-full text-left text-xs">
              <caption id={tableCaptionId} className="sr-only">
                Your pack ranking compared to {result.benchmarkLabel}
              </caption>
              <thead className="bg-slate-50 dark:bg-[#17181c] text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th scope="col" className="px-3 py-2.5 w-14 text-center">Bench</th>
                  <th scope="col" className="px-2 py-2.5 w-14 text-center">You</th>
                  <th scope="col" className="px-3 py-2.5">Card</th>
                  <th scope="col" className="px-3 py-2.5 w-28">Result</th>
                  <th scope="col" className="px-2 py-2.5 w-14 text-center">Tier</th>
                  <th scope="col" className="px-3 py-2.5 w-32 text-right">
                    {is17L ? 'GIH WR' : 'Score'}
                  </th>
                  {is17L && <th scope="col" className="px-3 py-2.5 w-20 text-right">IWD</th>}
                </tr>
              </thead>
              <tbody>
                {annotatedRows.map((row, idx) => {
                  const outcome = getTableOutcome(row, isPartialTopK, result.targetRankCount);
                  const showCutoffBefore = isPartialTopK && idx === result.targetRankCount;
                  const rankTag = `${row.isTiedRank ? 'T-' : ''}#${row.displayRank}`;
                  const colSpan = is17L ? 7 : 6;
                  const displayName = row.card.name.includes(' // ')
                    ? row.card.name.split(' // ')[0]
                    : row.card.name;

                  return (
                    <React.Fragment key={row.card.id}>
                      {showCutoffBefore && (
                        <tr className="draft-cutoff-row bg-slate-100/90 dark:bg-[#191c22]">
                          <td
                            colSpan={colSpan}
                            className="px-3 py-1.5 text-[10px] font-mono font-bold uppercase tracking-widest text-amber-700 dark:text-amber-400 border-y border-amber-300/70 dark:border-amber-500/30"
                          >
                            Top {result.targetRankCount} cutoff — rest of pack below
                          </td>
                        </tr>
                      )}
                      <tr className="bg-white dark:bg-[#121316] even:bg-slate-50/60 dark:even:bg-[#15171c] hover:bg-violet-50/50 dark:hover:bg-violet-950/20 border-b border-slate-100 dark:border-slate-800/70 transition-colors">
                        <td
                          data-label="Bench"
                          className={`px-3 py-2 text-center font-mono font-black text-slate-800 dark:text-slate-100 border-l-[3px] ${TONE_STRIPE[outcome.tone]}`}
                        >
                          {rankTag}
                        </td>
                        <td
                          data-label="You"
                          className="px-2 py-2 text-center font-mono font-bold text-violet-700 dark:text-violet-300"
                        >
                          {row.userRank !== null ? `#${row.userRank}` : '—'}
                        </td>
                        <th
                          scope="row"
                          className="px-3 py-2 font-semibold text-slate-900 dark:text-white"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <button
                              type="button"
                              onClick={() => onInspectCard(row.card, row.benchmark)}
                              aria-label={`Inspect ${row.card.name}`}
                              className="w-7 aspect-[5/7] rounded overflow-hidden shrink-0 bg-slate-900 border border-slate-300/60 dark:border-slate-700 cursor-pointer"
                            >
                              <CardImage
                                card={row.card}
                                alt={row.card.name}
                                loading="lazy"
                                className="w-full h-full"
                                imageClassName="w-full h-full object-cover"
                              />
                            </button>
                            <div className="min-w-0 flex items-center gap-1.5">
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${getRarityDotClass(row.card.rarity)}`}
                                aria-hidden="true"
                              />
                              <button
                                type="button"
                                onClick={() => onInspectCard(row.card, row.benchmark)}
                                className="text-left text-xs sm:text-[13px] font-bold hover:text-violet-600 dark:hover:text-violet-400 hover:underline underline-offset-2 cursor-pointer truncate max-w-[240px]"
                              >
                                {displayName}
                              </button>
                              {row.card.mana_cost && (
                                <span className="hidden sm:inline-flex shrink-0">
                                  <ManaCostRenderer
                                    manaCost={row.card.mana_cost.split('//')[0]}
                                    size="xs"
                                  />
                                </span>
                              )}
                            </div>
                          </div>
                        </th>
                        <td data-label="Result" className="px-3 py-2 whitespace-nowrap">
                          {outcome.label === '—' ? (
                            <span className="text-slate-400 dark:text-slate-600 font-mono">—</span>
                          ) : (
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold ${TONE_PILL[outcome.tone]}`}
                            >
                              {outcome.label}
                            </span>
                          )}
                        </td>
                        <td data-label="Tier" className="px-2 py-2 text-center">
                          <span
                            className={`inline-flex w-8 h-6 items-center justify-center rounded-md border font-mono font-black text-[10px] ${getTierBadgeClass(row.benchmark.tier)}`}
                          >
                            {row.benchmark.tier}
                          </span>
                        </td>
                        <td
                          data-label={is17L ? 'GIH WR' : 'Score'}
                          className="px-3 py-2 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums"
                        >
                          <div className="inline-flex flex-col items-end">
                            <span>{formatMetricShort(row.benchmark)}</span>
                            <span
                              className="mt-0.5 h-1 w-16 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
                              aria-hidden="true"
                            >
                              <span
                                className={`block h-full rounded-full ${getStrengthBarColor(row.benchmark.tier)}`}
                                style={{ width: `${getStrengthBarWidth(row.benchmark)}%` }}
                              />
                            </span>
                          </div>
                        </td>
                        {is17L && (
                          <td
                            data-label="IWD"
                            className="px-3 py-2 text-right font-mono text-slate-500 dark:text-slate-400 tabular-nums"
                          >
                            {formatIwdShort(row.benchmark.iwd)}
                          </td>
                        )}
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
