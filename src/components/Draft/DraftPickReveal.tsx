import React, { useId } from 'react';
import { Card } from '../../types/mtg';
import {
  CardBenchmarkInfo,
  DraftPickGrade,
  PickVerdict,
  ScoredPackCard,
} from '../../services/draftSimulator';
import { CardImage } from '../UI/CardImage';
import { ManaCostRenderer } from '../UI/ManaSymbol';
import { getTierBadgeClass } from './RankPackResults';
import { AlertTriangle, Award, CheckCircle2, RotateCcw, ThumbsUp, XCircle } from 'lucide-react';

interface DraftPickRevealProps {
  grade: DraftPickGrade;
  onInspectCard: (card: Card, benchmark?: CardBenchmarkInfo) => void;
  compact?: boolean;
}

export function getVerdictStyle(verdict: PickVerdict): {
  bg: string;
  border: string;
  text: string;
  badge: string;
  icon: React.ReactNode;
} {
  switch (verdict) {
    case 'Optimal Pick':
      return {
        bg: 'bg-emerald-50/90 dark:bg-emerald-950/30',
        border: 'border-emerald-300 dark:border-emerald-700/60',
        text: 'text-emerald-800 dark:text-emerald-300',
        badge: 'bg-emerald-600 text-white',
        icon: <Award className="w-4 h-4 shrink-0" aria-hidden="true" />,
      };
    case 'Defensible Pick':
      return {
        bg: 'bg-teal-50/90 dark:bg-teal-950/30',
        border: 'border-teal-300 dark:border-teal-700/60',
        text: 'text-teal-800 dark:text-teal-300',
        badge: 'bg-teal-600 text-white',
        icon: <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />,
      };
    case 'Solid Alternative':
      return {
        bg: 'bg-sky-50/90 dark:bg-sky-950/30',
        border: 'border-sky-300 dark:border-sky-700/60',
        text: 'text-sky-800 dark:text-sky-300',
        badge: 'bg-sky-600 text-white',
        icon: <ThumbsUp className="w-4 h-4 shrink-0" aria-hidden="true" />,
      };
    case 'Reach':
      return {
        bg: 'bg-amber-50/90 dark:bg-amber-950/30',
        border: 'border-amber-300 dark:border-amber-700/60',
        text: 'text-amber-800 dark:text-amber-300',
        badge: 'bg-amber-600 text-white',
        icon: <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />,
      };
    default:
      return {
        bg: 'bg-rose-50/90 dark:bg-rose-950/30',
        border: 'border-rose-300 dark:border-rose-700/60',
        text: 'text-rose-800 dark:text-rose-300',
        badge: 'bg-rose-600 text-white',
        icon: <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />,
      };
  }
}

function formatSigned(val: number): string {
  if (val === 0) return '0';
  return val > 0 ? `+${val.toFixed(1)}` : `${val.toFixed(1)}`;
}

function formatRawMetric(bench: CardBenchmarkInfo): string {
  if (!bench.hasRealRating) return `${bench.tier} (est.)`;
  if (bench.scale === 'win_rate' && bench.winRate !== undefined) {
    return `${(bench.winRate * 100).toFixed(1)}%`;
  }
  return `${bench.rawScore.toFixed(1)}/5 (${bench.tier})`;
}

const BreakdownCard: React.FC<{
  label: string;
  item: ScoredPackCard;
  accent: 'violet' | 'emerald';
  onInspect: () => void;
}> = ({ label, item, accent, onInspect }) => {
  const b = item.breakdown;
  const ringClass =
    accent === 'emerald'
      ? 'border-emerald-300 dark:border-emerald-700/60 bg-emerald-50/40 dark:bg-emerald-950/15'
      : 'border-violet-300 dark:border-violet-700/60 bg-violet-50/40 dark:bg-violet-950/15';

  return (
    <div className={`rounded-xl border p-3 flex flex-col gap-2.5 ${ringClass}`}>
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={onInspect}
          aria-label={`Inspect ${item.card.name}`}
          className="w-16 sm:w-20 aspect-[5/7] rounded-lg overflow-hidden shrink-0 border border-slate-300 dark:border-slate-700 cursor-pointer hover:border-violet-500 transition-colors"
        >
          <CardImage card={item.card} alt={item.card.name} className="w-full h-full" imageClassName="w-full h-full object-cover" />
        </button>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {label} • #{item.rank}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-mono font-black">
              {b.total.toFixed(1)} pts
            </span>
          </div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
            {item.card.name}
          </h4>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
            {item.card.mana_cost && <ManaCostRenderer manaCost={item.card.mana_cost.split('//')[0]} size="xs" />}
            <span className="capitalize">{item.card.rarity}</span>
            <span>•</span>
            <span className="font-mono font-semibold">{formatRawMetric(item.benchmark)}</span>
            {item.benchmark.alsa !== undefined && (
              <>
                <span>•</span>
                <span className="font-mono text-slate-500 dark:text-slate-400">
                  ALSA {item.benchmark.alsa.toFixed(1)}
                </span>
              </>
            )}
          </div>

          {/* Itemized Pillar Pills */}
          <div className="flex flex-wrap gap-1 pt-1 text-[10px] font-mono">
            <span className="px-1.5 py-0.5 rounded-md bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200">
              Base {b.basePower.toFixed(1)}
            </span>
            <span
              className={`px-1.5 py-0.5 rounded-md border ${
                b.colorFit >= 0
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/50 text-rose-700 dark:text-rose-300'
              }`}
            >
              Color {formatSigned(b.colorFit)}
            </span>
            {b.splashBonus !== 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-cyan-50 dark:bg-cyan-950/30 border border-cyan-200 dark:border-cyan-800/50 text-cyan-700 dark:text-cyan-300">
                Splash {formatSigned(b.splashBonus)}
              </span>
            )}
            {b.curveNeed !== 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-md border ${
                  b.curveNeed > 0
                    ? 'bg-sky-50 dark:bg-sky-950/30 border-sky-200 dark:border-sky-800/50 text-sky-700 dark:text-sky-300'
                    : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/50 text-amber-700 dark:text-amber-300'
                }`}
              >
                Curve {formatSigned(b.curveNeed)}
              </span>
            )}
            {b.roleNeed !== 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-md border ${
                  b.roleNeed > 0
                    ? 'bg-indigo-50 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800/50 text-indigo-700 dark:text-indigo-300'
                    : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/50 text-amber-700 dark:text-amber-300'
                }`}
              >
                Role {formatSigned(b.roleNeed)}
              </span>
            )}
          </div>
        </div>
      </div>

      {b.reasons.length > 0 && (
        <ul className="space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300 list-disc pl-4">
          {b.reasons.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      )}
    </div>
  );
};

export const DraftPickReveal: React.FC<DraftPickRevealProps> = ({
  grade,
  onInspectCard,
  compact = false,
}) => {
  const captionId = useId();
  const style = getVerdictStyle(grade.verdict);
  const chosen = grade.scoredPack.find((s) => s.card.id === grade.pickedCard.id) || grade.scoredPack[0];
  const best = grade.scoredPack[0];
  const isSameAsBest = chosen.card.id === best.card.id;
  const hasAnyAlsa = grade.scoredPack.some((s) => s.benchmark.alsa !== undefined);
  const is17L = grade.scoredPack.some((s) => s.benchmark.source === '17L');
  const rawColLabel = is17L ? 'GIH WR' : 'Rating';

  return (
    <div className="space-y-3">
      {/* Verdict Banner */}
      <div className={`rounded-2xl border p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2 ${style.bg} ${style.border}`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-black uppercase tracking-wide ${style.badge}`}>
            {style.icon}
            <span>{grade.verdict}</span>
          </span>
          <div className={`text-xs sm:text-sm font-semibold ${style.text}`}>
            {grade.isForcedLastPick ? (
              <span>P{grade.packNumber}P{grade.pickNumber} — Last card in pack (excluded from average).</span>
            ) : isSameAsBest ? (
              <span>
                P{grade.packNumber}P{grade.pickNumber}: You nailed the #1 contextual pick out of {grade.packSize} cards!
              </span>
            ) : (
              <span>
                P{grade.packNumber}P{grade.pickNumber}: Ranked #{grade.chosenRank} of {grade.packSize} (
                <span className="font-mono font-bold">−{grade.gapFromBest.toFixed(1)} pts</span> behind {best.card.name}).
              </span>
            )}
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-xl bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800 text-xs font-mono font-black text-slate-900 dark:text-white">
          {grade.score} / 100
        </span>
      </div>

      {/* Side-by-Side Breakdown */}
      <div className={`grid gap-3 ${isSameAsBest ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'}`}>
        <BreakdownCard
          label="Your Pick"
          item={chosen}
          accent={isSameAsBest ? 'emerald' : 'violet'}
          onInspect={() => onInspectCard(chosen.card, chosen.benchmark)}
        />
        {!isSameAsBest && (
          <BreakdownCard
            label="Engine Top Pick"
            item={best}
            accent="emerald"
            onInspect={() => onInspectCard(best.card, best.benchmark)}
          />
        )}
      </div>

      {/* Full Pack Contextual Ranking Table */}
      {!compact && grade.scoredPack.length > 1 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121316] overflow-hidden">
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={captionId}
            className="draft-table-wrapper"
          >
            <table className="draft-responsive-table w-full text-left text-xs">
              <caption id={captionId} className="sr-only">
                Full pack ranking for Pack {grade.packNumber} Pick {grade.pickNumber}
              </caption>
              <thead className="bg-slate-50 dark:bg-[#17181c] text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th scope="col" className="px-2.5 py-2.5 w-12 text-center">#</th>
                  <th scope="col" className="px-3 py-2.5">Card</th>
                  <th scope="col" className="px-2 py-2.5 w-14 text-center">Tier</th>
                  <th scope="col" className="px-2.5 py-2.5 text-right">Total</th>
                  <th scope="col" className="px-2.5 py-2.5 text-right">Base</th>
                  <th scope="col" className="px-2.5 py-2.5 text-right">Color</th>
                  <th scope="col" className="px-2.5 py-2.5 text-right">Splash</th>
                  <th scope="col" className="px-2.5 py-2.5 text-right">Curve/Role</th>
                  <th scope="col" className="px-2.5 py-2.5 text-right">{rawColLabel}</th>
                  {hasAnyAlsa && <th scope="col" className="px-2.5 py-2.5 text-right">ALSA</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {grade.scoredPack.map((row) => {
                  const isPicked = row.card.id === grade.pickedCard.id;
                  const isTop = row.rank === 1;
                  const curveRole = row.breakdown.curveNeed + row.breakdown.roleNeed;
                  const displayName = row.card.name.includes(' // ')
                    ? row.card.name.split(' // ')[0]
                    : row.card.name;
                  return (
                    <tr
                      key={row.card.id}
                      className={
                        isPicked
                          ? 'bg-violet-50/70 dark:bg-[#1b172a] transition-colors'
                          : isTop
                            ? 'bg-emerald-50/60 dark:bg-[#12221c] transition-colors'
                            : 'bg-white dark:bg-[#121316] even:bg-slate-50/60 dark:even:bg-[#15171c] hover:bg-violet-50/40 dark:hover:bg-violet-950/20 transition-colors'
                      }
                    >
                      <td
                        data-label="Rank"
                        className={`px-2.5 py-2 text-center font-mono font-black text-slate-700 dark:text-slate-200 border-l-[3px] ${
                          isTop
                            ? 'border-l-emerald-500'
                            : isPicked
                              ? 'border-l-violet-500'
                              : 'border-l-transparent'
                        }`}
                      >
                        #{row.rank}
                      </td>
                      <th
                        scope="row"
                        className="px-3 py-2 font-semibold text-slate-900 dark:text-white"
                      >
                        <div className="flex items-center gap-2 min-w-0">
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
                          <button
                            type="button"
                            onClick={() => onInspectCard(row.card, row.benchmark)}
                            className="text-left text-xs sm:text-[13px] font-bold hover:text-violet-600 dark:hover:text-violet-400 underline-offset-2 hover:underline cursor-pointer truncate max-w-[220px]"
                          >
                            {displayName}
                          </button>
                          {row.card.mana_cost && (
                            <span className="hidden sm:inline-flex shrink-0">
                              <ManaCostRenderer manaCost={row.card.mana_cost.split('//')[0]} size="xs" />
                            </span>
                          )}
                          {isPicked && (
                            <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-mono font-bold uppercase shrink-0">
                              Picked
                            </span>
                          )}
                          {isTop && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-mono font-bold uppercase shrink-0">
                              #1
                            </span>
                          )}
                          {row.isWheeled && (
                            <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 text-[9px] font-mono font-bold shrink-0">
                              <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                              Wheel
                            </span>
                          )}
                        </div>
                      </th>
                      <td data-label="Tier" className="px-2 py-2 text-center">
                        <span
                          className={`inline-flex w-8 h-6 items-center justify-center rounded-md border font-mono font-black text-[10px] ${getTierBadgeClass(row.benchmark.tier)}`}
                        >
                          {row.benchmark.tier}
                        </span>
                      </td>
                      <td data-label="Total" className="px-2.5 py-2 text-right font-mono font-bold text-slate-900 dark:text-white">
                        {row.breakdown.total.toFixed(1)}
                        {row.gapFromBest > 0 && (
                          <span className="ml-1 text-[10px] text-slate-400 dark:text-slate-500">
                            (−{row.gapFromBest.toFixed(1)})
                          </span>
                        )}
                      </td>
                      <td data-label="Base" className="px-2.5 py-2 text-right font-mono text-slate-600 dark:text-slate-300">
                        {row.breakdown.basePower.toFixed(1)}
                      </td>
                      <td
                        data-label="Color"
                        className={`px-2.5 py-2 text-right font-mono ${
                          row.breakdown.colorFit > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : row.breakdown.colorFit < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {formatSigned(row.breakdown.colorFit)}
                      </td>
                      <td
                        data-label="Splash"
                        className={`px-2.5 py-2 text-right font-mono ${
                          row.breakdown.splashBonus > 0
                            ? 'text-cyan-600 dark:text-cyan-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {row.breakdown.splashBonus > 0 ? formatSigned(row.breakdown.splashBonus) : '—'}
                      </td>
                      <td
                        data-label="Curve/Role"
                        className={`px-2.5 py-2 text-right font-mono ${
                          curveRole > 0
                            ? 'text-sky-600 dark:text-sky-400'
                            : curveRole < 0
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {curveRole !== 0 ? formatSigned(curveRole) : '—'}
                      </td>
                      <td data-label={rawColLabel} className="px-2.5 py-2 text-right font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {formatRawMetric(row.benchmark)}
                      </td>
                      {hasAnyAlsa && (
                        <td data-label="ALSA" className="px-2.5 py-2 text-right font-mono text-slate-500 dark:text-slate-400">
                          {row.benchmark.alsa !== undefined ? row.benchmark.alsa.toFixed(1) : '—'}
                        </td>
                      )}
                    </tr>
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
