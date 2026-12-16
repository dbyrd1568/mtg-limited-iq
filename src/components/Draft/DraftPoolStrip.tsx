import React, { useMemo, useState } from 'react';
import { Card } from '../../types/mtg';
import {
  PoolAnalysis,
  WUBRG_COLORS,
  formatPoolForMTGA,
  isCardCreature,
  isCardLand,
  isCardRemoval,
} from '../../services/draftSimulator';
import { ManaCostRenderer, ManaSymbol } from '../UI/ManaSymbol';
import { Check, ChevronDown, ChevronUp, Copy, Layers, Mountain, Sparkles, Swords, Target } from 'lucide-react';

interface DraftPoolStripProps {
  pool: Card[];
  analysis: PoolAnalysis;
  title?: string;
  defaultExpanded?: boolean;
  onInspectCard: (card: Card) => void;
  showExport?: boolean;
}

const CURVE_KEYS: readonly (keyof PoolAnalysis['curveBuckets'])[] = ['0-1', '2', '3', '4', '5', '6+'];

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

function getCardColorAccent(card: Card): string {
  const colors = (card.colors || []).filter((c) => c !== 'C');
  if (isCardLand(card)) return 'border-l-stone-400 dark:border-l-stone-500';
  if (colors.length === 0) return 'border-l-slate-400 dark:border-l-slate-500';
  if (colors.length >= 2) return 'border-l-amber-500';
  switch (colors[0]) {
    case 'W':
      return 'border-l-amber-200 dark:border-l-amber-100';
    case 'U':
      return 'border-l-blue-500';
    case 'B':
      return 'border-l-purple-700 dark:border-l-purple-500';
    case 'R':
      return 'border-l-red-500';
    case 'G':
      return 'border-l-emerald-500';
    default:
      return 'border-l-slate-400';
  }
}

export const DraftPoolStrip: React.FC<DraftPoolStripProps> = ({
  pool,
  analysis,
  title = 'Drafted Pool',
  defaultExpanded = true,
  onInspectCard,
  showExport = false,
}) => {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [copied, setCopied] = useState(false);

  const nonBasicLands = useMemo(
    () => pool.filter(isCardLand).sort((a, b) => a.name.localeCompare(b.name)),
    [pool]
  );

  const handleCopyMTGA = async () => {
    if (pool.length === 0) return;
    try {
      const text = formatPoolForMTGA(pool);
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard may be blocked in insecure contexts
    }
  };

  return (
    <section
      aria-label={title}
      className="rounded-2xl bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden"
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 bg-slate-50/90 dark:bg-[#17181c] border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            aria-expanded={isExpanded}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-900 dark:text-white cursor-pointer hover:text-violet-600 dark:hover:text-violet-400 transition-colors"
          >
            <Layers className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" aria-hidden="true" />
            <span>{title}</span>
            <span className="px-1.5 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-800 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200">
              {analysis.totalCards}
            </span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            )}
          </button>

          {/* Primary Color / Archetype Badge */}
          {analysis.primaryColors.length > 0 && (
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/60 text-[11px] font-semibold text-violet-800 dark:text-violet-300">
              <span className="inline-flex items-center gap-0.5">
                {analysis.primaryColors.map((c) => (
                  <ManaSymbol key={c} symbol={c} size="xs" />
                ))}
              </span>
              <span className="truncate max-w-[180px]">
                {analysis.archetypeName || `Mono-${analysis.primaryColors[0]} Open`}
              </span>
            </div>
          )}

          {/* Counts */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800" title="Creatures">
              <Swords className="w-3 h-3 text-emerald-500" aria-hidden="true" />
              <span className="font-mono font-bold">{analysis.creatures}</span>
              <span className="hidden sm:inline text-slate-500 dark:text-slate-400">Cr</span>
            </span>
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800" title="Non-creature spells">
              <Sparkles className="w-3 h-3 text-sky-500" aria-hidden="true" />
              <span className="font-mono font-bold">{analysis.nonCreatureSpells}</span>
              <span className="hidden sm:inline text-slate-500 dark:text-slate-400">Sp</span>
            </span>
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800" title="Removal / Interaction">
              <Target className="w-3 h-3 text-rose-500" aria-hidden="true" />
              <span className="font-mono font-bold">{analysis.removal}</span>
              <span className="hidden sm:inline text-slate-500 dark:text-slate-400">Rem</span>
            </span>
            {analysis.lands > 0 && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800" title="Non-basic lands">
                <Mountain className="w-3 h-3 text-amber-500" aria-hidden="true" />
                <span className="font-mono font-bold">{analysis.lands}</span>
              </span>
            )}
          </div>
        </div>

        {/* Right: Color distribution + Copy MTGA */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5" aria-label="Color counts in pool">
            {WUBRG_COLORS.filter((c) => analysis.colorCounts[c] > 0).map((c) => (
              <span
                key={c}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200"
              >
                <ManaSymbol symbol={c} size="xs" />
                <span>{analysis.colorCounts[c]}</span>
              </span>
            ))}
          </div>

          {showExport && pool.length > 0 && (
            <button
              type="button"
              onClick={handleCopyMTGA}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-700 dark:hover:bg-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  <span>Copy MTGA</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Curve Columns Body */}
      {isExpanded && (
        <div className="p-2.5 sm:p-3">
          {pool.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-4">
              No cards drafted yet. Your mana curve will build here as you draft.
            </p>
          ) : (
            <div className="overflow-x-auto pb-1">
              <div
                className={`grid gap-2 min-w-[540px] ${
                  nonBasicLands.length > 0 ? 'grid-cols-7' : 'grid-cols-6'
                }`}
              >
                {CURVE_KEYS.map((bucket) => {
                  const items = analysis.curveBuckets[bucket];
                  return (
                    <div
                      key={bucket}
                      className="rounded-xl bg-slate-50/80 dark:bg-[#17181c]/80 border border-slate-200/70 dark:border-slate-800/70 p-1.5 flex flex-col gap-1 min-w-0"
                    >
                      <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-200/70 dark:border-slate-800/70 text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400">
                        <span>CMC {bucket}</span>
                        <span className="text-slate-700 dark:text-slate-200">{items.length}</span>
                      </div>
                      {items.length === 0 ? (
                        <span className="text-[10px] text-slate-400 dark:text-slate-600 text-center py-2">
                          —
                        </span>
                      ) : (
                        items.map((card, idx) => (
                          <button
                            key={`${card.id}_${idx}`}
                            type="button"
                            onClick={() => onInspectCard(card)}
                            title={`${card.name} — tap to inspect`}
                            className={`w-full text-left px-1.5 py-1 rounded-md bg-white dark:bg-[#121316] border border-slate-200/90 dark:border-slate-800 border-l-[3px] ${getCardColorAccent(card)} hover:border-violet-400 dark:hover:border-violet-500 transition-colors cursor-pointer flex items-center justify-between gap-1 min-w-0`}
                          >
                            <span className="flex items-center gap-1 min-w-0">
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${getRarityDotClass(card.rarity)}`}
                                aria-hidden="true"
                              />
                              <span className="text-[11px] font-medium text-slate-800 dark:text-slate-100 truncate">
                                {card.name.includes(' // ') ? card.name.split(' // ')[0] : card.name}
                              </span>
                            </span>
                            <span className="shrink-0 flex items-center gap-0.5">
                              {isCardRemoval(card) && (
                                <Target className="w-2.5 h-2.5 text-rose-500" aria-label="Removal" />
                              )}
                              {!isCardCreature(card) && !isCardRemoval(card) && (
                                <span className="text-[9px] font-mono uppercase text-sky-600 dark:text-sky-400">
                                  S
                                </span>
                              )}
                              {card.mana_cost && (
                                <ManaCostRenderer
                                  manaCost={card.mana_cost.split('//')[0]}
                                  size="xs"
                                  className="hidden xl:inline-flex scale-75 origin-right"
                                />
                              )}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  );
                })}

                {nonBasicLands.length > 0 && (
                  <div className="rounded-xl bg-amber-50/40 dark:bg-amber-950/15 border border-amber-200/60 dark:border-amber-800/40 p-1.5 flex flex-col gap-1 min-w-0">
                    <div className="flex items-center justify-between px-1 pb-1 border-b border-amber-200/60 dark:border-amber-800/40 text-[10px] font-mono font-bold text-amber-700 dark:text-amber-400">
                      <span>Lands</span>
                      <span>{nonBasicLands.length}</span>
                    </div>
                    {nonBasicLands.map((card, idx) => (
                      <button
                        key={`${card.id}_land_${idx}`}
                        type="button"
                        onClick={() => onInspectCard(card)}
                        title={`${card.name} — tap to inspect`}
                        className="w-full text-left px-1.5 py-1 rounded-md bg-white dark:bg-[#121316] border border-amber-200/70 dark:border-amber-800/40 border-l-[3px] border-l-amber-500 hover:border-violet-400 transition-colors cursor-pointer flex items-center gap-1 min-w-0"
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${getRarityDotClass(card.rarity)}`}
                          aria-hidden="true"
                        />
                        <span className="text-[11px] font-medium text-slate-800 dark:text-slate-100 truncate">
                          {card.name.includes(' // ') ? card.name.split(' // ')[0] : card.name}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
