import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Card,
  GradeTier,
  SetInfo,
  SeventeenLandsSetData,
  UserCardEvaluation,
} from '../../types/mtg';
import { is17LandsEligibleForSet } from '../../services/seventeenLands';
import { loadProRatingsForSet } from '../../services/lsvRatings';
import {
  CardBenchmarkInfo,
  DRAFT_NUM_PACKS,
  DRAFT_PACK_SIZE,
  DraftBenchmarkSource,
  DraftPickGrade,
  FullDraftSessionState,
  MidDraftScenario,
  MidDraftStage,
  PackOrderGradeResult,
  RankPackPreset,
  RankThePackDrill,
  createDraftBenchmarkContext,
  createFullDraftSession,
  formatPoolForMTGA,
  generateMidDraftScenario,
  generateRankThePackDrill,
  getBenchmarkLabel,
  gradeDraftPick,
  gradePackOrder,
  resolveMidDraftTarget,
  submitFullDraftPick,
} from '../../services/draftSimulator';
import { DraftCardTile } from './DraftCardTile';
import { DraftPoolStrip } from './DraftPoolStrip';
import { DraftPickReveal, getVerdictStyle } from './DraftPickReveal';
import { RankPackResults } from './RankPackResults';
import { CardImage } from '../UI/CardImage';
import { ManaCostRenderer, ManaSymbol } from '../UI/ManaSymbol';
import { SetSymbol } from '../UI/SetSymbol';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Eye,
  EyeOff,
  Info,
  Layers,
  ListOrdered,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
  Undo2,
  X,
  Zap,
  ZoomIn,
} from 'lucide-react';

export type DraftDrillMode = 'rank' | 'mid' | 'full';

export interface DraftDrillsHubProps {
  cards: Card[];
  currentSet: SetInfo;
  seventeenLandsData?: SeventeenLandsSetData | null;
  userEvaluations: Record<string, UserCardEvaluation>;
  isLoading?: boolean;
  onOpenSetSelector: () => void;
  onCompleteDrill?: (metadata: Record<string, unknown>) => void;
}

interface ZoomedCardState {
  card: Card;
  showStats: boolean;
  benchmark?: CardBenchmarkInfo;
  actionLabel?: string;
  onAction?: () => void;
}

const MODE_TABS: { id: DraftDrillMode; label: string; shortLabel: string; icon: React.ReactNode }[] = [
  { id: 'rank', label: 'Rank the Pack', shortLabel: 'Rank Pack', icon: <ListOrdered className="w-4 h-4 shrink-0" aria-hidden="true" /> },
  { id: 'mid', label: 'Mid-Draft Pick', shortLabel: 'Mid-Draft', icon: <Compass className="w-4 h-4 shrink-0" aria-hidden="true" /> },
  { id: 'full', label: 'Full Bot Draft', shortLabel: 'Full Draft', icon: <Layers className="w-4 h-4 shrink-0" aria-hidden="true" /> },
];

const RANK_PRESETS: { id: RankPackPreset; label: string; desc: string }[] = [
  { id: 'top5', label: 'Top-5 Sprint', desc: 'Pick top 5 from 14' },
  { id: '6', label: '6-Card', desc: 'Rank all 6' },
  { id: '10', label: '10-Card', desc: 'Rank all 10' },
  { id: '14', label: 'Full 14', desc: 'Rank full booster' },
];

const MID_STAGES: { id: MidDraftStage; label: string }[] = [
  { id: 'random', label: 'Random' },
  { id: 'early', label: 'Early P1' },
  { id: 'mid', label: 'Mid P2' },
  { id: 'late', label: 'Late P3' },
  { id: 'custom', label: 'Custom' },
];

function isOutsideDialog(event: React.PointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement): boolean {
  const rect = dialog.getBoundingClientRect();
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  );
}

function getGradeBadgeClasses(grade: GradeTier): string {
  if (grade.startsWith('A')) {
    return 'bg-emerald-600 text-white border-emerald-400/60';
  }
  if (grade.startsWith('B')) {
    return 'bg-teal-600 text-white border-teal-400/60';
  }
  if (grade.startsWith('C')) {
    return 'bg-amber-500 text-slate-950 border-amber-300/60';
  }
  return 'bg-rose-600 text-white border-rose-400/60';
}

function formatBenchmarkValue(bench: CardBenchmarkInfo): string {
  if (!bench.hasRealRating) return 'Unrated';
  if (bench.scale === 'win_rate' && bench.winRate !== undefined) {
    return `${(bench.winRate * 100).toFixed(1)}%`;
  }
  return `${bench.rawScore.toFixed(1)} / 5.0`;
}

function formatIwd(iwd?: number): string {
  if (iwd === undefined || !Number.isFinite(iwd)) return '—';
  const pct = iwd * 100;
  return pct >= 0 ? `+${pct.toFixed(1)}pp` : `${pct.toFixed(1)}pp`;
}

export const DraftDrillsHub: React.FC<DraftDrillsHubProps> = ({
  cards,
  currentSet,
  seventeenLandsData,
  userEvaluations,
  isLoading = false,
  onOpenSetSelector,
  onCompleteDrill,
}) => {
  const baseId = useId();
  const zoomTitleId = `${baseId}-zoom-title`;

  // Shared hub state
  const [mode, setMode] = useState<DraftDrillMode>('rank');
  const [requestedBenchmark, setRequestedBenchmark] = useState<DraftBenchmarkSource>('AUTO');
  const [proRatingsVersion, setProRatingsVersion] = useState(0);
  const [instantPick, setInstantPick] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [zoomed, setZoomed] = useState<ZoomedCardState | null>(null);
  const [zoomFaceIndex, setZoomFaceIndex] = useState(0);

  const tabRefs = useRef<Record<DraftDrillMode, HTMLButtonElement | null>>({
    rank: null,
    mid: null,
    full: null,
  });
  const zoomDialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);
  const trackedIdsRef = useRef<Set<string>>(new Set());

  // Mode 1: Rank the Pack state
  const [rankPreset, setRankPreset] = useState<RankPackPreset>('top5');
  const [rankDrill, setRankDrill] = useState<RankThePackDrill | null>(null);
  const [rankOrderedIds, setRankOrderedIds] = useState<string[]>([]);
  const [rankResult, setRankResult] = useState<PackOrderGradeResult | null>(null);

  // Mode 2: Mid-Draft Pick state
  const [midStage, setMidStage] = useState<MidDraftStage>('mid');
  const [midCustomPack, setMidCustomPack] = useState<number>(2);
  const [midCustomPick, setMidCustomPick] = useState<number>(5);
  const [midScenario, setMidScenario] = useState<MidDraftScenario | null>(null);
  const [midSelectedId, setMidSelectedId] = useState<string | null>(null);
  const [midGrade, setMidGrade] = useState<DraftPickGrade | null>(null);

  // Mode 3: Full 3-Pack Bot Draft state
  const [draftSession, setDraftSession] = useState<FullDraftSessionState | null>(null);
  const [draftSelectedId, setDraftSelectedId] = useState<string | null>(null);
  const [liveFeedback, setLiveFeedback] = useState<boolean>(true);
  const [showLastPickDetail, setShowLastPickDetail] = useState<boolean>(false);
  const [confirmResetDraft, setConfirmResetDraft] = useState<boolean>(false);
  const [draftLogFilter, setDraftLogFilter] = useState<'all' | 'misses' | 'optimal'>('all');
  const [copiedReportPool, setCopiedReportPool] = useState<boolean>(false);

  // Ensure pro creator ratings are fetched for the active set
  useEffect(() => {
    let cancelled = false;
    if (!currentSet?.code) return;
    loadProRatingsForSet(currentSet.code)
      .then(() => {
        if (!cancelled) setProRatingsVersion((v) => v + 1);
      })
      .catch(() => {
        // Ignore offline/unavailable pro rating errors
      });
    return () => {
      cancelled = true;
    };
  }, [currentSet?.code]);

  const is17LandsEligible = useMemo(
    () => is17LandsEligibleForSet(currentSet?.released_at, seventeenLandsData, currentSet?.code, cards),
    [currentSet?.released_at, currentSet?.code, seventeenLandsData, cards]
  );

  const ctx = useMemo(
    () =>
      createDraftBenchmarkContext({
        setCode: currentSet?.code || '',
        cards,
        seventeenLandsData,
        is17LandsEligible,
        userEvaluations,
        requestedSource: requestedBenchmark,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentSet?.code, cards, seventeenLandsData, is17LandsEligible, userEvaluations, requestedBenchmark, proRatingsVersion]
  );

  const hasEnoughCards = ctx.boosterPool.length >= DRAFT_PACK_SIZE;
  const isStaleSetCards =
    cards.length > 0 &&
    Boolean(currentSet?.code) &&
    !cards.some((c) => (c.set || '').toUpperCase() === currentSet.code.toUpperCase());
  const showLoadingState = isStaleSetCards || (isLoading && !hasEnoughCards);

  const trackOnce = useCallback(
    (key: string, metadata: Record<string, unknown>) => {
      if (trackedIdsRef.current.has(key)) return;
      trackedIdsRef.current.add(key);
      onCompleteDrill?.(metadata);
    },
    [onCompleteDrill]
  );

  const announce = useCallback((msg: string) => {
    setStatusMessage(msg);
  }, []);

  // Generators
  const startNewRankDrill = useCallback(
    (presetOverride?: RankPackPreset) => {
      if (!hasEnoughCards) {
        setRankDrill(null);
        return;
      }
      const p = presetOverride ?? rankPreset;
      const drill = generateRankThePackDrill(ctx, p);
      setRankDrill(drill);
      setRankOrderedIds([]);
      setRankResult(null);
    },
    [ctx, hasEnoughCards, rankPreset]
  );

  const startNewMidScenario = useCallback(
    (stageOverride?: MidDraftStage, packOverride?: number, pickOverride?: number) => {
      if (!hasEnoughCards) {
        setMidScenario(null);
        return;
      }
      const st = stageOverride ?? midStage;
      const target = resolveMidDraftTarget(
        st,
        packOverride ?? midCustomPack,
        pickOverride ?? midCustomPick
      );
      const scenario = generateMidDraftScenario(ctx, target.packNumber, target.pickNumber);
      setMidScenario(scenario);
      setMidSelectedId(null);
      setMidGrade(null);
    },
    [ctx, hasEnoughCards, midStage, midCustomPack, midCustomPick]
  );

  const startNewFullDraft = useCallback(() => {
    if (!hasEnoughCards) return;
    const session = createFullDraftSession(ctx);
    setDraftSession(session);
    setDraftSelectedId(null);
    setShowLastPickDetail(false);
    setConfirmResetDraft(false);
    setDraftLogFilter('all');
    setCopiedReportPool(false);
    announce(`Started a new 3-pack ${currentSet.code} draft.`);
  }, [ctx, hasEnoughCards, announce, currentSet.code]);

  // Track the last (setCode | benchmark | boosterPoolSignature) used to generate Rank & Mid drills
  // so set switches and async card/rating loads never leave drills stuck null or stale.
  const prevSetCodeRef = useRef<string>(currentSet?.code || '');
  const lastGenKeyRef = useRef<string>('');
  const poolSig = `${ctx.boosterPool.length}:${ctx.boosterPool[0]?.id ?? ''}:${ctx.boosterPool[ctx.boosterPool.length - 1]?.id ?? ''}`;
  const currentGenKey = `${currentSet?.code || ''}|${ctx.resolvedSource}|${poolSig}`;

  useEffect(() => {
    if (prevSetCodeRef.current !== currentSet?.code) {
      prevSetCodeRef.current = currentSet?.code || '';
      lastGenKeyRef.current = '';
      setRequestedBenchmark('AUTO');
      setRankDrill(null);
      setRankOrderedIds([]);
      setRankResult(null);
      setMidScenario(null);
      setMidSelectedId(null);
      setMidGrade(null);
      setDraftSession(null);
      setDraftSelectedId(null);
      setConfirmResetDraft(false);
      setZoomed(null);
    }
  }, [currentSet?.code]);

  useEffect(() => {
    if (isLoading || isStaleSetCards || !hasEnoughCards) {
      if (!isLoading && !isStaleSetCards) {
        lastGenKeyRef.current = '';
        setRankDrill(null);
        setMidScenario(null);
      }
      return;
    }
    if (lastGenKeyRef.current !== currentGenKey) {
      lastGenKeyRef.current = currentGenKey;
      startNewRankDrill();
      startNewMidScenario();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, isStaleSetCards, hasEnoughCards, currentGenKey]);

  // Sync native <dialog> modal
  useEffect(() => {
    const dialog = zoomDialogRef.current;
    if (!dialog) return;
    if (zoomed) {
      setZoomFaceIndex(0);
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [zoomed]);

  // Keyboard navigation for mode tablist
  const handleSelectMode = (nextMode: DraftDrillMode, focusTab = false) => {
    setMode(nextMode);
    const el = tabRefs.current[nextMode];
    if (el) {
      if (focusTab) el.focus();
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = MODE_TABS.findIndex((t) => t.id === mode);
    if (idx === -1) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % MODE_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + MODE_TABS.length) % MODE_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = MODE_TABS.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      handleSelectMode(MODE_TABS[nextIdx].id, true);
    }
  };

  // ==================== MODE 1 HANDLERS ====================
  const handleToggleRankCard = (cardId: string) => {
    if (!rankDrill || rankResult) return;
    setRankOrderedIds((prev) => {
      if (prev.includes(cardId)) {
        return prev.filter((id) => id !== cardId);
      }
      if (prev.length >= rankDrill.targetRankCount) return prev;
      return [...prev, cardId];
    });
  };

  const handleMoveRanked = (index: number, delta: -1 | 1) => {
    if (rankResult) return;
    setRankOrderedIds((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleSubmitRank = () => {
    if (!rankDrill || rankResult || rankOrderedIds.length < rankDrill.targetRankCount) return;
    const res = gradePackOrder(rankDrill.pack, rankOrderedIds, rankDrill.targetRankCount, ctx);
    setRankResult(res);
    trackOnce(rankDrill.id, {
      mode: 'rank_the_pack',
      set: currentSet.code,
      preset: rankDrill.preset,
      benchmark: ctx.resolvedSource,
      score: res.scorePercent,
      grade: res.letterGrade,
    });
    announce(`Ranked pack graded: ${res.letterGrade}, ${res.scorePercent} percent.`);
  };

  // ==================== MODE 2 HANDLERS ====================
  const commitMidPick = useCallback(
    (cardId: string) => {
      if (!midScenario || midGrade) return;
      const grade = gradeDraftPick(
        midScenario.pack,
        cardId,
        midScenario.pool,
        midScenario.packNumber,
        midScenario.pickNumber,
        ctx,
        midScenario.wheeledCardIds
      );
      setMidGrade(grade);
      setMidSelectedId(cardId);
      trackOnce(midScenario.id, {
        mode: 'mid_draft_pick',
        set: currentSet.code,
        pack: midScenario.packNumber,
        pick: midScenario.pickNumber,
        benchmark: ctx.resolvedSource,
        verdict: grade.verdict,
        score: grade.score,
      });
      announce(`P${grade.packNumber}P${grade.pickNumber} graded: ${grade.verdict}, ${grade.score} out of 100.`);
    },
    [midScenario, midGrade, ctx, trackOnce, currentSet.code, announce]
  );

  const handleMidCardTap = (cardId: string) => {
    if (!midScenario || midGrade) return;
    if (instantPick || midSelectedId === cardId) {
      commitMidPick(cardId);
    } else {
      setMidSelectedId(cardId);
    }
  };

  // ==================== MODE 3 HANDLERS ====================
  const commitFullDraftPick = useCallback(
    (cardId: string) => {
      if (!draftSession || draftSession.isComplete) return;
      const next = submitFullDraftPick(draftSession, cardId, ctx);
      setDraftSession(next);
      setDraftSelectedId(null);
      setShowLastPickDetail(false);
      setConfirmResetDraft(false);

      if (next.isComplete && next.reportCard) {
        trackOnce(next.id, {
          mode: 'full_bot_draft',
          set: currentSet.code,
          benchmark: next.benchmarkSource,
          score: next.reportCard.overallScore,
          grade: next.reportCard.letterGrade,
          archetype: next.reportCard.finalPoolAnalysis.archetypeCode,
        });
        announce(
          `Draft complete! Overall grade ${next.reportCard.letterGrade}, ${next.reportCard.overallScore} out of 100.`
        );
      } else if (next.picks.length > 0) {
        const last = next.picks[next.picks.length - 1];
        if (liveFeedback) {
          announce(`Picked ${last.pickedCard.name}: ${last.verdict}.`);
        }
      }
    },
    [draftSession, ctx, trackOnce, currentSet.code, announce, liveFeedback]
  );

  const handleFullDraftCardTap = (cardId: string) => {
    if (!draftSession || draftSession.isComplete) return;
    if (instantPick || draftSelectedId === cardId) {
      commitFullDraftPick(cardId);
    } else {
      setDraftSelectedId(cardId);
    }
  };

  const handleCopyReportPool = async () => {
    if (!draftSession || draftSession.userPool.length === 0) return;
    try {
      await navigator.clipboard.writeText(formatPoolForMTGA(draftSession.userPool));
      setCopiedReportPool(true);
      announce('Drafted pool copied to clipboard in MTG Arena format.');
      window.setTimeout(() => setCopiedReportPool(false), 2400);
    } catch {
      announce('Could not access clipboard. Please copy from a secure browser context.');
    }
  };

  // Derived helpers
  const rankCardMap = useMemo(() => {
    const map = new Map<string, Card>();
    rankDrill?.pack.forEach((c) => map.set(c.id, c));
    return map;
  }, [rankDrill]);

  const currentDraftPack = draftSession?.activePacks[0]?.cards ?? [];
  const draftWheeledSet = useMemo(
    () => new Set(draftSession?.wheeledCardIds ?? []),
    [draftSession?.wheeledCardIds]
  );
  const midWheeledSet = useMemo(
    () => new Set(midScenario?.wheeledCardIds ?? []),
    [midScenario?.wheeledCardIds]
  );
  const lastDraftPick =
    draftSession && draftSession.picks.length > 0
      ? draftSession.picks[draftSession.picks.length - 1]
      : null;

  const selectedMidCard = midScenario?.pack.find((c) => c.id === midSelectedId) ?? null;
  const selectedDraftCard = currentDraftPack.find((c) => c.id === draftSelectedId) ?? null;

  const filteredDraftPicks = useMemo(() => {
    if (!draftSession) return [];
    if (draftLogFilter === 'misses') {
      return draftSession.picks.filter(
        (p) => !p.isForcedLastPick && (p.verdict === 'Miss' || p.verdict === 'Reach')
      );
    }
    if (draftLogFilter === 'optimal') {
      return draftSession.picks.filter(
        (p) => !p.isForcedLastPick && (p.verdict === 'Optimal Pick' || p.verdict === 'Defensible Pick')
      );
    }
    return draftSession.picks;
  }, [draftSession, draftLogFilter]);

  const rankGridClass =
    rankDrill && rankDrill.pack.length <= 6
      ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'
      : rankDrill && rankDrill.pack.length <= 10
        ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-5'
        : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7';

  // Zoomed DFC face data
  const zoomFaces = zoomed?.card.card_faces;
  const hasBackFace = Boolean(zoomFaces && zoomFaces.length >= 2 && zoomFaces[1].image_uris?.normal);
  const activeZoomFace = hasBackFace && zoomFaces ? zoomFaces[zoomFaceIndex] : null;
  const zoomDisplayImage = activeZoomFace?.image_uris?.normal || undefined;
  const zoomDisplayName = activeZoomFace?.name || zoomed?.card.name || '';
  const zoomDisplayType = activeZoomFace?.type_line || zoomed?.card.type_line || '';
  const zoomDisplayCost = activeZoomFace?.mana_cost || zoomed?.card.mana_cost || '';
  const zoomDisplayText = activeZoomFace?.oracle_text || zoomed?.card.oracle_text || '';
  const zoomDisplayPT =
    activeZoomFace?.power !== undefined && activeZoomFace?.toughness !== undefined
      ? `${activeZoomFace.power}/${activeZoomFace.toughness}`
      : zoomed?.card.power !== undefined && zoomed?.card.toughness !== undefined
        ? `${zoomed.card.power}/${zoomed.card.toughness}`
        : null;

  return (
    <div className="space-y-4">
      {/* Screen-reader live region for grading & clipboard announcements */}
      <div className="sr-only" role="status" aria-live="polite">
        {statusMessage}
      </div>

      {/* Header & Controls Card */}
      <div className="rounded-2xl bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
        <div className="p-3.5 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="flex items-start gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-violet-100 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800/60 shrink-0">
              <SetSymbol
                setCode={currentSet.code}
                iconSvgUri={currentSet.icon_svg_uri}
                size="md"
                className="text-violet-700 dark:text-violet-300"
              />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight font-heading">
                  Draft Drills
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200 uppercase">
                  {currentSet.code}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {currentSet.name}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Practice pack evaluation, mid-draft lane pivots, and full 8-seat 3-pack bot drafts. Ratings stay hidden until you lock in.
              </p>
            </div>
          </div>

          {/* Benchmark Selector */}
          <div className="flex flex-col sm:items-end gap-1 shrink-0">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Grading Benchmark
            </span>
            <div
              role="group"
              aria-label="Grading benchmark"
              className="flex flex-wrap items-center gap-1"
            >
              {ctx.availability.map((avail) => {
                const isActive = ctx.resolvedSource === avail.source;
                return (
                  <button
                    key={avail.source}
                    type="button"
                    disabled={!avail.isAvailable}
                    onClick={() => setRequestedBenchmark(avail.source)}
                    aria-pressed={isActive}
                    title={
                      avail.isAvailable
                        ? `${avail.label} (${avail.ratedCount}/${avail.totalCount} rated)`
                        : avail.reason || `${avail.label} unavailable`
                    }
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap flex items-center gap-1 ${
                      isActive
                        ? 'bg-violet-600 text-white border-violet-600 shadow-2xs cursor-pointer'
                        : avail.isAvailable
                          ? 'bg-slate-50 dark:bg-[#17181c] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-violet-400 cursor-pointer'
                          : 'bg-slate-50/50 dark:bg-[#17181c]/40 text-slate-400 dark:text-slate-600 border-slate-200/60 dark:border-slate-800/60 cursor-not-allowed'
                    }`}
                  >
                    <span>{avail.shortLabel}</span>
                    {avail.ratedCount > 0 && (
                      <span
                        className={`text-[9px] font-mono ${
                          isActive ? 'text-violet-100' : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {avail.ratedCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Single-Row Scrollable Mode Tablist (WAI-ARIA tabs + non-color ::after underline) */}
        <div
          role="tablist"
          aria-label="Draft drill modes"
          onKeyDown={handleTabKeyDown}
          className="draft-mode-tablist flex flex-nowrap items-center gap-1 px-2.5 sm:px-4 bg-slate-50/80 dark:bg-[#17181c]/90 overflow-x-auto no-scrollbar"
        >
          {MODE_TABS.map((tab) => {
            const isSelected = mode === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                id={`${baseId}-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => handleSelectMode(tab.id)}
                className="draft-mode-tab flex-none inline-flex items-center gap-1.5 px-3 sm:px-4 py-3 text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-violet-500"
              >
                {tab.icon}
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">{tab.shortLabel}</span>
                {tab.id === 'full' && draftSession && !draftSession.isComplete && (
                  <span className="px-1.5 py-0.5 rounded-full bg-violet-600/15 dark:bg-violet-500/25 text-violet-700 dark:text-violet-300 text-[10px] font-mono font-bold">
                    P{draftSession.packNumber}P{draftSession.pickNumber}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Honest Heuristic Fallback Banner */}
      {!showLoadingState && hasEnoughCards && ctx.resolvedSource === 'HEURISTIC' && (
        <div className="rounded-xl border border-amber-300/80 dark:border-amber-700/50 bg-amber-50/90 dark:bg-amber-950/25 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            No authentic 17Lands or creator ratings are loaded for <strong className="font-mono">{currentSet.code}</strong> yet.
            Drills are graded with a transparent intrinsic Limited heuristic (rarity, removal, curve, and keywords) — not estimated 17Lands win rates.
            You can also grade at least 10 cards in <strong>Card Grading</strong> to unlock <strong>My Grades</strong>.
          </p>
        </div>
      )}

      {/* Loading or Insufficient Cards State */}
      {showLoadingState ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121316] p-10 text-center space-y-2.5">
          <Loader2 className="w-6 h-6 animate-spin text-violet-600 dark:text-violet-400 mx-auto" aria-hidden="true" />
          <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400">
            Loading {currentSet.name} card pool…
          </p>
        </div>
      ) : !hasEnoughCards ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121316] p-8 sm:p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-500 dark:text-slate-400">
            <AlertCircle className="w-6 h-6" aria-hidden="true" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Not Enough Cards for a Play Booster
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            <strong>{currentSet.name}</strong> ({currentSet.code}) currently has{' '}
            <span className="font-mono font-bold">{ctx.boosterPool.length}</span> non-basic cards loaded.
            Draft Drills requires at least <span className="font-mono font-bold">{DRAFT_PACK_SIZE}</span> cards to build a Play Booster.
          </p>
          <button
            type="button"
            onClick={onOpenSetSelector}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer transition-colors shadow-xs"
          >
            <Layers className="w-4 h-4" aria-hidden="true" />
            <span>Switch to Another Set</span>
          </button>
        </div>
      ) : (
        <>
          {/* ==================== PANEL 1: RANK THE PACK ==================== */}
          <div
            role="tabpanel"
            aria-labelledby={`${baseId}-tab-rank`}
            hidden={mode !== 'rank'}
          >
            <div className="space-y-3.5">
              {/* Controls Strip */}
              <div className="rounded-2xl bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2.5 shadow-2xs">
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Pack size preset">
                  {RANK_PRESETS.map((preset) => {
                    const active = rankPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setRankPreset(preset.id);
                          startNewRankDrill(preset.id);
                        }}
                        title={preset.desc}
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-violet-600 text-white border-violet-600 shadow-2xs'
                            : 'bg-slate-50 dark:bg-[#17181c] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-violet-400'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {rankDrill && !rankResult && (
                    <>
                      <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300 px-2">
                        {rankOrderedIds.length} / {rankDrill.targetRankCount} ranked
                      </span>
                      <button
                        type="button"
                        disabled={rankOrderedIds.length === 0}
                        onClick={() => setRankOrderedIds((prev) => prev.slice(0, -1))}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
                      >
                        <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Undo</span>
                      </button>
                      <button
                        type="button"
                        disabled={rankOrderedIds.length === 0}
                        onClick={() => setRankOrderedIds([])}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Clear</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => startNewRankDrill()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#17181c] text-slate-800 dark:text-slate-100 hover:border-violet-400 cursor-pointer transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>New Pack</span>
                  </button>
                </div>
              </div>

              {/* Active Ranking State */}
              {rankDrill && !rankResult && (
                <>
                  {/* Ordered Strip */}
                  <div className="rounded-2xl bg-slate-50/90 dark:bg-[#17181c] border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {rankDrill.preset === 'top5' ? (
                          <>
                            Tap the <strong>top {rankDrill.targetRankCount}</strong> cards in this {rankDrill.pack.length}-card pack from <strong>strongest (#1)</strong> to <strong>#{rankDrill.targetRankCount}</strong> (P1P1).
                          </>
                        ) : (
                          <>
                            Tap cards in order from <strong>strongest (#1)</strong> to <strong>weakest (#{rankDrill.targetRankCount})</strong>. Tap a ranked card again to remove it.
                          </>
                        )}
                      </p>
                      <button
                        type="button"
                        disabled={rankOrderedIds.length < rankDrill.targetRankCount}
                        onClick={handleSubmitRank}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:bg-slate-300 dark:disabled:bg-slate-800 text-white disabled:text-slate-500 text-xs font-black uppercase tracking-wide cursor-pointer disabled:cursor-not-allowed transition-colors shadow-xs"
                      >
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        <span>
                          Grade Ranking ({rankOrderedIds.length}/{rankDrill.targetRankCount})
                        </span>
                      </button>
                    </div>

                    {rankOrderedIds.length > 0 && (
                      <ol className="flex flex-wrap items-center gap-1.5">
                        {rankOrderedIds.map((id, idx) => {
                          const card = rankCardMap.get(id);
                          if (!card) return null;
                          return (
                            <li
                              key={id}
                              className="inline-flex items-center gap-1 pl-1.5 pr-1 py-1 rounded-lg bg-white dark:bg-[#121316] border border-violet-300 dark:border-violet-700/70 text-xs shadow-2xs"
                            >
                              <span className="font-mono font-black text-[11px] text-violet-700 dark:text-violet-300 min-w-[20px]">
                                #{idx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={() => setZoomed({ card, showStats: false })}
                                className="font-semibold text-slate-800 dark:text-slate-100 hover:text-violet-600 dark:hover:text-violet-400 truncate max-w-[140px] cursor-pointer"
                              >
                                {card.name.includes(' // ') ? card.name.split(' // ')[0] : card.name}
                              </button>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleMoveRanked(idx, -1)}
                                aria-label={`Move ${card.name} up to #${idx}`}
                                className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                              >
                                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === rankOrderedIds.length - 1}
                                onClick={() => handleMoveRanked(idx, 1)}
                                aria-label={`Move ${card.name} down to #${idx + 2}`}
                                className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                              >
                                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleRankCard(id)}
                                aria-label={`Remove ${card.name} from ranking`}
                                className="p-0.5 rounded hover:bg-rose-100 dark:hover:bg-rose-950/50 text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </div>

                  {/* Card Grid */}
                  <div className={`grid gap-2.5 sm:gap-3 ${rankGridClass}`}>
                    {rankDrill.pack.map((card) => {
                      const rankIdx = rankOrderedIds.indexOf(card.id);
                      const rankNumber = rankIdx >= 0 ? rankIdx + 1 : null;
                      const isFull = rankOrderedIds.length >= rankDrill.targetRankCount && rankNumber === null;
                      return (
                        <DraftCardTile
                          key={card.id}
                          card={card}
                          rankNumber={rankNumber}
                          dimmed={isFull}
                          disabled={isFull}
                          ariaLabel={
                            rankNumber !== null
                              ? `Remove ${card.name} from rank #${rankNumber}`
                              : `Rank ${card.name} as #${rankOrderedIds.length + 1}`
                          }
                          onActivate={() => handleToggleRankCard(card.id)}
                          onInspect={() =>
                            setZoomed({
                              card,
                              showStats: false,
                              actionLabel:
                                rankNumber !== null
                                  ? `Remove from #${rankNumber}`
                                  : isFull
                                    ? undefined
                                    : `Rank as #${rankOrderedIds.length + 1}`,
                              onAction:
                                rankNumber !== null || !isFull
                                  ? () => {
                                      handleToggleRankCard(card.id);
                                      setZoomed(null);
                                    }
                                  : undefined,
                            })
                          }
                        />
                      );
                    })}
                  </div>

                  {/* Bottom Submit CTA when full */}
                  {rankOrderedIds.length === rankDrill.targetRankCount && (
                    <div className="flex justify-center pt-1">
                      <button
                        type="button"
                        onClick={handleSubmitRank}
                        className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-black uppercase tracking-wider shadow-lg shadow-violet-600/20 cursor-pointer transition-colors"
                      >
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        <span>Grade My Ranking</span>
                      </button>
                    </div>
                  )}
                </>
              )}

              {/* Graded Results */}
              {rankDrill && rankResult && (
                <RankPackResults
                  result={rankResult}
                  packLength={rankDrill.pack.length}
                  onNextPack={() => startNewRankDrill()}
                  onInspectCard={(card, benchmark) =>
                    setZoomed({ card, showStats: true, benchmark })
                  }
                />
              )}
            </div>
          </div>

          {/* ==================== PANEL 2: MID-DRAFT PICK ==================== */}
          <div
            role="tabpanel"
            aria-labelledby={`${baseId}-tab-mid`}
            hidden={mode !== 'mid'}
          >
            <div className="space-y-3.5">
              {/* Stage Selector Bar */}
              <div className="rounded-2xl bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2.5 shadow-2xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Target draft stage">
                    {MID_STAGES.map((st) => {
                      const active = midStage === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setMidStage(st.id);
                            if (st.id !== 'custom') {
                              startNewMidScenario(st.id);
                            }
                          }}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-violet-600 text-white border-violet-600 shadow-2xs'
                              : 'bg-slate-50 dark:bg-[#17181c] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-violet-400'
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>

                  {midStage === 'custom' && (
                    <div className="flex items-center gap-1.5 pl-1 text-xs">
                      <label className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium">
                        <span>Pack</span>
                        <select
                          value={midCustomPack}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setMidCustomPack(val);
                            startNewMidScenario('custom', val, midCustomPick);
                          }}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#17181c] px-2 py-1 font-mono font-bold text-slate-900 dark:text-white"
                        >
                          {[1, 2, 3].map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium">
                        <span>Pick</span>
                        <select
                          value={midCustomPick}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setMidCustomPick(val);
                            startNewMidScenario('custom', midCustomPack, val);
                          }}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#17181c] px-2 py-1 font-mono font-bold text-slate-900 dark:text-white"
                        >
                          {Array.from({ length: DRAFT_PACK_SIZE - 1 }, (_, i) => i + 1).map((pk) => (
                            <option key={pk} value={pk}>
                              {pk}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={instantPick}
                    onClick={() => setInstantPick((v) => !v)}
                    title="When on, tapping a card immediately locks it in without a confirm click"
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                      instantPick
                        ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-400/60'
                        : 'bg-slate-50 dark:bg-[#17181c] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>1-Tap Pick</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => startNewMidScenario()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#17181c] text-slate-800 dark:text-slate-100 hover:border-violet-400 cursor-pointer transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>New Scenario</span>
                  </button>
                </div>
              </div>

              {midScenario && (
                <>
                  {/* Context Banner */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-1 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-mono font-black">
                        P{midScenario.packNumber}P{midScenario.pickNumber}
                      </span>
                      <span className="text-slate-600 dark:text-slate-300 font-medium">
                        Pack {midScenario.packNumber}, Pick {midScenario.pickNumber} • {midScenario.pack.length} cards remaining
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono text-[11px]">
                        {midScenario.passDirection === 'left' ? (
                          <>
                            <ArrowLeft className="w-3 h-3" aria-hidden="true" /> Pass Left
                          </>
                        ) : (
                          <>
                            Pass Right <ArrowRight className="w-3 h-3" aria-hidden="true" />
                          </>
                        )}
                      </span>
                    </div>
                    {!midGrade && selectedMidCard && !instantPick && (
                      <button
                        type="button"
                        onClick={() => commitMidPick(selectedMidCard.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black uppercase tracking-wide shadow-sm cursor-pointer transition-colors"
                      >
                        <Check className="w-4 h-4" aria-hidden="true" />
                        <span>Lock In: {selectedMidCard.name.split(' // ')[0]}</span>
                      </button>
                    )}
                    {midGrade && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => startNewMidScenario()}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black uppercase tracking-wide shadow-sm cursor-pointer transition-colors"
                        >
                          <span>Next Scenario</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Seat 0 Drafted Pool */}
                  <DraftPoolStrip
                    pool={midScenario.pool}
                    analysis={midScenario.poolAnalysis}
                    title="Your Pool So Far (Simulated Lane)"
                    defaultExpanded={true}
                    onInspectCard={(card) => setZoomed({ card, showStats: false })}
                  />

                  {/* Pack or Reveal */}
                  {!midGrade ? (
                    <div className="space-y-2">
                      <p className="text-xs text-slate-500 dark:text-slate-400 px-1">
                        {instantPick
                          ? 'Tap any card in this pack to lock in your pick.'
                          : 'Tap a card to select it, then tap again or click Lock In.'}
                      </p>
                      <div className="grid gap-2.5 sm:gap-3 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7">
                        {midScenario.pack.map((card) => {
                          const isSelected = midSelectedId === card.id;
                          return (
                            <DraftCardTile
                              key={card.id}
                              card={card}
                              isSelected={isSelected}
                              isWheeled={midWheeledSet.has(card.id)}
                              ariaLabel={
                                instantPick || isSelected
                                  ? `Lock in ${card.name}`
                                  : `Select ${card.name}`
                              }
                              onActivate={() => handleMidCardTap(card.id)}
                              onInspect={() =>
                                setZoomed({
                                  card,
                                  showStats: false,
                                  actionLabel: 'Lock In This Pick',
                                  onAction: () => {
                                    commitMidPick(card.id);
                                    setZoomed(null);
                                  },
                                })
                              }
                            />
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <DraftPickReveal
                      grade={midGrade}
                      onInspectCard={(card, benchmark) =>
                        setZoomed({ card, showStats: true, benchmark })
                      }
                    />
                  )}
                </>
              )}
            </div>
          </div>

          {/* ==================== PANEL 3: FULL 3-PACK BOT DRAFT ==================== */}
          <div
            role="tabpanel"
            aria-labelledby={`${baseId}-tab-full`}
            hidden={mode !== 'full'}
          >
            <div className="space-y-3.5">
              {!draftSession ? (
                /* Launch Card */
                <div className="rounded-2xl bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800 p-6 sm:p-10 text-center space-y-5 shadow-2xs">
                  <div className="w-14 h-14 rounded-2xl bg-violet-100 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800/60 flex items-center justify-center mx-auto text-violet-600 dark:text-violet-300">
                    <Trophy className="w-7 h-7" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5 max-w-lg mx-auto">
                    <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white font-heading">
                      Full 3-Pack Bot Draft — {currentSet.name}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                      Draft 3 Play Boosters (42 picks) at an 8-seat table against 7 bots calibrated to 17Lands ALSA pick order and lane commitment.
                      Packs pass <strong>Left → Right → Left</strong> with real wheeling, and every pick is graded against{' '}
                      <strong>{getBenchmarkLabel(ctx.resolvedSource)}</strong> plus your live color lane, splashability, and curve.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3 text-xs">
                    <button
                      type="button"
                      aria-pressed={liveFeedback}
                      onClick={() => setLiveFeedback((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl font-semibold border cursor-pointer transition-colors ${
                        liveFeedback
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700/60'
                          : 'bg-slate-50 dark:bg-[#17181c] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {liveFeedback ? (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>Live Pick Feedback: {liveFeedback ? 'On' : 'Hidden Until End'}</span>
                    </button>

                    <button
                      type="button"
                      aria-pressed={instantPick}
                      onClick={() => setInstantPick((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl font-semibold border cursor-pointer transition-colors ${
                        instantPick
                          ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-400/60'
                          : 'bg-slate-50 dark:bg-[#17181c] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <Zap className="w-4 h-4" aria-hidden="true" />
                      <span>1-Tap Pick: {instantPick ? 'On' : 'Off (Confirm)'}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={startNewFullDraft}
                    className="inline-flex items-center gap-2 px-7 py-3 rounded-2xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-black uppercase tracking-wider shadow-lg shadow-violet-600/20 cursor-pointer transition-colors"
                  >
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                    <span>Start 3-Pack Draft</span>
                  </button>
                </div>
              ) : !draftSession.isComplete ? (
                /* Active Draft Arena */
                <>
                  <div className="rounded-2xl bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800 p-3 sm:p-3.5 space-y-2.5 shadow-2xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-1 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-mono font-black text-xs">
                          Pack {draftSession.packNumber}/{DRAFT_NUM_PACKS} • Pick {draftSession.pickNumber}/{DRAFT_PACK_SIZE}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-mono text-[11px] font-semibold">
                          {draftSession.passDirection === 'left' ? (
                            <>
                              <ArrowLeft className="w-3 h-3" aria-hidden="true" /> Passing Left
                            </>
                          ) : (
                            <>
                              Passing Right <ArrowRight className="w-3 h-3" aria-hidden="true" />
                            </>
                          )}
                        </span>
                        {draftSession.wheeledCardIds.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-cyan-50 dark:bg-cyan-950/40 border border-cyan-200 dark:border-cyan-800/50 text-cyan-800 dark:text-cyan-300 font-mono text-[11px] font-semibold">
                            <RotateCcw className="w-3 h-3" aria-hidden="true" />
                            Wheeled Pack
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          aria-pressed={liveFeedback}
                          onClick={() => setLiveFeedback((v) => !v)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                            liveFeedback
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700/60'
                              : 'bg-slate-50 dark:bg-[#17181c] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {liveFeedback ? <Eye className="w-3 h-3" aria-hidden="true" /> : <EyeOff className="w-3 h-3" aria-hidden="true" />}
                          <span>Live Feedback</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={instantPick}
                          onClick={() => setInstantPick((v) => !v)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                            instantPick
                              ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-400/60'
                              : 'bg-slate-50 dark:bg-[#17181c] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <Zap className="w-3 h-3" aria-hidden="true" />
                          <span>1-Tap</span>
                        </button>
                        {!confirmResetDraft ? (
                          <button
                            type="button"
                            onClick={() => setConfirmResetDraft(true)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 cursor-pointer transition-colors"
                          >
                            <RefreshCw className="w-3 h-3" aria-hidden="true" />
                            <span>Restart</span>
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={startNewFullDraft}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-600 text-white cursor-pointer hover:bg-rose-500"
                            >
                              Confirm Reset
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmResetDraft(false)}
                              className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Progress bar */}
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-violet-600 transition-[width] duration-200"
                        style={{
                          width: `${Math.round(
                            (draftSession.picks.length / (DRAFT_NUM_PACKS * DRAFT_PACK_SIZE)) * 100
                          )}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Optional Live Feedback Strip */}
                  {liveFeedback && lastDraftPick && !lastDraftPick.isForcedLastPick && (
                    <div className="space-y-2">
                      {(() => {
                        const vs = getVerdictStyle(lastDraftPick.verdict);
                        return (
                          <div className={`rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${vs.bg} ${vs.border}`}>
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold ${vs.badge}`}>
                                {vs.icon}
                                <span>{lastDraftPick.verdict}</span>
                              </span>
                              <span className={`font-medium ${vs.text}`}>
                                Last pick (P{lastDraftPick.packNumber}P{lastDraftPick.pickNumber}):{' '}
                                <strong>{lastDraftPick.pickedCard.name}</strong>
                                {lastDraftPick.chosenRank > 1
                                  ? ` — #${lastDraftPick.chosenRank} of ${lastDraftPick.packSize} (−${lastDraftPick.gapFromBest.toFixed(1)} pts vs. ${lastDraftPick.bestCard.name})`
                                  : ' — #1 pick!'}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setShowLastPickDetail((v) => !v)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/80 dark:bg-[#121316]/80 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-violet-400 cursor-pointer"
                            >
                              <span>{showLastPickDetail ? 'Hide Details' : 'Why?'}</span>
                              <ChevronDown
                                className={`w-3.5 h-3.5 transition-transform ${showLastPickDetail ? 'rotate-180' : ''}`}
                                aria-hidden="true"
                              />
                            </button>
                          </div>
                        );
                      })()}
                      {showLastPickDetail && (
                        <DraftPickReveal
                          grade={lastDraftPick}
                          onInspectCard={(card, benchmark) =>
                            setZoomed({ card, showStats: true, benchmark })
                          }
                        />
                      )}
                    </div>
                  )}

                  {/* Lock-in confirmation bar */}
                  {selectedDraftCard && !instantPick && (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-300 dark:border-violet-700/60 px-3.5 py-2">
                      <span className="text-xs font-semibold text-violet-900 dark:text-violet-200 truncate">
                        Selected: <strong>{selectedDraftCard.name}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => commitFullDraftPick(selectedDraftCard.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black uppercase tracking-wide cursor-pointer transition-colors shrink-0"
                      >
                        <Check className="w-4 h-4" aria-hidden="true" />
                        <span>Draft Card</span>
                      </button>
                    </div>
                  )}

                  {/* Current Pack Grid */}
                  <div className="grid gap-2.5 sm:gap-3 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7">
                    {currentDraftPack.map((card) => {
                      const isSelected = draftSelectedId === card.id;
                      return (
                        <DraftCardTile
                          key={card.id}
                          card={card}
                          isSelected={isSelected}
                          isWheeled={draftWheeledSet.has(card.id)}
                          badgeText="Draft"
                          ariaLabel={
                            instantPick || isSelected
                              ? `Draft ${card.name}`
                              : `Select ${card.name}`
                          }
                          onActivate={() => handleFullDraftCardTap(card.id)}
                          onInspect={() =>
                            setZoomed({
                              card,
                              showStats: false,
                              actionLabel: 'Draft This Card',
                              onAction: () => {
                                commitFullDraftPick(card.id);
                                setZoomed(null);
                              },
                            })
                          }
                        />
                      );
                    })}
                  </div>

                  {/* Live Drafted Pool */}
                  <DraftPoolStrip
                    pool={draftSession.userPool}
                    analysis={draftSession.userPoolAnalysis}
                    title="Your Drafted Pool"
                    defaultExpanded={true}
                    showExport={draftSession.userPool.length > 0}
                    onInspectCard={(card) => setZoomed({ card, showStats: false })}
                  />
                </>
              ) : (
                /* Draft Report Card */
                draftSession.reportCard && (
                  <div className="space-y-4">
                    <div className="rounded-2xl bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
                      <div className="flex items-start sm:items-center gap-4">
                        <div
                          className={`w-18 h-18 rounded-2xl border-2 flex items-center justify-center font-heading font-black text-3xl shadow-md shrink-0 ${getGradeBadgeClasses(draftSession.reportCard.letterGrade)}`}
                        >
                          {draftSession.reportCard.letterGrade}
                        </div>
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-lg font-black text-slate-900 dark:text-white font-heading">
                              Draft Report Card
                            </h3>
                            <span className="font-mono font-black text-base text-violet-700 dark:text-violet-300">
                              {draftSession.reportCard.overallScore} / 100
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400">
                            Graded across {draftSession.reportCard.evaluatedPicks} non-forced picks against{' '}
                            <strong>{draftSession.reportCard.benchmarkLabel}</strong>.
                            {draftSession.reportCard.finalPoolAnalysis.archetypeName && (
                              <>
                                {' '}
                                Primary lane:{' '}
                                <span className="inline-flex items-center gap-0.5 align-middle">
                                  {draftSession.reportCard.finalPoolAnalysis.primaryColors.map((c) => (
                                    <ManaSymbol key={c} symbol={c} size="xs" />
                                  ))}
                                </span>{' '}
                                <strong>{draftSession.reportCard.finalPoolAnalysis.archetypeName}</strong>
                              </>
                            )}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                            <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 font-bold">
                              Optimal: {draftSession.reportCard.optimalCount}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-teal-100 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 font-bold">
                              Defensible: {draftSession.reportCard.defensibleCount}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300">
                              Solid: {draftSession.reportCard.solidCount}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300">
                              Reach: {draftSession.reportCard.reachCount}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300">
                              Miss: {draftSession.reportCard.missCount}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={handleCopyReportPool}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold hover:bg-slate-700 dark:hover:bg-slate-200 cursor-pointer transition-colors"
                        >
                          {copiedReportPool ? (
                            <>
                              <Check className="w-4 h-4" aria-hidden="true" />
                              <span>Copied for MTGA</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4" aria-hidden="true" />
                              <span>Copy Pool for MTGA</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={startNewFullDraft}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black uppercase tracking-wider cursor-pointer transition-colors shadow-xs"
                        >
                          <RefreshCw className="w-4 h-4" aria-hidden="true" />
                          <span>Draft Again</span>
                        </button>
                      </div>
                    </div>

                    {/* Biggest Misses */}
                    {draftSession.reportCard.biggestMisses.length > 0 && (
                      <section className="space-y-2">
                        <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5 px-1">
                          <Sparkles className="w-4 h-4 text-amber-500" aria-hidden="true" />
                          <span>Biggest Decision Points to Review</span>
                        </h4>
                        <div className="space-y-2">
                          {draftSession.reportCard.biggestMisses.map((pick, idx) => {
                            const vs = getVerdictStyle(pick.verdict);
                            return (
                              <details
                                key={pick.overallPick}
                                open={idx === 0}
                                className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121316] overflow-hidden"
                              >
                                <summary className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 cursor-pointer list-none hover:bg-slate-50 dark:hover:bg-[#17181c]">
                                  <div className="flex flex-wrap items-center gap-2 text-xs">
                                    <span className="font-mono font-black text-slate-700 dark:text-slate-200">
                                      P{pick.packNumber}P{pick.pickNumber}
                                    </span>
                                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${vs.badge}`}>
                                      {pick.verdict}
                                    </span>
                                    <span className="text-slate-700 dark:text-slate-200">
                                      Picked <strong>{pick.pickedCard.name}</strong> over{' '}
                                      <strong className="text-emerald-700 dark:text-emerald-400">
                                        {pick.bestCard.name}
                                      </strong>
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2 text-xs font-mono">
                                    <span className="text-rose-600 dark:text-rose-400 font-bold">
                                      −{pick.gapFromBest.toFixed(1)} pts
                                    </span>
                                    <ChevronDown className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
                                  </div>
                                </summary>
                                <div className="p-3 sm:p-4 border-t border-slate-100 dark:border-slate-800/80">
                                  <DraftPickReveal
                                    grade={pick}
                                    onInspectCard={(card, benchmark) =>
                                      setZoomed({ card, showStats: true, benchmark })
                                    }
                                  />
                                </div>
                              </details>
                            );
                          })}
                        </div>
                      </section>
                    )}

                    {/* Final Pool */}
                    <DraftPoolStrip
                      pool={draftSession.userPool}
                      analysis={draftSession.userPoolAnalysis}
                      title="Final Drafted Pool"
                      defaultExpanded={true}
                      showExport={true}
                      onInspectCard={(card) => setZoomed({ card, showStats: false })}
                    />

                    {/* Full 42-Pick Log */}
                    <section className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                        <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                          <Award className="w-4 h-4 text-violet-500" aria-hidden="true" />
                          <span>Full Pick-by-Pick Log</span>
                        </h4>
                        <div className="flex items-center gap-1 text-[11px]" role="group" aria-label="Filter pick log">
                          {(
                            [
                              { id: 'all', label: `All (${draftSession.picks.length})` },
                              {
                                id: 'misses',
                                label: `Reaches & Misses (${draftSession.reportCard.reachCount + draftSession.reportCard.missCount})`,
                              },
                              {
                                id: 'optimal',
                                label: `Optimal/Defensible (${draftSession.reportCard.optimalCount + draftSession.reportCard.defensibleCount})`,
                              },
                            ] as const
                          ).map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              aria-pressed={draftLogFilter === f.id}
                              onClick={() => setDraftLogFilter(f.id)}
                              className={`px-2.5 py-1 rounded-lg font-semibold border cursor-pointer transition-colors ${
                                draftLogFilter === f.id
                                  ? 'bg-violet-600 text-white border-violet-600'
                                  : 'bg-white dark:bg-[#121316] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {filteredDraftPicks.map((pick) => {
                          const vs = getVerdictStyle(pick.verdict);
                          return (
                            <details
                              key={pick.overallPick}
                              className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121316] overflow-hidden"
                            >
                              <summary className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 cursor-pointer list-none hover:bg-slate-50 dark:hover:bg-[#17181c] text-xs">
                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                  <span className="font-mono font-bold text-slate-500 dark:text-slate-400 w-10">
                                    P{pick.packNumber}P{pick.pickNumber}
                                  </span>
                                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${vs.badge}`}>
                                    {pick.isForcedLastPick ? 'Last' : pick.verdict}
                                  </span>
                                  <span className="font-semibold text-slate-900 dark:text-white truncate">
                                    {pick.pickedCard.name}
                                  </span>
                                  {pick.wasWheeled && (
                                    <span className="text-[10px] font-mono text-cyan-600 dark:text-cyan-400">
                                      (wheeled)
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                  {!pick.isForcedLastPick && (
                                    <span>
                                      #{pick.chosenRank}/{pick.packSize} • {pick.score}
                                    </span>
                                  )}
                                  <ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
                                </div>
                              </summary>
                              <div className="p-3 border-t border-slate-100 dark:border-slate-800/80">
                                <DraftPickReveal
                                  grade={pick}
                                  onInspectCard={(card, benchmark) =>
                                    setZoomed({ card, showStats: true, benchmark })
                                  }
                                />
                              </div>
                            </details>
                          );
                        })}
                        {filteredDraftPicks.length === 0 && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6 bg-white dark:bg-[#121316] rounded-xl border border-slate-200 dark:border-slate-800">
                            No picks match this filter.
                          </p>
                        )}
                      </div>
                    </section>
                  </div>
                )
              )}
            </div>
          </div>
        </>
      )}

      {/* Shared Native Modal Dialog for Card Zoom Inspection */}
      <dialog
        ref={zoomDialogRef}
        aria-labelledby={zoomTitleId}
        {...({ closedby: 'any' } as Record<string, string>)}
        onClose={() => {
          if (zoomDialogRef.current) {
            zoomDialogRef.current.returnValue = '';
          }
          setZoomed(null);
        }}
        onPointerDown={(e) => {
          if (!('closedBy' in HTMLDialogElement.prototype) && zoomDialogRef.current) {
            pressedOutsideRef.current = isOutsideDialog(e, zoomDialogRef.current);
          }
        }}
        onPointerUp={(e) => {
          if (!('closedBy' in HTMLDialogElement.prototype) && zoomDialogRef.current) {
            if (pressedOutsideRef.current && isOutsideDialog(e, zoomDialogRef.current)) {
              zoomDialogRef.current.close();
            }
            pressedOutsideRef.current = false;
          }
        }}
        className="m-auto p-0 bg-transparent border-0 max-w-md w-[calc(100%-1rem)] max-h-[94dvh] overflow-visible backdrop:bg-black/80 backdrop:backdrop-blur-xs"
      >
        {zoomed && (
          <div className="w-full max-h-[94dvh] overflow-y-auto bg-white dark:bg-[#17181c] border border-slate-200 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3">
            <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-start gap-2 min-w-0">
                <div className="p-1.5 rounded-xl bg-violet-100 dark:bg-violet-950 text-violet-600 dark:text-violet-300 shrink-0 mt-0.5">
                  <ZoomIn className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 id={zoomTitleId} className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate font-heading">
                    {zoomDisplayName}
                  </h2>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    <span className="uppercase font-bold text-violet-600 dark:text-violet-300">
                      {zoomed.card.set}
                    </span>
                    <span>•</span>
                    <span className="capitalize">{zoomed.card.rarity}</span>
                    {zoomDisplayCost && (
                      <>
                        <span>•</span>
                        <ManaCostRenderer manaCost={zoomDisplayCost.split('//')[0]} size="xs" />
                      </>
                    )}
                    {zoomDisplayPT && (
                      <>
                        <span>•</span>
                        <span className="font-bold text-slate-700 dark:text-slate-200">{zoomDisplayPT}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => zoomDialogRef.current?.close()}
                aria-label="Close card preview"
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0 transition-colors"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="relative mx-auto w-full max-w-[290px] aspect-[5/7] rounded-2xl overflow-hidden shadow-lg bg-slate-900">
              <CardImage
                card={zoomed.card}
                src={zoomDisplayImage}
                alt={zoomDisplayName}
                loading="eager"
                className="w-full h-full"
                imageClassName="w-full h-full object-cover"
              />
            </div>

            {hasBackFace && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setZoomFaceIndex((i) => (i === 0 ? 1 : 0))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-violet-400 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Flip Card</span>
                </button>
              </div>
            )}

            <div className="rounded-xl bg-slate-50 dark:bg-[#121316] border border-slate-200/80 dark:border-slate-800 p-3 space-y-1.5 text-xs">
              <p className="font-semibold text-slate-800 dark:text-slate-100">{zoomDisplayType}</p>
              {zoomDisplayText && (
                <p className="text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                  {zoomDisplayText}
                </p>
              )}
            </div>

            {/* Post-reveal stats ONLY (strictly hidden while picking/ranking) */}
            {zoomed.showStats && zoomed.benchmark && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                <span className="px-2 py-1 rounded-lg bg-violet-100 dark:bg-violet-950/50 text-violet-800 dark:text-violet-300 font-bold">
                  Tier {zoomed.benchmark.tier}
                </span>
                <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold">
                  {zoomed.benchmark.sourceLabel}: {formatBenchmarkValue(zoomed.benchmark)}
                </span>
                {zoomed.benchmark.iwd !== undefined && (
                  <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    IWD {formatIwd(zoomed.benchmark.iwd)}
                  </span>
                )}
                {zoomed.benchmark.alsa !== undefined && (
                  <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    ALSA {zoomed.benchmark.alsa.toFixed(1)}
                  </span>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => zoomDialogRef.current?.close()}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
              >
                Close
              </button>
              {zoomed.actionLabel && zoomed.onAction && (
                <button
                  type="button"
                  onClick={zoomed.onAction}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black uppercase tracking-wide cursor-pointer transition-colors shadow-xs"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{zoomed.actionLabel}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
};
