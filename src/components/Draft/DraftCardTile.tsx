import React from 'react';
import { Card } from '../../types/mtg';
import { CardImage } from '../UI/CardImage';
import { Check, RotateCcw, ZoomIn } from 'lucide-react';

interface DraftCardTileProps {
  card: Card;
  onActivate: () => void;
  onInspect: () => void;
  ariaLabel: string;
  rankNumber?: number | null; // 1-based badge for Rank the Pack
  isSelected?: boolean;
  isWheeled?: boolean;
  disabled?: boolean;
  dimmed?: boolean;
  badgeText?: string;
}

export const DraftCardTile: React.FC<DraftCardTileProps> = ({
  card,
  onActivate,
  onInspect,
  ariaLabel,
  rankNumber = null,
  isSelected = false,
  isWheeled = false,
  disabled = false,
  dimmed = false,
  badgeText,
}) => {
  const isHighlighted = rankNumber !== null || isSelected;

  return (
    <div
      className={`group relative rounded-xl transition-transform duration-150 ${
        isHighlighted ? '-translate-y-0.5' : 'hover:-translate-y-0.5'
      } ${dimmed ? 'opacity-65' : ''}`}
    >
      {/* Primary Card Action Button (sibling of Zoom button — zero nested <button>s) */}
      <button
        type="button"
        disabled={disabled}
        onClick={onActivate}
        aria-label={ariaLabel}
        aria-pressed={isHighlighted}
        className={`relative block w-full aspect-[5/7] rounded-xl overflow-hidden text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 disabled:cursor-default bg-slate-900 border-2 ${
          isHighlighted
            ? 'border-violet-500 ring-2 ring-violet-500/40 shadow-lg shadow-violet-500/20'
            : 'border-slate-300/80 dark:border-slate-700/80 hover:border-violet-400 dark:hover:border-violet-500 shadow-xs'
        }`}
      >
        <CardImage
          card={card}
          alt={card.name}
          loading="lazy"
          className="w-full h-full"
          imageClassName="w-full h-full object-cover"
        />

        {/* Selected subtle tint */}
        {isHighlighted && (
          <div
            className="pointer-events-none absolute inset-0 bg-violet-600/15"
            aria-hidden="true"
          />
        )}

        {/* Rank Number Badge (Rank the Pack) */}
        {rankNumber !== null && (
          <div
            className="pointer-events-none absolute top-1.5 left-1.5 min-w-7 h-7 px-1.5 rounded-full bg-violet-600 text-white border-2 border-white dark:border-slate-900 shadow-md flex items-center justify-center font-mono font-black text-xs"
            aria-hidden="true"
          >
            #{rankNumber}
          </div>
        )}

        {/* Selected Checkmark Badge (Pick modes) */}
        {rankNumber === null && isSelected && (
          <div
            className="pointer-events-none absolute top-1.5 left-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-600 text-white border border-white/80 shadow-md text-[10px] font-bold uppercase tracking-wide"
            aria-hidden="true"
          >
            <Check className="w-3 h-3" />
            <span>{badgeText || 'Pick'}</span>
          </div>
        )}

        {/* Wheeled Badge (Factual table-memory pill, not a rating spoiler) */}
        {isWheeled && (
          <div
            className="pointer-events-none absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-950/85 text-cyan-300 border border-cyan-400/50 text-[10px] font-mono font-bold shadow-xs"
            aria-hidden="true"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            <span>Wheeled</span>
          </div>
        )}
      </button>

      {/* Sibling Zoom Button */}
      <button
        type="button"
        onClick={onInspect}
        aria-label={`Inspect ${card.name}`}
        title={`Inspect ${card.name}`}
        className="absolute top-1.5 right-1.5 z-10 w-8 h-8 rounded-full bg-slate-950/80 hover:bg-violet-600 text-white border border-white/30 shadow-md flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
      >
        <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      {/* Compact caption below card for quick accessibility / slow image load */}
      <div className="mt-1 px-0.5 flex items-center justify-between gap-1 text-[11px] leading-tight">
        <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
          {card.name.includes(' // ') ? card.name.split(' // ')[0] : card.name}
        </span>
        <span className="font-mono text-[10px] uppercase text-slate-400 dark:text-slate-500 shrink-0">
          {card.rarity[0]}
        </span>
      </div>
    </div>
  );
};
