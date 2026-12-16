import {
  Card,
  GradeTier,
  PRO_CREATORS,
  ProCreatorSource,
  SeventeenLandsCardRating,
  SeventeenLandsSetData,
  UserCardEvaluation,
} from '../types/mtg';
import { GRADE_SCORES, scoreToGradeTier, winRateToGradeTier } from './seventeenLands';
import { getProRatingForCard } from './lsvRatings';
import { isBasicLand } from './scryfall';
import { GUILD_ARCHETYPES, getDevelopedArchetypeCodes, getWOTCArchetypesForSet } from './wotcArchetypes';

export type DraftBenchmarkSource = '17L' | 'LSV' | 'LLU' | 'DS' | 'ME' | 'AUTO';
export type SelectableBenchmarkSource = Exclude<DraftBenchmarkSource, 'AUTO'>;
export type ResolvedBenchmarkSource = SelectableBenchmarkSource | 'HEURISTIC';
export type RankPackPreset = 'top5' | '6' | '10' | '14';
export type MidDraftStage = 'random' | 'early' | 'mid' | 'late' | 'custom';
export type PickVerdict = 'Optimal Pick' | 'Defensible Pick' | 'Solid Alternative' | 'Reach' | 'Miss';
export type PassDirection = 'left' | 'right';
export type WubrgColor = 'W' | 'U' | 'B' | 'R' | 'G';

export const WUBRG_COLORS: readonly WubrgColor[] = ['W', 'U', 'B', 'R', 'G'] as const;
export const DRAFT_NUM_SEATS = 8;
export const DRAFT_NUM_PACKS = 3;
export const DRAFT_PACK_SIZE = 14;
export const MIN_BENCHMARK_COVERAGE = 10;

export type ProRatingResolver = (
  card: Card,
  source: ProCreatorSource,
  setCode: string
) => { score: number; grade: GradeTier; isEstimated?: boolean } | null;

export interface BenchmarkAvailability {
  source: SelectableBenchmarkSource;
  label: string;
  shortLabel: string;
  ratedCount: number;
  totalCount: number;
  isAvailable: boolean;
  reason?: string;
}

export interface CardBenchmarkInfo {
  normalizedScore: number; // 0-100 scale used by contextual pick scoring
  rawScore: number; // Win rate (0-1), 0-5 grade score, or 0-100 heuristic score
  scale: 'win_rate' | 'grade_5' | 'heuristic';
  winRate?: number; // Authentic 17Lands GIH WR as 0-1 float (only when eligible)
  alsa?: number; // Authentic 17Lands ALSA (only when eligible)
  iwd?: number; // Authentic 17Lands IWD as 0-1 float (only when eligible)
  gameCount?: number;
  tier: GradeTier;
  source: ResolvedBenchmarkSource;
  sourceLabel: string;
  hasRealRating: boolean;
  nearTieDeadzone: number;
}

export interface DraftContextOptions {
  setCode: string;
  cards: Card[];
  seventeenLandsData?: SeventeenLandsSetData | null;
  is17LandsEligible: boolean;
  userEvaluations?: Record<string, UserCardEvaluation>;
  requestedSource?: DraftBenchmarkSource;
  proRatingResolver?: ProRatingResolver;
}

export interface DraftBenchmarkContext {
  setCode: string;
  cards: Card[];
  boosterPool: Card[];
  seventeenLandsData?: SeventeenLandsSetData | null;
  is17LandsEligible: boolean;
  userEvaluations: Record<string, UserCardEvaluation>;
  requestedSource: DraftBenchmarkSource;
  resolvedSource: ResolvedBenchmarkSource;
  availability: BenchmarkAvailability[];
  landsExact: Record<string, SeventeenLandsCardRating>;
  landsIndex: Map<string, SeventeenLandsCardRating>;
  developedArchetypes: Set<string>;
  archetypeLabels: Record<string, string>;
  benchmarkCache: Map<string, CardBenchmarkInfo>;
  proRatingResolver?: ProRatingResolver;
}

export interface ParsedManaPips {
  pips: Record<WubrgColor, number>;
  hybridTokens: WubrgColor[][];
  hasX: boolean;
  totalColoredPips: number;
}

export interface PoolAnalysis {
  totalCards: number;
  nonLandCount: number;
  creatures: number;
  nonCreatureSpells: number;
  lands: number;
  removal: number;
  twoDrops: number; // CMC 1-2 non-lands
  threeDrops: number;
  fivePlus: number;
  colorCounts: Record<WubrgColor, number>; // Raw card count per color
  colorWeights: Record<WubrgColor, number>; // Quality + pip weighted affinity
  fixingLands: number;
  fixingColors: Record<WubrgColor, number>;
  primaryColors: WubrgColor[];
  archetypeCode: string | null;
  archetypeName: string | null;
  curveBuckets: Record<'0-1' | '2' | '3' | '4' | '5' | '6+', Card[]>;
}

export interface ContextualPickBreakdown {
  basePower: number;
  colorFit: number;
  splashBonus: number;
  curveNeed: number;
  roleNeed: number;
  total: number;
  reasons: string[];
}

export interface ScoredPackCard {
  card: Card;
  rank: number; // 1-based rank in this pack
  benchmark: CardBenchmarkInfo;
  breakdown: ContextualPickBreakdown;
  gapFromBest: number;
  isWheeled?: boolean;
}

export interface RankThePackDrill {
  id: string;
  preset: RankPackPreset;
  pack: Card[];
  targetRankCount: number;
  benchmarkSource: ResolvedBenchmarkSource;
  ratedInPack: number;
}

export interface PackOrderCardDiff {
  card: Card;
  benchmarkRank: number; // 1-based true rank
  userRank: number | null; // 1-based user rank (null if left unranked in Top-5 Sprint)
  /** Positive means user ranked it higher than benchmark; negative means lower. */
  rankDiff: number | null;
  benchmark: CardBenchmarkInfo;
  isExact: boolean;
  isNearTie: boolean;
  isInTrueTopK: boolean;
  isInUserTopK: boolean;
}

export interface PackOrderGradeResult {
  scorePercent: number;
  letterGrade: GradeTier;
  pairwiseAccuracy: number; // 0-100
  concordantPairs: number;
  totalPairs: number;
  nearTiesForgiven: number;
  hitFirstPick: boolean;
  top3Hits: number;
  topKOverlap: number;
  targetRankCount: number;
  benchmarkSource: ResolvedBenchmarkSource;
  benchmarkLabel: string;
  rows: PackOrderCardDiff[];
}

export interface MidDraftScenario {
  id: string;
  packNumber: number;
  pickNumber: number;
  passDirection: PassDirection;
  pool: Card[];
  poolAnalysis: PoolAnalysis;
  pack: Card[];
  wheeledCardIds: string[];
  benchmarkSource: ResolvedBenchmarkSource;
}

export interface DraftPickGrade {
  packNumber: number;
  pickNumber: number;
  overallPick: number;
  pickedCard: Card;
  bestCard: Card;
  chosenRank: number;
  packSize: number;
  gapFromBest: number;
  score: number; // 0-100
  verdict: PickVerdict;
  isForcedLastPick: boolean;
  wasWheeled: boolean;
  poolSnapshotSize: number;
  archetypeAtPick: string | null;
  scoredPack: ScoredPackCard[];
}

export interface DraftPack {
  packId: string;
  originSeat: number;
  cards: Card[];
}

export interface DraftBotState {
  seatIndex: number;
  pool: Card[];
  colorAffinity: Record<WubrgColor, number>;
  /** Extra pick weight toward rares/mythics (simulates ~25–30% Arena rare-drafters at a real table). */
  rareDraftBias?: number;
  /** Optional skill/sharpness weight (0–1) blending GIH WR alongside 17Lands ALSA. */
  wrWeight?: number;
}

export interface FullDraftReportCard {
  overallScore: number; // 0-100 average across non-forced picks
  letterGrade: GradeTier;
  totalPicks: number;
  evaluatedPicks: number;
  optimalCount: number;
  defensibleCount: number;
  solidCount: number;
  reachCount: number;
  missCount: number;
  biggestMisses: DraftPickGrade[];
  bestPicks: DraftPickGrade[];
  finalPoolAnalysis: PoolAnalysis;
  benchmarkSource: ResolvedBenchmarkSource;
  benchmarkLabel: string;
}

export interface FullDraftSessionState {
  id: string;
  setCode: string;
  packNumber: number; // 1..3
  pickNumber: number; // 1..14
  passDirection: PassDirection;
  activePacks: DraftPack[]; // Index = seat currently holding the pack (0 = user)
  seenCardIdsByOrigin: Record<number, string[]>;
  wheeledCardIds: string[]; // Card IDs in Seat 0's current pack that Seat 0 already saw earlier this round
  userPool: Card[];
  userPoolAnalysis: PoolAnalysis;
  bots: DraftBotState[];
  picks: DraftPickGrade[];
  isComplete: boolean;
  benchmarkSource: ResolvedBenchmarkSource;
  reportCard?: FullDraftReportCard;
}

const EVASIVE_OR_HIGH_VALUE_KEYWORDS = new Set([
  'flying',
  'menace',
  'first strike',
  'double strike',
  'deathtouch',
  'trample',
  'lifelink',
  'vigilance',
  'ward',
  'haste',
  'flash',
]);

const RARITY_ORDER: Record<string, number> = {
  mythic: 0,
  rare: 1,
  special: 2,
  bonus: 3,
  uncommon: 4,
  common: 5,
};

const SOURCE_LABELS: Record<ResolvedBenchmarkSource, string> = {
  '17L': '17Lands GIH WR',
  LSV: 'LSV (Limited Resources)',
  LLU: 'Limited Level Ups',
  DS: 'Draftsim',
  ME: 'My Grades',
  HEURISTIC: 'Intrinsic Heuristic (Unrated)',
};

const SOURCE_SHORT_LABELS: Record<ResolvedBenchmarkSource, string> = {
  '17L': '17Lands',
  LSV: 'LSV',
  LLU: 'LLU',
  DS: 'Draftsim',
  ME: 'My Grades',
  HEURISTIC: 'Heuristic',
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function makeId(prefix: string, rng: () => number): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.floor(rng() * 1e9).toString(36)}`;
}

function normalizeName(name: string): string {
  return (name || '').toLowerCase().replace(/['’".,\-]/g, '').trim();
}

function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function sortPackForDisplay(cards: Card[], rng: () => number): Card[] {
  // Group by rarity (with the common land slot at the back, matching real Play Boosters),
  // shuffling within each rarity so win rate / ALSA order is never leaked before picking.
  const shuffled = shuffleWithRng(cards, rng);
  return shuffled.sort((a, b) => {
    const ra = a.rarity === 'common' && isCardLand(a) ? 8 : (RARITY_ORDER[a.rarity] ?? 9);
    const rb = b.rarity === 'common' && isCardLand(b) ? 8 : (RARITY_ORDER[b.rarity] ?? 9);
    return ra - rb;
  });
}

function isWubrg(color: string): color is WubrgColor {
  return color === 'W' || color === 'U' || color === 'B' || color === 'R' || color === 'G';
}

function getCardWubrgColors(card: Card): WubrgColor[] {
  const raw = card.card_faces?.[0]?.colors || card.colors || [];
  return raw.filter(isWubrg);
}

export function isCardLand(card: Card): boolean {
  // Check front face so spell//land MDFCs (e.g. Instant // Land) are collated as spells, not lands.
  const frontType = (
    card.card_faces?.[0]?.type_line ||
    (card.type_line || '').split('//')[0] ||
    ''
  ).toLowerCase();
  if (frontType.trim()) return frontType.includes('land');
  return Boolean(card.is_land);
}

export function isCardCreature(card: Card): boolean {
  if (typeof card.is_creature === 'boolean') return card.is_creature;
  const frontType = (card.card_faces?.[0]?.type_line || card.type_line || '').toLowerCase();
  return frontType.includes('creature');
}

export function isCardRemoval(card: Card): boolean {
  if (typeof card.is_removal === 'boolean') return card.is_removal;
  const text = (card.oracle_text || card.card_faces?.map((f) => f.oracle_text || '').join(' ') || '').toLowerCase();
  return (
    /destroy target (creature|nonland|permanent|artifact or creature|planeswalker)/.test(text) ||
    /exile target (creature|nonland|permanent|planeswalker)/.test(text) ||
    /deals? \d+ damage to (any target|target creature)/.test(text) ||
    /target creature gets -\d+\/-\d+/.test(text)
  );
}

export function getPassDirection(packNumber: number): PassDirection {
  return packNumber % 2 === 1 ? 'left' : 'right';
}

export function getBenchmarkLabel(source: ResolvedBenchmarkSource, short = false): string {
  return short ? SOURCE_SHORT_LABELS[source] : SOURCE_LABELS[source];
}

export function percentToLetterGrade(pct: number): GradeTier {
  if (pct >= 96) return 'A+';
  if (pct >= 92) return 'A';
  if (pct >= 88) return 'A-';
  if (pct >= 84) return 'B+';
  if (pct >= 79) return 'B';
  if (pct >= 74) return 'B-';
  if (pct >= 68) return 'C+';
  if (pct >= 62) return 'C';
  if (pct >= 55) return 'C-';
  if (pct >= 45) return 'D';
  return 'F';
}

export function normalizeWinRate(raw: number): number {
  return raw > 1 ? raw / 100 : raw;
}

export function winRateToNormalizedScore(winRate: number): number {
  const wr = normalizeWinRate(winRate);
  // 44% -> 10, 54% -> 51, 60% -> 75.6, 64% -> 92, 66%+ -> 100
  return round1(clamp(10 + (wr - 0.44) * 410, 0, 100));
}

export function parseManaPips(card: Card): ParsedManaPips {
  const pips: Record<WubrgColor, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  const hybridTokens: WubrgColor[][] = [];
  let hasX = false;
  let totalColoredPips = 0;

  // Use front face mana cost for DFCs/adventures; for split cards with "//", use the full string or front
  const rawCost = card.card_faces?.[0]?.mana_cost || (card.mana_cost ? card.mana_cost.split('//')[0] : '');
  const tokens = rawCost.match(/\{([^}]+)\}/g) || [];

  for (const token of tokens) {
    const inner = token.slice(1, -1).toUpperCase().trim();
    if (!inner || /^\d+$/.test(inner) || inner === 'C' || inner === 'S') continue;
    if (inner === 'X' || inner === 'Y' || inner === 'Z') {
      hasX = true;
      continue;
    }
    if (inner.includes('/')) {
      const parts = inner.split('/').filter(isWubrg);
      if (parts.length >= 2) {
        hybridTokens.push(parts);
        totalColoredPips += 1;
      } else if (parts.length === 1) {
        // Phyrexian or twobrid like {2/W} or {W/P}
        pips[parts[0]] += 1;
        totalColoredPips += 1;
      }
      continue;
    }
    if (isWubrg(inner)) {
      pips[inner] += 1;
      totalColoredPips += 1;
    }
  }

  return { pips, hybridTokens, hasX, totalColoredPips };
}

export function getCardFixingColors(card: Card): WubrgColor[] {
  const text = (card.oracle_text || card.card_faces?.map((f) => f.oracle_text || '').join(' ') || '').toLowerCase();
  if (!text) return [];
  const land = isCardLand(card);
  if (!land && !card.type_line?.toLowerCase().includes('artifact') && !isCardCreature(card)) {
    return [];
  }

  if (
    text.includes('one mana of any color') ||
    text.includes('mana of any one color') ||
    text.includes('search your library for a basic land') ||
    text.includes('mana of the chosen color') ||
    text.includes('mana of any color in')
  ) {
    return [...WUBRG_COLORS];
  }

  if (!land) {
    // Only treat non-lands as fixing if they explicitly mention adding multiple distinct colors
    const produced = new Set<WubrgColor>();
    for (const c of WUBRG_COLORS) {
      if (new RegExp(`add[^.]*\\{${c.toLowerCase()}\\}`).test(text)) {
        produced.add(c);
      }
    }
    return produced.size >= 2 ? Array.from(produced) : [];
  }

  const produced = new Set<WubrgColor>();
  for (const c of WUBRG_COLORS) {
    if (new RegExp(`add[^.]*\\{${c.toLowerCase()}\\}`).test(text)) {
      produced.add(c);
    }
  }
  // Check basic land subtypes on dual/surveil/fetch lands
  const typeLower = (card.type_line || '').toLowerCase();
  if (typeLower.includes('plains')) produced.add('W');
  if (typeLower.includes('island')) produced.add('U');
  if (typeLower.includes('swamp')) produced.add('B');
  if (typeLower.includes('mountain')) produced.add('R');
  if (typeLower.includes('forest')) produced.add('G');

  // Search for specific basic land types
  if (text.includes('plains card')) produced.add('W');
  if (text.includes('island card')) produced.add('U');
  if (text.includes('swamp card')) produced.add('B');
  if (text.includes('mountain card')) produced.add('R');
  if (text.includes('forest card')) produced.add('G');

  return Array.from(produced);
}

function buildBoosterPool(cards: Card[]): Card[] {
  const byName = new Map<string, Card>();
  for (const card of cards) {
    if (!card || !card.name || isBasicLand(card)) continue;
    const key = card.name.trim().toLowerCase();
    const existing = byName.get(key);
    if (!existing) {
      byName.set(key, card);
      continue;
    }
    if (card.booster !== false && existing.booster === false) {
      byName.set(key, card);
    } else if (!card.promo && existing.promo) {
      byName.set(key, card);
    }
  }
  const deduped = Array.from(byName.values());
  const boosterOnly = deduped.filter((c) => c.booster !== false);
  // Upcoming/preview sets sometimes leave booster === false before release; fall back cleanly.
  return boosterOnly.length >= DRAFT_PACK_SIZE ? boosterOnly : deduped;
}

function buildLandsLookup(
  landsData?: SeventeenLandsSetData | null,
  is17LandsEligible = false
): { exact: Record<string, SeventeenLandsCardRating>; index: Map<string, SeventeenLandsCardRating> } {
  const exact: Record<string, SeventeenLandsCardRating> = {};
  const index = new Map<string, SeventeenLandsCardRating>();
  if (!is17LandsEligible || !landsData?.cards) {
    return { exact, index };
  }

  for (const [key, rating] of Object.entries(landsData.cards)) {
    if (!rating || typeof rating.win_rate !== 'number' || !Number.isFinite(rating.win_rate)) continue;
    if ((rating.game_count || 0) <= 0) continue;
    exact[key] = rating;
    const normKey = normalizeName(key);
    if (normKey && !index.has(normKey)) index.set(normKey, rating);
    if (key.includes(' // ')) {
      const frontNorm = normalizeName(key.split(' // ')[0]);
      if (frontNorm && !index.has(frontNorm)) index.set(frontNorm, rating);
    }
  }

  return { exact, index };
}

function lookupStrict17Lands(
  card: Card,
  exact: Record<string, SeventeenLandsCardRating>,
  index: Map<string, SeventeenLandsCardRating>
): SeventeenLandsCardRating | null {
  if (exact[card.name]) return exact[card.name];
  if (card.name.includes(' // ')) {
    const front = card.name.split(' // ')[0].trim();
    if (exact[front]) return exact[front];
    const frontNorm = normalizeName(front);
    if (index.has(frontNorm)) return index.get(frontNorm)!;
  }
  const norm = normalizeName(card.name);
  if (index.has(norm)) return index.get(norm)!;
  return null;
}

function lookupUserEvaluation(
  card: Card,
  setCode: string,
  evaluations: Record<string, UserCardEvaluation>
): UserCardEvaluation | null {
  const nameLower = card.name.trim().toLowerCase();
  const keys = [
    `${setCode.toLowerCase()}_${nameLower}`,
    `${(card.set || '').toLowerCase()}_${nameLower}`,
    card.id,
  ];
  for (const key of keys) {
    const found = evaluations[key];
    if (found && found.userGrade && found.userGrade !== 'N/A') {
      return found;
    }
  }
  return null;
}

function computeHeuristicInfo(card: Card): CardBenchmarkInfo {
  const rarityBase: Record<string, number> = {
    mythic: 3.55,
    rare: 3.15,
    special: 2.95,
    bonus: 2.95,
    uncommon: 2.6,
    common: 2.1,
  };
  let score = rarityBase[card.rarity] ?? 2.1;

  const land = isCardLand(card);
  const creature = isCardCreature(card);
  const removal = isCardRemoval(card);

  if (land) {
    const fixing = getCardFixingColors(card);
    score = fixing.length >= 2 ? 2.65 : 1.75;
  } else {
    if (removal) score += 0.65;
    if (card.is_card_draw) score += 0.3;
    if (creature && card.cmc >= 2 && card.cmc <= 4) score += 0.25;
    if (card.is_instant_speed && !creature) score += 0.12;
    const kwHits = (card.keywords || []).filter((kw) =>
      EVASIVE_OR_HIGH_VALUE_KEYWORDS.has(kw.toLowerCase())
    ).length;
    score += Math.min(0.45, kwHits * 0.18);
    if (card.cmc >= 7 && card.rarity === 'common') score -= 0.3;
    // Slight power/toughness efficiency boost for on-rate creatures
    const p = Number(card.power);
    const t = Number(card.toughness);
    if (creature && Number.isFinite(p) && Number.isFinite(t) && card.cmc > 0) {
      const ratio = (p + t) / (card.cmc * 2);
      if (ratio >= 1.15) score += 0.2;
      else if (ratio <= 0.65) score -= 0.15;
    }
  }

  const clamped5 = clamp(score, 0.9, 4.4);
  const normalized = round1((clamped5 / 5.0) * 100);
  return {
    normalizedScore: normalized,
    rawScore: normalized,
    scale: 'heuristic',
    tier: scoreToGradeTier(clamped5),
    source: 'HEURISTIC',
    sourceLabel: SOURCE_LABELS.HEURISTIC,
    hasRealRating: false,
    nearTieDeadzone: 2.0,
  };
}

export function createDraftBenchmarkContext(options: DraftContextOptions): DraftBenchmarkContext {
  const setUpper = (options.setCode || '').toUpperCase().trim();
  const boosterPool = buildBoosterPool(options.cards || []);
  const userEvaluations = options.userEvaluations || {};
  const { exact: landsExact, index: landsIndex } = buildLandsLookup(
    options.seventeenLandsData,
    options.is17LandsEligible
  );
  const requestedSource: DraftBenchmarkSource = options.requestedSource || 'AUTO';

  const lookupPro = (card: Card, src: ProCreatorSource) => {
    const res = options.proRatingResolver
      ? options.proRatingResolver(card, src, setUpper)
      : getProRatingForCard(card, src, setUpper);
    if (!res || res.isEstimated || res.grade === 'N/A') return null;
    return res;
  };

  const totalCount = boosterPool.length;
  const count17L = options.is17LandsEligible
    ? boosterPool.filter((c) => lookupStrict17Lands(c, landsExact, landsIndex) !== null).length
    : 0;
  const countLsv = boosterPool.filter((c) => lookupPro(c, 'LSV') !== null).length;
  const countLlu = boosterPool.filter((c) => lookupPro(c, 'LLU') !== null).length;
  const countDs = boosterPool.filter((c) => lookupPro(c, 'DS') !== null).length;
  const countMe = boosterPool.filter((c) => lookupUserEvaluation(c, setUpper, userEvaluations) !== null).length;

  const minNeeded = Math.min(MIN_BENCHMARK_COVERAGE, Math.max(4, Math.floor(totalCount * 0.5)));

  const availability: BenchmarkAvailability[] = [
    {
      source: '17L',
      label: SOURCE_LABELS['17L'],
      shortLabel: SOURCE_SHORT_LABELS['17L'],
      ratedCount: count17L,
      totalCount,
      isAvailable: options.is17LandsEligible && count17L >= minNeeded,
      reason: !options.is17LandsEligible
        ? '17Lands telemetry not yet eligible for this set'
        : count17L < minNeeded
          ? `Only ${count17L} cards have 17Lands data`
          : undefined,
    },
    {
      source: 'LSV',
      label: PRO_CREATORS.LSV.name,
      shortLabel: 'LSV',
      ratedCount: countLsv,
      totalCount,
      isAvailable: countLsv >= minNeeded,
      reason: countLsv < minNeeded ? `Only ${countLsv} LSV ratings loaded` : undefined,
    },
    {
      source: 'LLU',
      label: PRO_CREATORS.LLU.name,
      shortLabel: 'LLU',
      ratedCount: countLlu,
      totalCount,
      isAvailable: countLlu >= minNeeded,
      reason: countLlu < minNeeded ? `Only ${countLlu} LLU ratings loaded` : undefined,
    },
    {
      source: 'DS',
      label: PRO_CREATORS.DS.name,
      shortLabel: 'Draftsim',
      ratedCount: countDs,
      totalCount,
      isAvailable: countDs >= minNeeded,
      reason: countDs < minNeeded ? `Only ${countDs} Draftsim ratings loaded` : undefined,
    },
    {
      source: 'ME',
      label: SOURCE_LABELS.ME,
      shortLabel: 'My Grades',
      ratedCount: countMe,
      totalCount,
      isAvailable: countMe >= minNeeded,
      reason: countMe < minNeeded ? `Grade at least ${minNeeded} cards (${countMe} so far)` : undefined,
    },
  ];

  let resolvedSource: ResolvedBenchmarkSource = 'HEURISTIC';
  if (requestedSource !== 'AUTO') {
    const req = availability.find((a) => a.source === requestedSource);
    if (req?.isAvailable) {
      resolvedSource = req.source;
    } else {
      const firstAvail = availability.find((a) => a.isAvailable);
      resolvedSource = firstAvail ? firstAvail.source : 'HEURISTIC';
    }
  } else {
    const firstAvail = availability.find((a) => a.isAvailable);
    resolvedSource = firstAvail ? firstAvail.source : 'HEURISTIC';
  }

  const developedArchetypes = getDevelopedArchetypeCodes(setUpper, boosterPool);
  const archetypeLabels: Record<string, string> = {};
  for (const guild of GUILD_ARCHETYPES) {
    archetypeLabels[guild.code] = guild.name;
  }
  try {
    const wotc = getWOTCArchetypesForSet(setUpper, boosterPool);
    for (const arch of wotc) {
      archetypeLabels[arch.code] = arch.guildName && arch.name && arch.name !== arch.guildName
        ? `${arch.guildName} — ${arch.name}`
        : arch.name || arch.guildName || archetypeLabels[arch.code] || arch.code;
    }
  } catch {
    // Keep default guild names if synthesis throws
  }

  return {
    setCode: setUpper,
    cards: options.cards || [],
    boosterPool,
    seventeenLandsData: options.seventeenLandsData,
    is17LandsEligible: options.is17LandsEligible,
    userEvaluations,
    requestedSource,
    resolvedSource,
    availability,
    landsExact,
    landsIndex,
    developedArchetypes,
    archetypeLabels,
    benchmarkCache: new Map<string, CardBenchmarkInfo>(),
    proRatingResolver: options.proRatingResolver,
  };
}

export function getCardBenchmarkInfo(card: Card, ctx: DraftBenchmarkContext): CardBenchmarkInfo {
  const cached = ctx.benchmarkCache.get(card.id);
  if (cached) return cached;

  let info: CardBenchmarkInfo | null = null;
  const src = ctx.resolvedSource;
  const strictLands = ctx.is17LandsEligible
    ? lookupStrict17Lands(card, ctx.landsExact, ctx.landsIndex)
    : null;
  const authenticAlsa =
    strictLands && typeof strictLands.avg_seen === 'number' && strictLands.avg_seen > 0
      ? strictLands.avg_seen
      : undefined;

  if (src === '17L' && strictLands) {
    const wr = normalizeWinRate(strictLands.win_rate);
    const tier =
      strictLands.tier_grade && strictLands.tier_grade !== 'N/A' && strictLands.tier_grade in GRADE_SCORES
        ? (strictLands.tier_grade as GradeTier)
        : winRateToGradeTier(wr);
    info = {
      normalizedScore: winRateToNormalizedScore(wr),
      rawScore: wr,
      scale: 'win_rate',
      winRate: wr,
      alsa: authenticAlsa,
      iwd: typeof strictLands.iwd === 'number' ? normalizeWinRate(strictLands.iwd) : undefined,
      gameCount: strictLands.game_count,
      tier,
      source: '17L',
      sourceLabel: SOURCE_LABELS['17L'],
      hasRealRating: true,
      nearTieDeadzone: 0.01, // 1.0% GIH WR
    };
  } else if (src === 'LSV' || src === 'LLU' || src === 'DS') {
    const rating = ctx.proRatingResolver
      ? ctx.proRatingResolver(card, src, ctx.setCode)
      : getProRatingForCard(card, src, ctx.setCode);
    if (rating && !rating.isEstimated && rating.grade !== 'N/A') {
      const score5 = clamp(
        typeof rating.score === 'number' && Number.isFinite(rating.score)
          ? rating.score
          : GRADE_SCORES[rating.grade] ?? 2.5,
        0,
        5
      );
      info = {
        normalizedScore: round1((score5 / 5) * 100),
        rawScore: score5,
        scale: 'grade_5',
        alsa: authenticAlsa, // Only set when 17Lands is genuinely eligible for bot pacing
        tier: rating.grade || scoreToGradeTier(score5),
        source: src,
        sourceLabel: SOURCE_LABELS[src],
        hasRealRating: true,
        nearTieDeadzone: 0.15,
      };
    }
  } else if (src === 'ME') {
    const ev = lookupUserEvaluation(card, ctx.setCode, ctx.userEvaluations);
    if (ev) {
      const score5 = clamp(
        typeof ev.userScore === 'number' && ev.userScore > 0
          ? ev.userScore
          : GRADE_SCORES[ev.userGrade] ?? 2.5,
        0,
        5
      );
      info = {
        normalizedScore: round1((score5 / 5) * 100),
        rawScore: score5,
        scale: 'grade_5',
        alsa: authenticAlsa,
        tier: ev.userGrade,
        source: 'ME',
        sourceLabel: SOURCE_LABELS.ME,
        hasRealRating: true,
        nearTieDeadzone: 0.15,
      };
    }
  }

  if (!info) {
    info = computeHeuristicInfo(card);
    if (authenticAlsa !== undefined) {
      info.alsa = authenticAlsa;
    }
  }

  ctx.benchmarkCache.set(card.id, info);
  return info;
}

/**
 * Generates an official-style MTG Play Booster pack (zero duplicate card names, no basic lands).
 *
 * Full 14-card Play Booster slot breakdown:
 * - Slot 1: 1 Rare/Mythic using WotC's 2R:1M print-sheet ratio (lands rolled at natural set ratio)
 * - Slots 2–4: 3 Uncommons (color-spread, max 1 uncommon land at natural set ratio)
 * - Slots 5–11: 7 non-land Commons (color-balanced across WUBRG: all 5 colors when available,
 *   max 2 monocolor commons per color; slot 11 has a 1/64 Special Guest/bonus-sheet upgrade if present)
 * - Slots 12–13: 2 Wildcard slots (non-foil + foil; 70% C / 17.5% U / 12.5% R/M, strictly non-land)
 * - Slot 14: Dedicated Land slot (50% common non-basic land when the set has a >=5-card common land
 *   cycle, 25% when 1–4, 0% otherwise; basic-land outcomes fill with a balanced non-land common so all
 *   14 cards stay draftable/gradeable).
 *
 * Hard land caps (when enough non-lands exist): <= 1 common land, <= 1 uncommon land, <= 1 rare/mythic
 * land, and <= 2 total non-basic lands per 14-card pack (<= 1 for 6- and 10-card slices).
 * Land vs. non-land rolls happen BEFORE `preferRated` sorting so partial ratings never flood lands.
 */
export function generatePlayBoosterPack(
  ctx: DraftBenchmarkContext,
  options?: { packSize?: number; preferRated?: boolean; rng?: () => number }
): Card[] {
  const packSize = clamp(options?.packSize ?? DRAFT_PACK_SIZE, 2, Math.max(2, ctx.boosterPool.length));
  const preferRated = options?.preferRated ?? true;
  const rng = options?.rng ?? Math.random;
  const pool = ctx.boosterPool;
  if (pool.length === 0) return [];

  const isSpecial = (c: Card) => c.rarity === 'special' || c.rarity === 'bonus';

  const mythicsAll = pool.filter((c) => c.rarity === 'mythic');
  const mythicsSpells = mythicsAll.filter((c) => !isCardLand(c));
  const mythicsLands = mythicsAll.filter((c) => isCardLand(c));

  const raresAll = pool.filter((c) => c.rarity === 'rare');
  const raresSpells = raresAll.filter((c) => !isCardLand(c));
  const raresLands = raresAll.filter((c) => isCardLand(c));

  const uncommonsAll = pool.filter((c) => c.rarity === 'uncommon');
  const uncommonsSpells = uncommonsAll.filter((c) => !isCardLand(c));
  const uncommonsLands = uncommonsAll.filter((c) => isCardLand(c));

  const commonsAll = pool.filter((c) => c.rarity === 'common');
  const commonsSpells = commonsAll.filter((c) => !isCardLand(c));
  const commonsLands = commonsAll.filter((c) => isCardLand(c));

  const specialsSpells = pool.filter((c) => isSpecial(c) && !isCardLand(c));
  const specialsAll = pool.filter(isSpecial);

  const maxTotalLands = packSize <= 10 ? 1 : 2;
  // Exact 2R : 1M WotC rare/mythic sheet ratio (e.g. 60R/20M -> 14.3%, 64R/20M -> 13.5%)
  const mythicRate =
    mythicsAll.length === 0
      ? 0
      : raresAll.length === 0
        ? 1
        : mythicsAll.length / (raresAll.length * 2 + mythicsAll.length);

  const chosen: Card[] = [];
  const usedNames = new Set<string>();
  let totalLands = 0;
  let commonLandsUsed = 0;
  let uncommonLandsUsed = 0;
  let rareMythicLandsUsed = 0;

  const monoCommonCounts: Record<WubrgColor, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  let colorlessCommonCount = 0;
  const monoUncommonCounts: Record<WubrgColor, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  let multiUncommonCount = 0;

  const addCard = (card: Card): boolean => {
    const key = card.name.toLowerCase();
    if (usedNames.has(key)) return false;
    usedNames.add(key);
    chosen.push(card);

    const land = isCardLand(card);
    if (land) {
      totalLands += 1;
      if (card.rarity === 'common') commonLandsUsed += 1;
      else if (card.rarity === 'uncommon') uncommonLandsUsed += 1;
      else if (card.rarity === 'rare' || card.rarity === 'mythic') rareMythicLandsUsed += 1;
      return true;
    }

    const cols = getCardWubrgColors(card);
    if (card.rarity === 'common') {
      if (cols.length === 1) monoCommonCounts[cols[0]] += 1;
      else if (cols.length === 0) colorlessCommonCount += 1;
    } else if (card.rarity === 'uncommon') {
      if (cols.length === 1) monoUncommonCounts[cols[0]] += 1;
      else if (cols.length >= 2) multiUncommonCount += 1;
    }
    return true;
  };

  const pickOneFrom = (bucket: readonly Card[], predicate?: (c: Card) => boolean): boolean => {
    const candidates = bucket.filter(
      (c) => !usedNames.has(c.name.toLowerCase()) && (!predicate || predicate(c))
    );
    if (candidates.length === 0) return false;
    const poolOrdered = preferRated
      ? [
          ...shuffleWithRng(
            candidates.filter((c) => getCardBenchmarkInfo(c, ctx).hasRealRating),
            rng
          ),
          ...shuffleWithRng(
            candidates.filter((c) => !getCardBenchmarkInfo(c, ctx).hasRealRating),
            rng
          ),
        ]
      : shuffleWithRng(candidates, rng);
    return addCard(poolOrdered[0]);
  };

  const pickFromRarityWithLandRatio = (
    spells: readonly Card[],
    lands: readonly Card[],
    canTakeLand: boolean,
    spellPredicate?: (c: Card) => boolean
  ): boolean => {
    const total = spells.length + lands.length;
    if (total === 0) return false;
    const landRate = canTakeLand && lands.length > 0 ? lands.length / total : 0;
    if (landRate > 0 && rng() < landRate) {
      if (pickOneFrom(lands)) return true;
    }
    if (spellPredicate && pickOneFrom(spells, spellPredicate)) return true;
    if (pickOneFrom(spells)) return true;
    if (canTakeLand && pickOneFrom(lands)) return true;
    return false;
  };

  const pickRareOrMythic = (allowLand: boolean): boolean => {
    const canLand = allowLand && totalLands < maxTotalLands && rareMythicLandsUsed < 1;
    const tryMythicFirst = rng() < mythicRate;
    if (tryMythicFirst) {
      if (pickFromRarityWithLandRatio(mythicsSpells, mythicsLands, canLand)) return true;
      if (pickFromRarityWithLandRatio(raresSpells, raresLands, canLand)) return true;
    } else {
      if (pickFromRarityWithLandRatio(raresSpells, raresLands, canLand)) return true;
      if (pickFromRarityWithLandRatio(mythicsSpells, mythicsLands, canLand)) return true;
    }
    if (pickOneFrom(specialsSpells)) return true;
    if (canLand && pickOneFrom(specialsAll)) return true;
    return false;
  };

  const pickUncommon = (allowLand: boolean): boolean => {
    const canLand = allowLand && totalLands < maxTotalLands && uncommonLandsUsed < 1;
    // Mirror WotC uncommon print-run color spread: prefer distinct monocolors and <= 1 gold uncommon.
    const spreadPredicate = (c: Card) => {
      const cols = getCardWubrgColors(c);
      if (cols.length >= 2) return multiUncommonCount < 1;
      if (cols.length === 1) return monoUncommonCounts[cols[0]] === 0;
      return true;
    };
    const softPredicate = (c: Card) => {
      const cols = getCardWubrgColors(c);
      if (cols.length === 1) return monoUncommonCounts[cols[0]] < 2;
      return true;
    };
    if (pickFromRarityWithLandRatio(uncommonsSpells, uncommonsLands, canLand, spreadPredicate)) return true;
    return pickFromRarityWithLandRatio(uncommonsSpells, uncommonsLands, canLand, softPredicate);
  };

  const pickBalancedCommonSpell = (maxSameMono: number, preferredColor?: WubrgColor): boolean => {
    if (preferredColor) {
      if (
        pickOneFrom(commonsSpells, (c) => {
          const cols = getCardWubrgColors(c);
          return cols.length === 1 && cols[0] === preferredColor;
        })
      ) {
        return true;
      }
      if (pickOneFrom(commonsSpells, (c) => getCardWubrgColors(c).includes(preferredColor))) {
        return true;
      }
    }
    const balancedPredicate = (c: Card) => {
      const cols = getCardWubrgColors(c);
      if (cols.length === 1) return monoCommonCounts[cols[0]] < maxSameMono;
      if (cols.length === 0) return colorlessCommonCount < 2;
      return true;
    };
    if (pickOneFrom(commonsSpells, balancedPredicate)) return true;
    return pickOneFrom(commonsSpells);
  };

  const pickWildcard = (): boolean => {
    // Official Play Booster wildcard distribution: 70% common, 17.5% uncommon, 12.5% rare/mythic.
    // Kept strictly non-land so wildcards never flood land counts or pull duals off the land sheet.
    const roll = rng();
    if (roll < 0.125) {
      if (pickRareOrMythic(false)) return true;
    } else if (roll < 0.3) {
      if (pickUncommon(false)) return true;
    }
    return pickBalancedCommonSpell(3);
  };

  // Dedicated common land slot rate (matches Play Booster ~50% dual-land sheet sets like DSK/TDM/TRK/FRA)
  const commonLandSlotRate =
    commonsLands.length >= 5 ? 0.5 : commonsLands.length >= 1 ? 0.25 : 0;

  if (packSize >= DRAFT_PACK_SIZE) {
    // Slot 1: Guaranteed Rare / Mythic
    pickRareOrMythic(true);

    // Slots 2–4: 3 Guaranteed Uncommons
    for (let i = 0; i < 3 && chosen.length < packSize; i++) {
      pickUncommon(true);
    }

    // Slots 5–9: 1 monocolor non-land common of each of the 5 WUBRG colors (shuffled order)
    for (const color of shuffleWithRng(WUBRG_COLORS, rng)) {
      if (chosen.length >= packSize) break;
      pickBalancedCommonSpell(1, color);
    }

    // Slot 10: 6th dedicated non-land common (max 2 per color)
    if (chosen.length < packSize) {
      pickBalancedCommonSpell(2);
    }

    // Slot 11: 7th common, with 1/64 chance to upgrade to Special Guest / bonus sheet if present
    if (chosen.length < packSize) {
      if (specialsSpells.length > 0 && rng() < 1 / 64) {
        pickOneFrom(specialsSpells);
      } else {
        pickBalancedCommonSpell(2);
      }
    }

    // Slots 12–13: Non-foil Wildcard + Traditional Foil Wildcard
    for (let i = 0; i < 2 && chosen.length < packSize; i++) {
      pickWildcard();
    }

    // Slot 14: Dedicated Land Slot (common non-basic land at natural cycle rate; otherwise non-land common)
    if (chosen.length < packSize) {
      const wantCommonLand =
        commonsLands.length > 0 &&
        commonLandsUsed < 1 &&
        totalLands < maxTotalLands &&
        rng() < commonLandSlotRate;
      if (!wantCommonLand || !pickOneFrom(commonsLands)) {
        pickBalancedCommonSpell(3);
      }
    }
  } else {
    // Scaled smaller slices for 6-card and 10-card Rank the Pack drills
    pickRareOrMythic(true);
    const uncommonSlots = packSize <= 6 ? Math.min(2, packSize - 1) : Math.min(3, packSize - 1);
    for (let i = 0; i < uncommonSlots && chosen.length < packSize; i++) {
      pickUncommon(true);
    }
    if (packSize >= 10 && chosen.length < packSize) {
      pickWildcard();
    }
    const wantSliceLand =
      packSize >= 10 &&
      commonsLands.length >= 5 &&
      commonLandsUsed < 1 &&
      totalLands < maxTotalLands &&
      rng() < 0.35;
    if (wantSliceLand && chosen.length < packSize) {
      pickOneFrom(commonsLands);
    }
    for (const color of shuffleWithRng(WUBRG_COLORS, rng)) {
      if (chosen.length >= packSize) break;
      pickBalancedCommonSpell(1, color);
    }
    while (chosen.length < packSize) {
      if (!pickBalancedCommonSpell(2)) break;
    }
  }

  // Fallback fill for unusually sparse/preview pools: non-lands first, then any remaining card
  if (chosen.length < packSize) {
    const nonLands = pool.filter((c) => !isCardLand(c));
    while (chosen.length < packSize && pickOneFrom(nonLands)) {
      // filled
    }
    while (chosen.length < packSize && pickOneFrom(pool)) {
      // filled
    }
  }

  return sortPackForDisplay(chosen.slice(0, packSize), rng);
}

// ==================== MODE 1: RANK THE PACK ====================

export function generateRankThePackDrill(
  ctx: DraftBenchmarkContext,
  preset: RankPackPreset = 'top5',
  rng: () => number = Math.random
): RankThePackDrill {
  const packSize = preset === '6' ? 6 : preset === '10' ? 10 : DRAFT_PACK_SIZE;
  const pack = generatePlayBoosterPack(ctx, { packSize, preferRated: true, rng });
  const targetRankCount =
    preset === 'top5' ? Math.min(5, pack.length) : pack.length;
  const ratedInPack = pack.filter((c) => getCardBenchmarkInfo(c, ctx).hasRealRating).length;

  return {
    id: makeId('rtp', rng),
    preset,
    pack,
    targetRankCount,
    benchmarkSource: ctx.resolvedSource,
    ratedInPack,
  };
}

function areBenchmarkNearTie(a: CardBenchmarkInfo, b: CardBenchmarkInfo): boolean {
  if (a.scale !== b.scale) return false;
  return Math.abs(a.rawScore - b.rawScore) < Math.min(a.nearTieDeadzone, b.nearTieDeadzone);
}

function compareBenchmarkDesc(
  a: { card: Card; benchmark: CardBenchmarkInfo },
  b: { card: Card; benchmark: CardBenchmarkInfo }
): number {
  if (a.benchmark.hasRealRating !== b.benchmark.hasRealRating) {
    return a.benchmark.hasRealRating ? -1 : 1;
  }
  if (a.benchmark.scale === b.benchmark.scale && a.benchmark.rawScore !== b.benchmark.rawScore) {
    return b.benchmark.rawScore - a.benchmark.rawScore;
  }
  if (a.benchmark.normalizedScore !== b.benchmark.normalizedScore) {
    return b.benchmark.normalizedScore - a.benchmark.normalizedScore;
  }
  const iwdA = a.benchmark.iwd ?? -999;
  const iwdB = b.benchmark.iwd ?? -999;
  if (iwdA !== iwdB) return iwdB - iwdA;
  return a.card.name.localeCompare(b.card.name);
}

export function gradePackOrder(
  pack: Card[],
  userOrderedCardIds: string[],
  targetRankCount: number,
  ctx: DraftBenchmarkContext
): PackOrderGradeResult {
  const k = clamp(targetRankCount, 1, pack.length);
  const benchmarkSorted = pack
    .map((card) => ({ card, benchmark: getCardBenchmarkInfo(card, ctx) }))
    .sort(compareBenchmarkDesc);

  const trueIndexById = new Map<string, number>();
  const benchById = new Map<string, CardBenchmarkInfo>();
  benchmarkSorted.forEach((item, idx) => {
    trueIndexById.set(item.card.id, idx);
    benchById.set(item.card.id, item.benchmark);
  });

  // Deduplicate and sanitize user IDs
  const seen = new Set<string>();
  const userIds: string[] = [];
  for (const id of userOrderedCardIds) {
    if (seen.has(id) || !trueIndexById.has(id)) continue;
    seen.add(id);
    userIds.push(id);
    if (userIds.length >= k) break;
  }
  // If somehow fewer than k supplied, append remaining in worst-to-best? Better: only grade provided k
  const userRankById = new Map<string, number>();
  userIds.forEach((id, idx) => userRankById.set(id, idx + 1));

  const userTopSet = new Set(userIds);
  const unrankedIds = pack.filter((c) => !userTopSet.has(c.id)).map((c) => c.id);

  let internalConcordant = 0;
  let internalTotal = 0;
  let nearTiesForgiven = 0;

  for (let i = 0; i < userIds.length; i++) {
    for (let j = i + 1; j < userIds.length; j++) {
      const idA = userIds[i];
      const idB = userIds[j];
      const bA = benchById.get(idA)!;
      const bB = benchById.get(idB)!;
      const idxA = trueIndexById.get(idA)!;
      const idxB = trueIndexById.get(idB)!;
      internalTotal += 1;
      if (idxA < idxB) {
        internalConcordant += 1;
      } else if (areBenchmarkNearTie(bA, bB)) {
        internalConcordant += 1;
        nearTiesForgiven += 1;
      }
    }
  }

  let crossConcordant = 0;
  let crossTotal = 0;
  if (k < pack.length) {
    for (const idIn of userIds) {
      for (const idOut of unrankedIds) {
        const bIn = benchById.get(idIn)!;
        const bOut = benchById.get(idOut)!;
        const idxIn = trueIndexById.get(idIn)!;
        const idxOut = trueIndexById.get(idOut)!;
        crossTotal += 1;
        if (idxIn < idxOut) {
          crossConcordant += 1;
        } else if (areBenchmarkNearTie(bIn, bOut)) {
          crossConcordant += 1;
          nearTiesForgiven += 1;
        }
      }
    }
  }

  const totalPairs = internalTotal + crossTotal;
  const concordantPairs = internalConcordant + crossConcordant;
  const internalAcc = internalTotal > 0 ? internalConcordant / internalTotal : 1;
  const crossAcc = crossTotal > 0 ? crossConcordant / crossTotal : 1;
  const pairwiseAccuracy = totalPairs > 0 ? Math.round((concordantPairs / totalPairs) * 100) : 100;

  // Check #1 pick (allowing near-tie with true #1)
  const trueFirst = benchmarkSorted[0];
  const userFirstBench = userIds[0] ? benchById.get(userIds[0]) : undefined;
  const hitFirstPick = Boolean(
    trueFirst &&
      userIds[0] &&
      (userIds[0] === trueFirst.card.id ||
        (userFirstBench && areBenchmarkNearTie(trueFirst.benchmark, userFirstBench)))
  );

  // Check Top-3 overlap (allowing near-tie at the #3 cutoff)
  const top3Count = Math.min(3, k, pack.length);
  const top3Cutoff = benchmarkSorted[top3Count - 1]?.benchmark;
  const trueTop3Ids = new Set(benchmarkSorted.slice(0, top3Count).map((x) => x.card.id));
  const userTop3Ids = userIds.slice(0, top3Count);
  const top3Hits = userTop3Ids.filter((id) => {
    if (trueTop3Ids.has(id)) return true;
    const b = benchById.get(id)!;
    return top3Cutoff ? areBenchmarkNearTie(b, top3Cutoff) : false;
  }).length;

  // Check Top-K overlap (allowing near-tie at the #K cutoff)
  const topKCutoff = benchmarkSorted[k - 1]?.benchmark;
  const trueTopKIds = new Set(benchmarkSorted.slice(0, k).map((x) => x.card.id));
  const topKOverlap = userIds.filter((id) => {
    if (trueTopKIds.has(id)) return true;
    const b = benchById.get(id)!;
    return topKCutoff ? areBenchmarkNearTie(b, topKCutoff) : false;
  }).length;

  let scoreFloat: number;
  if (k === pack.length) {
    scoreFloat =
      internalAcc * 88 +
      (hitFirstPick ? 6 : 0) +
      (top3Count > 0 ? (top3Hits / top3Count) * 6 : 6);
  } else {
    scoreFloat =
      (topKOverlap / k) * 44 +
      internalAcc * 28 +
      crossAcc * 16 +
      (hitFirstPick ? 6 : 0) +
      (top3Count > 0 ? (top3Hits / top3Count) * 6 : 6);
  }

  const scorePercent = Math.round(clamp(scoreFloat, 0, 100));

  const rows: PackOrderCardDiff[] = benchmarkSorted.map((item, idx) => {
    const benchmarkRank = idx + 1;
    const userRank = userRankById.get(item.card.id) ?? null;
    const rankDiff = userRank !== null ? benchmarkRank - userRank : null;
    const isExact = userRank === benchmarkRank;
    const isNearTie =
      userRank !== null &&
      !isExact &&
      benchmarkSorted[userRank - 1] !== undefined &&
      areBenchmarkNearTie(item.benchmark, benchmarkSorted[userRank - 1].benchmark);

    return {
      card: item.card,
      benchmarkRank,
      userRank,
      rankDiff,
      benchmark: item.benchmark,
      isExact,
      isNearTie,
      isInTrueTopK: benchmarkRank <= k,
      isInUserTopK: userRank !== null,
    };
  });

  return {
    scorePercent,
    letterGrade: percentToLetterGrade(scorePercent),
    pairwiseAccuracy,
    concordantPairs,
    totalPairs,
    nearTiesForgiven,
    hitFirstPick,
    top3Hits,
    topKOverlap,
    targetRankCount: k,
    benchmarkSource: ctx.resolvedSource,
    benchmarkLabel: getBenchmarkLabel(ctx.resolvedSource),
    rows,
  };
}

// ==================== POOL ANALYSIS & CONTEXTUAL SCORING ====================

export function analyzePool(pool: Card[], ctx: DraftBenchmarkContext): PoolAnalysis {
  const colorCounts: Record<WubrgColor, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  const colorWeights: Record<WubrgColor, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  const fixingColors: Record<WubrgColor, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  const curveBuckets: PoolAnalysis['curveBuckets'] = {
    '0-1': [],
    '2': [],
    '3': [],
    '4': [],
    '5': [],
    '6+': [],
  };

  let nonLandCount = 0;
  let creatures = 0;
  let nonCreatureSpells = 0;
  let lands = 0;
  let removal = 0;
  let twoDrops = 0;
  let threeDrops = 0;
  let fivePlus = 0;
  let fixingLands = 0;

  for (const card of pool) {
    const land = isCardLand(card);
    const fixing = getCardFixingColors(card);
    if (fixing.length >= 2) {
      if (land) fixingLands += 1;
      for (const fc of fixing) {
        fixingColors[fc] += 1;
      }
    }

    if (land) {
      lands += 1;
      continue;
    }

    nonLandCount += 1;
    if (isCardCreature(card)) creatures += 1;
    else nonCreatureSpells += 1;
    if (isCardRemoval(card)) removal += 1;

    const cmc = Math.max(0, Math.floor(card.cmc || 0));
    if (cmc <= 1) curveBuckets['0-1'].push(card);
    else if (cmc === 2) curveBuckets['2'].push(card);
    else if (cmc === 3) curveBuckets['3'].push(card);
    else if (cmc === 4) curveBuckets['4'].push(card);
    else if (cmc === 5) curveBuckets['5'].push(card);
    else curveBuckets['6+'].push(card);

    if (cmc >= 1 && cmc <= 2) twoDrops += 1;
    if (cmc === 3) threeDrops += 1;
    if (cmc >= 5) fivePlus += 1;

    const bench = getCardBenchmarkInfo(card, ctx);
    const qualityMult = 0.65 + 0.75 * (bench.normalizedScore / 100);
    const parsed = parseManaPips(card);
    const cardSeenColors = new Set<WubrgColor>();

    for (const c of WUBRG_COLORS) {
      if (parsed.pips[c] > 0) {
        colorWeights[c] += (1.0 + 0.35 * (parsed.pips[c] - 1)) * qualityMult;
        cardSeenColors.add(c);
      }
    }
    for (const pair of parsed.hybridTokens) {
      for (const c of pair) {
        colorWeights[c] += 0.5 * qualityMult;
        cardSeenColors.add(c);
      }
    }
    // Fallback to Scryfall card.colors if mana_cost is absent (e.g. suspend/0-cost spells)
    if (cardSeenColors.size === 0) {
      for (const c of card.colors || []) {
        if (isWubrg(c)) {
          colorWeights[c] += 1.0 * qualityMult;
          cardSeenColors.add(c);
        }
      }
    }
    for (const c of cardSeenColors) {
      colorCounts[c] += 1;
    }
  }

  // Sort curve buckets by creatures first, then name
  for (const key of Object.keys(curveBuckets) as (keyof PoolAnalysis['curveBuckets'])[]) {
    curveBuckets[key].sort((a, b) => {
      const ca = isCardCreature(a) ? 0 : 1;
      const cb = isCardCreature(b) ? 0 : 1;
      if (ca !== cb) return ca - cb;
      return a.name.localeCompare(b.name);
    });
  }

  const sortedColors = [...WUBRG_COLORS].sort((a, b) => colorWeights[b] - colorWeights[a]);
  const topColor = sortedColors[0];
  const secondColor = sortedColors[1];

  let primaryColors: WubrgColor[] = [];
  let archetypeCode: string | null = null;
  let archetypeName: string | null = null;

  if (colorWeights[topColor] > 0.1) {
    if (colorWeights[secondColor] <= 0.1 || (colorWeights[topColor] >= 2.2 && colorWeights[secondColor] < 0.9)) {
      primaryColors = [topColor];
    } else {
      // Pick strongest 2-color pair, gently favoring developed archetypes when tied/close
      let bestPair = GUILD_ARCHETYPES[0];
      let bestPairScore = -1;
      for (const guild of GUILD_ARCHETYPES) {
        const [c1, c2] = guild.colors as [WubrgColor, WubrgColor];
        if (colorWeights[c1] <= 0.1 && colorWeights[c2] <= 0.1) continue;
        const devBonus = ctx.developedArchetypes.has(guild.code) ? 0.85 : 0;
        const s = colorWeights[c1] + colorWeights[c2] + devBonus;
        if (s > bestPairScore) {
          bestPairScore = s;
          bestPair = guild;
        }
      }
      primaryColors = [bestPair.colors[0] as WubrgColor, bestPair.colors[1] as WubrgColor];
      archetypeCode = bestPair.code;
      archetypeName = ctx.archetypeLabels[bestPair.code] || bestPair.name;
    }
  }

  return {
    totalCards: pool.length,
    nonLandCount,
    creatures,
    nonCreatureSpells,
    lands,
    removal,
    twoDrops,
    threeDrops,
    fivePlus,
    colorCounts,
    colorWeights,
    fixingLands,
    fixingColors,
    primaryColors,
    archetypeCode,
    archetypeName,
    curveBuckets,
  };
}

function findGuildCode(c1: WubrgColor, c2: WubrgColor): string | null {
  const match = GUILD_ARCHETYPES.find(
    (g) => (g.colors[0] === c1 && g.colors[1] === c2) || (g.colors[0] === c2 && g.colors[1] === c1)
  );
  return match?.code ?? null;
}

export function scoreCardInContext(
  card: Card,
  pool: Card[],
  packNumber: number,
  pickNumber: number,
  ctx: DraftBenchmarkContext,
  precomputedAnalysis?: PoolAnalysis
): ContextualPickBreakdown {
  const bench = getCardBenchmarkInfo(card, ctx);
  const stats = precomputedAnalysis ?? analyzePool(pool, ctx);
  const pickIndex = clamp((packNumber - 1) * DRAFT_PACK_SIZE + pickNumber, 1, DRAFT_NUM_PACKS * DRAFT_PACK_SIZE);
  const commitment = clamp((pickIndex - 1) / 20, 0, 1); // 0 at P1P1 -> 0.9 at P2P5 -> 1.0 at P2P7+
  const poolConfidence = stats.nonLandCount === 0 ? 0 : clamp(stats.nonLandCount / 3, 0.35, 1);

  const basePower = bench.normalizedScore;
  let colorFit = 0;
  let splashBonus = 0;
  let curveNeed = 0;
  let roleNeed = 0;
  const reasons: string[] = [];

  const land = isCardLand(card);
  const creature = isCardCreature(card);
  const removal = isCardRemoval(card);
  const parsed = parseManaPips(card);
  const cardColors = (card.colors || []).filter(isWubrg);
  const primarySet = new Set(stats.primaryColors);

  let offColorPips = 0;
  const offColors: WubrgColor[] = [];

  if (land) {
    const fixing = getCardFixingColors(card);
    if (fixing.length === 5) {
      colorFit = 5 + 9 * commitment;
      reasons.push('Any-color fixing land keeps mana flexible and enables splashes');
    } else if (fixing.length >= 2) {
      const hits = fixing.filter((c) => primarySet.has(c)).length;
      if (stats.primaryColors.length === 0) {
        colorFit = 2;
        reasons.push('Dual land helps fix mana early');
      } else if (hits >= 2) {
        const diminish = Math.max(0.4, 1 - stats.fixingLands * 0.15);
        colorFit = (8 + 11 * commitment) * diminish;
        reasons.push(`On-color dual land for ${stats.archetypeCode || stats.primaryColors.join('')}`);
      } else if (hits === 1) {
        colorFit = 2.5 + 5.5 * commitment;
        reasons.push('Half on-color dual land smooths mana and supports a splash');
      } else {
        colorFit = -5 * commitment;
        reasons.push('Off-color dual land does not match your main colors');
      }
    } else if (stats.primaryColors.length > 0 && fixing.length === 1 && !primarySet.has(fixing[0])) {
      colorFit = -4 * commitment;
      reasons.push('Utility land is outside your current colors');
    }
    if (stats.lands >= 4) {
      roleNeed -= 3.5;
      reasons.push(`Already drafted ${stats.lands} non-basic lands`);
    }
  } else if (cardColors.length === 0 && parsed.totalColoredPips === 0) {
    // Colorless spell/artifact
    colorFit = 3 + 4 * commitment;
    reasons.push(
      pickIndex <= 5
        ? 'Colorless card keeps your draft lane completely open'
        : 'Colorless card fits seamlessly into your deck'
    );
  } else {
    // Compute off-color pips (hybrid counts as on-color if any half matches primaryColors)
    for (const c of WUBRG_COLORS) {
      if (parsed.pips[c] > 0 && !primarySet.has(c)) {
        offColorPips += parsed.pips[c];
        offColors.push(c);
      }
    }
    for (const hybrid of parsed.hybridTokens) {
      const matchesPrimary = hybrid.some((c) => primarySet.has(c));
      if (!matchesPrimary) {
        offColorPips += 1;
        if (hybrid[0]) offColors.push(hybrid[0]);
      }
    }
    // Fallback if mana_cost missing
    if (parsed.totalColoredPips === 0) {
      for (const c of cardColors) {
        if (!primarySet.has(c)) {
          offColorPips += 1;
          offColors.push(c);
        }
      }
    }

    if (stats.primaryColors.length === 0) {
      // P1P1 or only colorless cards so far
      if (cardColors.length === 2 && parsed.hybridTokens.length === 0) {
        colorFit = -2;
        reasons.push('Gold card narrows early flexibility slightly compared to monocolor');
      } else if (cardColors.length >= 3) {
        colorFit = -5.5;
        reasons.push('Three-color card is demanding to open with');
      } else {
        reasons.push('Early pick — prioritize raw card quality');
      }
    } else if (offColorPips === 0) {
      colorFit = (2.5 + 21.5 * commitment) * poolConfidence;
      if (cardColors.length >= 2 && stats.primaryColors.length === 2) {
        colorFit += 2 * commitment;
        reasons.push(`Matches both colors of ${stats.archetypeName || stats.archetypeCode}`);
      } else {
        reasons.push(
          stats.primaryColors.length === 2
            ? `On-color for ${stats.archetypeCode || stats.primaryColors.join('')}`
            : `Pairs with your ${stats.primaryColors[0]} start`
        );
      }
    } else if (stats.primaryColors.length === 1 && offColors.length === 1) {
      // Exploring a second main color rather than a 3rd-color splash
      const candidateColor = offColors[0];
      const pairCode = findGuildCode(stats.primaryColors[0], candidateColor);
      const isDeveloped = pairCode ? ctx.developedArchetypes.has(pairCode) : false;
      colorFit = -3.5 * commitment * poolConfidence + (isDeveloped ? 1.5 : 0);
      if (isDeveloped && pairCode) {
        reasons.push(`Opens a supported ${pairCode} archetype pair`);
      } else {
        reasons.push(`Candidate second color alongside ${stats.primaryColors[0]}`);
      }
    } else if (offColorPips === 1) {
      // Single off-color pip (Karsten-splashable if CMC >= 3 and high impact)
      const splashColor = offColors[0];
      const fixingAvailable = splashColor ? stats.fixingColors[splashColor] || 0 : 0;
      const isTooEarlyToSplash = (card.cmc || 0) <= 2 && !parsed.hasX;

      if (isTooEarlyToSplash) {
        colorFit = -18 * commitment * poolConfidence;
        reasons.push(`Off-color {${splashColor}} 1–2 drop is poor to splash off curve`);
      } else {
        colorFit = -12 * commitment * poolConfidence;
        if (basePower >= 60) {
          const powerTierBoost = basePower >= 76 ? 4.5 : basePower >= 68 ? 2.5 : 1.0;
          const fixingBoost = Math.min(8, fixingAvailable * 4);
          splashBonus = 2.5 + powerTierBoost + fixingBoost;
          reasons.push(
            fixingAvailable > 0
              ? `Single {${splashColor}} pip is splashable (${fixingAvailable} fixing ${fixingAvailable === 1 ? 'source' : 'sources'})`
              : `Single {${splashColor}} pip is a splash candidate (look for fixing)`
          );
        } else {
          reasons.push(`Off-color {${splashColor}} card lacks the power to justify a splash`);
        }
      }
    } else {
      // Double-pip or multi-color off-color (hard to splash per Karsten pip math)
      colorFit = -Math.min(34, (19 + (offColorPips - 1) * 9) * commitment * poolConfidence);
      const distinctOff = Array.from(new Set(offColors));
      if (distinctOff.length === 1) {
        const oc = distinctOff[0];
        const fixingAvailable = stats.fixingColors[oc] || 0;
        if (fixingAvailable >= 3 && basePower >= 75) {
          splashBonus = 2;
        }
        reasons.push(`Double {${oc}}{${oc}} pips are very difficult to splash reliably`);
      } else {
        reasons.push(`Requires ${offColorPips} off-color pips (${distinctOff.join('/')}) — steep pivot cost`);
      }
    }
  }

  // Curve & role needs apply only to likely playable cards (or early picks before lane lock)
  const isPlayableLane =
    stats.primaryColors.length <= 1 ||
    offColorPips === 0 ||
    (offColorPips === 1 && splashBonus > 0) ||
    commitment < 0.35;

  if (!land && isPlayableLane) {
    if (pickIndex >= 4) {
      const targetTwoDrops = Math.min(6, Math.round(pickIndex * 0.16) + 1);
      if (card.cmc >= 1 && card.cmc <= 2 && stats.twoDrops < targetTwoDrops) {
        curveNeed += packNumber === 3 && stats.twoDrops < 4 ? 4.0 : 2.5;
        reasons.push(`Fills 2-drop curve (${stats.twoDrops} so far)`);
      } else if (card.cmc === 3 && pickIndex >= 10 && stats.threeDrops < 4) {
        curveNeed += 1.5;
      } else if (card.cmc >= 5 && stats.fivePlus >= 4) {
        curveNeed -= stats.fivePlus >= 6 ? 5.0 : 3.0;
        reasons.push(`Top-end is crowded (${stats.fivePlus} cards at 5+ mana)`);
      }
    }

    if (pickIndex >= 6) {
      const targetCreatures = Math.min(15, Math.round(pickIndex * 0.38));
      if (creature && stats.creatures < targetCreatures - 1) {
        roleNeed += packNumber === 3 && stats.creatures < 11 ? 4.0 : 2.5;
        reasons.push(`Shore up creature count (${stats.creatures} creatures so far)`);
      }
      if (removal && stats.removal < 4) {
        roleNeed += stats.removal === 0 && pickIndex >= 12 ? 3.5 : 2.5;
        reasons.push(`Adds interaction/removal (${stats.removal} so far)`);
      }
    }
  }

  // Highlight standout raw power when appropriate
  if (bench.hasRealRating && basePower >= 78 && reasons.length < 4) {
    reasons.unshift(
      bench.scale === 'win_rate' && bench.winRate !== undefined
        ? `Premium bomb (${(bench.winRate * 100).toFixed(1)}% GIH WR)`
        : `Premium bomb (${bench.tier} on ${getBenchmarkLabel(bench.source, true)})`
    );
  }

  const total = round1(basePower + colorFit + splashBonus + curveNeed + roleNeed);

  return {
    basePower: round1(basePower),
    colorFit: round1(colorFit),
    splashBonus: round1(splashBonus),
    curveNeed: round1(curveNeed),
    roleNeed: round1(roleNeed),
    total,
    reasons: reasons.slice(0, 4),
  };
}

export function gradeDraftPick(
  pack: Card[],
  pickedCardId: string,
  pool: Card[],
  packNumber: number,
  pickNumber: number,
  ctx: DraftBenchmarkContext,
  wheeledCardIds: readonly string[] = []
): DraftPickGrade {
  const analysis = analyzePool(pool, ctx);
  const wheeledSet = new Set(wheeledCardIds);

  const scored = pack
    .map((card) => ({
      card,
      benchmark: getCardBenchmarkInfo(card, ctx),
      breakdown: scoreCardInContext(card, pool, packNumber, pickNumber, ctx, analysis),
      isWheeled: wheeledSet.has(card.id),
    }))
    .sort((a, b) => {
      if (b.breakdown.total !== a.breakdown.total) return b.breakdown.total - a.breakdown.total;
      return compareBenchmarkDesc(a, b);
    });

  const bestTotal = scored[0]?.breakdown.total ?? 0;
  const scoredPack: ScoredPackCard[] = scored.map((item, idx) => ({
    card: item.card,
    rank: idx + 1,
    benchmark: item.benchmark,
    breakdown: item.breakdown,
    gapFromBest: Math.max(0, round1(bestTotal - item.breakdown.total)),
    isWheeled: item.isWheeled,
  }));

  const best = scoredPack[0];
  const chosen = scoredPack.find((s) => s.card.id === pickedCardId) || scoredPack[0];
  const gap = chosen.gapFromBest;
  const isForcedLastPick = pack.length <= 1;

  let verdict: PickVerdict;
  let score: number;
  if (isForcedLastPick || chosen.rank === 1 || gap === 0) {
    verdict = 'Optimal Pick';
    score = 100;
  } else if (gap <= 3.5) {
    verdict = 'Defensible Pick';
    score = Math.round(98 - (gap / 3.5) * 6);
  } else if (gap <= 8.0) {
    verdict = 'Solid Alternative';
    score = Math.round(90 - ((gap - 3.5) / 4.5) * 14);
  } else if (gap <= 14.0) {
    verdict = 'Reach';
    score = Math.round(74 - ((gap - 8.0) / 6.0) * 18);
  } else {
    verdict = 'Miss';
    score = Math.max(15, Math.round(54 - (gap - 14.0) * 1.5));
  }

  return {
    packNumber,
    pickNumber,
    overallPick: (packNumber - 1) * DRAFT_PACK_SIZE + pickNumber,
    pickedCard: chosen.card,
    bestCard: best.card,
    chosenRank: chosen.rank,
    packSize: pack.length,
    gapFromBest: gap,
    score,
    verdict,
    isForcedLastPick,
    wasWheeled: Boolean(chosen.isWheeled),
    poolSnapshotSize: pool.length,
    archetypeAtPick: analysis.archetypeCode,
    scoredPack,
  };
}

// ==================== DRAFT BOTS ====================

export function createDraftBot(seatIndex: number, rng: () => number = Math.random): DraftBotState {
  const colorAffinity: Record<WubrgColor, number> = {
    W: (rng() - 0.5) * 4.0,
    U: (rng() - 0.5) * 4.0,
    B: (rng() - 0.5) * 4.0,
    R: (rng() - 0.5) * 4.0,
    G: (rng() - 0.5) * 4.0,
  };
  // ~28% of table seats act as collection/rare-drafters (realistic MTG Arena Premier Draft mix)
  const isRareDrafter = rng() < 0.28;
  const rareDraftBias = isRareDrafter ? 16 + rng() * 10 : rng() < 0.25 ? 4 : 0;
  // Sharpness mix: most bots lean strongly on empirical 17Lands ALSA, with 8–22% GIH WR awareness
  const wrWeight = 0.08 + rng() * 0.14;
  return {
    seatIndex,
    pool: [],
    colorAffinity,
    rareDraftBias,
    wrWeight,
  };
}

/**
 * Converts 17Lands ALSA (Average Last Seen At, 1.0–14.0) into a non-linear 0–100 draft-priority score.
 * Log-scaling reflects that the gap between ALSA 1.2 and 2.5 is far steeper than 9.0 vs 11.0.
 */
export function alsaToPickPriority(alsa: number): number {
  return clamp(100 - 44 * Math.log(clamp(alsa, 1.0, DRAFT_PACK_SIZE)), 0, 100);
}

export function botChooseCard(
  pack: Card[],
  bot: DraftBotState,
  packNumber: number,
  pickNumber: number,
  ctx: DraftBenchmarkContext,
  rng: () => number = Math.random,
  noiseAmplitude = 8.5,
  mode: 'opponent' | 'optimal' = 'opponent'
): Card {
  if (pack.length <= 1) return pack[0];
  const analysis = analyzePool(bot.pool, ctx);

  // Optimal autopilot mode (used for Seat 0 in Mid-Draft Pick) drafts winning, lane-coherent decks
  // via scoreCardInContext instead of rare-drafting or chasing human popularity traps.
  if (mode === 'optimal') {
    let bestCard = pack[0];
    let bestScore = -Infinity;
    for (const card of pack) {
      const ctxScore = scoreCardInContext(card, bot.pool, packNumber, pickNumber, ctx, analysis).total;
      const noise = (rng() - 0.5) * noiseAmplitude;
      if (ctxScore + noise > bestScore) {
        bestScore = ctxScore + noise;
        bestCard = card;
      }
    }
    return bestCard;
  }

  // Opponent mode: modeled on 17Lands Premier Draft human pick order (ALSA), NOT pure GIH WR.
  // Real humans stay relatively open early in Pack 1, commit strongly in Packs 2–3, and snap up
  // low-ALSA rares/mythics far earlier than pure win-rate-only bots.
  const commit =
    packNumber === 1
      ? clamp((pickNumber - 1) / 22, 0, 0.55)
      : packNumber === 2
        ? clamp(0.65 + (pickNumber - 1) / 36, 0.65, 0.92)
        : 0.96;
  const primarySet = new Set(analysis.primaryColors);
  const affinityScale = packNumber === 1 ? 0.75 : packNumber === 2 ? 0.2 : 0;
  const rareDraftBias = bot.rareDraftBias ?? 0;
  const wrWeight = bot.wrWeight ?? 0.14;

  let bestCard = pack[0];
  let bestScore = -Infinity;

  for (const card of pack) {
    const bench = getCardBenchmarkInfo(card, ctx);
    const isRareOrMythic = card.rarity === 'rare' || card.rarity === 'mythic';
    const isMythic = card.rarity === 'mythic';

    let base: number;
    let rarityBoost = 0;

    if (bench.alsa !== undefined) {
      // Primary driver: non-linear 17Lands ALSA priority, lightly blended with power rating
      const alsaPriority = alsaToPickPriority(bench.alsa);
      base = alsaPriority * (1 - wrWeight) + bench.normalizedScore * wrWeight;

      // 17Lands ALSA averages open Pack 1 with color-locked Packs 2–3, so playable rares
      // (ALSA <= 4.0) are drafted noticeably earlier in Pack 1 than their 3-pack ALSA alone.
      // Taper down for true unplayable chaff rares (ALSA >= 5.5) so sharp bots still pass them.
      if (isRareOrMythic) {
        const playabilityFactor = clamp((6.0 - bench.alsa) / 2.2, 0.25, 1.0);
        const p1Adjust = packNumber === 1 ? 10 * playabilityFactor : 3 * playabilityFactor;
        const mythicNudge = isMythic ? 3 : 0;
        rarityBoost = p1Adjust + mythicNudge + rareDraftBias;
      }
    } else {
      // Fallback when ALSA isn't available (unreleased/ineligible sets): use benchmark power
      // plus a realistic rarity prestige curve so bots still draft rares early.
      base = bench.normalizedScore;
      const packScale = packNumber === 1 ? 1.0 : 0.55;
      if (isMythic) rarityBoost = 15 * packScale + rareDraftBias;
      else if (isRareOrMythic) rarityBoost = 11 * packScale + rareDraftBias;
      else if (card.rarity === 'uncommon') rarityBoost = 3 * packScale;
    }

    // Color-lane fit (soft in early Pack 1, strong in Packs 2–3)
    let colorAdj = 0;
    const land = isCardLand(card);
    if (land) {
      const fixing = getCardFixingColors(card);
      const hits = fixing.filter((c) => primarySet.has(c)).length;
      if (analysis.primaryColors.length > 0 && fixing.length >= 2) {
        colorAdj = hits >= 2 ? 7 * commit : hits === 1 ? 2.5 * commit : -4 * commit;
      }
    } else {
      const parsed = parseManaPips(card);
      let offPips = 0;
      for (const c of WUBRG_COLORS) {
        if (parsed.pips[c] > 0 && !primarySet.has(c)) offPips += parsed.pips[c];
      }
      for (const hybrid of parsed.hybridTokens) {
        if (!hybrid.some((c) => primarySet.has(c))) offPips += 1;
      }

      if (analysis.primaryColors.length === 0) {
        const wc = getCardWubrgColors(card).length;
        colorAdj = wc >= 3 ? -3.0 : wc === 2 ? -1.0 : 0;
      } else if (offPips === 0) {
        colorAdj = 21 * commit;
      } else if (analysis.primaryColors.length === 1 && offPips === 1) {
        // Still picking a second color rather than splashing a third
        colorAdj = -2.0 * commit;
      } else if (
        offPips === 1 &&
        (card.cmc || 0) >= 3 &&
        ((bench.alsa !== undefined && bench.alsa <= 2.6) || bench.normalizedScore >= 72)
      ) {
        // Splashable high-impact single-pip card
        colorAdj = -6.0 * commit;
      } else {
        colorAdj = -(15 + (offPips - 1) * 6) * commit;
      }
    }

    let colorBias = 0;
    if (affinityScale > 0) {
      const wubrg = getCardWubrgColors(card);
      if (wubrg.length > 0) {
        colorBias =
          (wubrg.reduce((sum, c) => sum + bot.colorAffinity[c], 0) / wubrg.length) * affinityScale;
      }
    }

    const noise = (rng() - 0.5) * noiseAmplitude;
    const total = base + rarityBoost + colorAdj + colorBias + noise;
    if (total > bestScore) {
      bestScore = total;
      bestCard = card;
    }
  }

  return bestCard;
}

// ==================== MODE 3: FULL 3-PACK BOT DRAFT ====================

function dealRoundPacks(packNumber: number, ctx: DraftBenchmarkContext, rng: () => number): DraftPack[] {
  const packs: DraftPack[] = [];
  for (let seat = 0; seat < DRAFT_NUM_SEATS; seat++) {
    packs.push({
      packId: makeId(`p${packNumber}s${seat}`, rng),
      originSeat: seat,
      cards: generatePlayBoosterPack(ctx, { packSize: DRAFT_PACK_SIZE, preferRated: true, rng }),
    });
  }
  return packs;
}

function rotatePacks(packs: DraftPack[], direction: PassDirection): DraftPack[] {
  const n = packs.length;
  const next: DraftPack[] = new Array(n);
  for (let seat = 0; seat < n; seat++) {
    const targetSeat = direction === 'left' ? (seat + 1) % n : (seat + n - 1) % n;
    next[targetSeat] = packs[seat];
  }
  return next;
}

export function createFullDraftSession(
  ctx: DraftBenchmarkContext,
  rng: () => number = Math.random
): FullDraftSessionState {
  const activePacks = dealRoundPacks(1, ctx, rng);
  const bots: DraftBotState[] = [];
  for (let seat = 1; seat < DRAFT_NUM_SEATS; seat++) {
    bots.push(createDraftBot(seat, rng));
  }
  const seat0Pack = activePacks[0];
  const seenCardIdsByOrigin: Record<number, string[]> = seat0Pack
    ? { [seat0Pack.originSeat]: seat0Pack.cards.map((c) => c.id) }
    : {};

  return {
    id: makeId('draft', rng),
    setCode: ctx.setCode,
    packNumber: 1,
    pickNumber: 1,
    passDirection: getPassDirection(1),
    activePacks,
    seenCardIdsByOrigin,
    wheeledCardIds: [],
    userPool: [],
    userPoolAnalysis: analyzePool([], ctx),
    bots,
    picks: [],
    isComplete: false,
    benchmarkSource: ctx.resolvedSource,
  };
}

export function buildFullDraftReportCard(
  picks: DraftPickGrade[],
  userPool: Card[],
  ctx: DraftBenchmarkContext
): FullDraftReportCard {
  const evaluated = picks.filter((p) => !p.isForcedLastPick);
  const avg =
    evaluated.length > 0
      ? Math.round(evaluated.reduce((sum, p) => sum + p.score, 0) / evaluated.length)
      : 100;

  let optimalCount = 0;
  let defensibleCount = 0;
  let solidCount = 0;
  let reachCount = 0;
  let missCount = 0;

  for (const p of evaluated) {
    if (p.verdict === 'Optimal Pick') optimalCount += 1;
    else if (p.verdict === 'Defensible Pick') defensibleCount += 1;
    else if (p.verdict === 'Solid Alternative') solidCount += 1;
    else if (p.verdict === 'Reach') reachCount += 1;
    else missCount += 1;
  }

  const biggestMisses = [...evaluated]
    .filter((p) => p.gapFromBest > 3.5)
    .sort((a, b) => b.gapFromBest - a.gapFromBest)
    .slice(0, 5);

  const bestPicks = [...evaluated]
    .filter((p) => p.verdict === 'Optimal Pick' && p.packSize >= 5)
    .sort((a, b) => {
      const aBench = a.scoredPack[0]?.benchmark.normalizedScore ?? 0;
      const bBench = b.scoredPack[0]?.benchmark.normalizedScore ?? 0;
      return bBench - aBench;
    })
    .slice(0, 5);

  return {
    overallScore: avg,
    letterGrade: percentToLetterGrade(avg),
    totalPicks: picks.length,
    evaluatedPicks: evaluated.length,
    optimalCount,
    defensibleCount,
    solidCount,
    reachCount,
    missCount,
    biggestMisses,
    bestPicks,
    finalPoolAnalysis: analyzePool(userPool, ctx),
    benchmarkSource: ctx.resolvedSource,
    benchmarkLabel: getBenchmarkLabel(ctx.resolvedSource),
  };
}

export function submitFullDraftPick(
  session: FullDraftSessionState,
  pickedCardId: string,
  ctx: DraftBenchmarkContext,
  rng: () => number = Math.random
): FullDraftSessionState {
  if (session.isComplete || session.activePacks.length === 0) return session;

  const seat0Pack = session.activePacks[0];
  const chosenCard = seat0Pack.cards.find((c) => c.id === pickedCardId) || seat0Pack.cards[0];
  if (!chosenCard) return session;

  const grade = gradeDraftPick(
    seat0Pack.cards,
    chosenCard.id,
    session.userPool,
    session.packNumber,
    session.pickNumber,
    ctx,
    session.wheeledCardIds
  );

  const nextUserPool = [...session.userPool, chosenCard];
  const nextPicks = [...session.picks, grade];

  const remainingPacks: DraftPack[] = new Array(session.activePacks.length);
  remainingPacks[0] = {
    ...seat0Pack,
    cards: seat0Pack.cards.filter((c) => c.id !== chosenCard.id),
  };

  const nextBots = session.bots.map((bot, idx) => {
    const seat = idx + 1;
    const pack = session.activePacks[seat];
    if (!pack || pack.cards.length === 0) {
      remainingPacks[seat] = pack;
      return bot;
    }
    const botPick = botChooseCard(pack.cards, bot, session.packNumber, session.pickNumber, ctx, rng);
    remainingPacks[seat] = {
      ...pack,
      cards: pack.cards.filter((c) => c.id !== botPick.id),
    };
    return {
      ...bot,
      pool: [...bot.pool, botPick],
    };
  });

  const maxPicksThisRound = seat0Pack.cards.length + session.pickNumber - 1;
  const userPoolAnalysis = analyzePool(nextUserPool, ctx);

  if (session.pickNumber < maxPicksThisRound) {
    const nextPickNumber = session.pickNumber + 1;
    const rotated = rotatePacks(remainingPacks, session.passDirection);
    const incomingPack = rotated[0];
    const nextSeen = { ...session.seenCardIdsByOrigin };
    let wheeledCardIds: string[] = [];

    if (nextSeen[incomingPack.originSeat]) {
      const priorSet = new Set(nextSeen[incomingPack.originSeat]);
      wheeledCardIds = incomingPack.cards.filter((c) => priorSet.has(c.id)).map((c) => c.id);
    } else {
      nextSeen[incomingPack.originSeat] = incomingPack.cards.map((c) => c.id);
    }

    return {
      ...session,
      pickNumber: nextPickNumber,
      activePacks: rotated,
      seenCardIdsByOrigin: nextSeen,
      wheeledCardIds,
      userPool: nextUserPool,
      userPoolAnalysis,
      bots: nextBots,
      picks: nextPicks,
    };
  }

  if (session.packNumber < DRAFT_NUM_PACKS) {
    const nextPackNumber = session.packNumber + 1;
    const freshPacks = dealRoundPacks(nextPackNumber, ctx, rng);
    const freshSeat0 = freshPacks[0];
    return {
      ...session,
      packNumber: nextPackNumber,
      pickNumber: 1,
      passDirection: getPassDirection(nextPackNumber),
      activePacks: freshPacks,
      seenCardIdsByOrigin: freshSeat0
        ? { [freshSeat0.originSeat]: freshSeat0.cards.map((c) => c.id) }
        : {},
      wheeledCardIds: [],
      userPool: nextUserPool,
      userPoolAnalysis,
      bots: nextBots,
      picks: nextPicks,
    };
  }

  return {
    ...session,
    activePacks: [],
    wheeledCardIds: [],
    userPool: nextUserPool,
    userPoolAnalysis,
    bots: nextBots,
    picks: nextPicks,
    isComplete: true,
    reportCard: buildFullDraftReportCard(nextPicks, nextUserPool, ctx),
  };
}

// ==================== MODE 2: MID-DRAFT PICK ("WHAT'S THE PICK?") ====================

export function resolveMidDraftTarget(
  stage: MidDraftStage,
  customPack = 2,
  customPick = 5,
  rng: () => number = Math.random
): { packNumber: number; pickNumber: number } {
  const randInt = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
  if (stage === 'early') return { packNumber: 1, pickNumber: randInt(3, 6) };
  if (stage === 'mid') return { packNumber: 2, pickNumber: randInt(3, 7) };
  if (stage === 'late') return { packNumber: 3, pickNumber: randInt(2, 6) };
  if (stage === 'custom') {
    return {
      packNumber: clamp(Math.round(customPack), 1, DRAFT_NUM_PACKS),
      pickNumber: clamp(Math.round(customPick), 1, DRAFT_PACK_SIZE - 1),
    };
  }
  // Random interesting pick across P1P3..P3P8
  const packNumber = randInt(1, 3);
  const pickNumber = packNumber === 1 ? randInt(3, 9) : packNumber === 2 ? randInt(2, 8) : randInt(2, 7);
  return { packNumber, pickNumber };
}

export function generateMidDraftScenario(
  ctx: DraftBenchmarkContext,
  packNumber: number,
  pickNumber: number,
  rng: () => number = Math.random
): MidDraftScenario {
  const effectivePackSize = Math.max(2, Math.min(DRAFT_PACK_SIZE, ctx.boosterPool.length));
  const targetPack = clamp(Math.round(packNumber), 1, DRAFT_NUM_PACKS);
  const maxPick = Math.max(1, effectivePackSize - 1);
  const targetPick = clamp(Math.round(pickNumber), 1, maxPick);
  const stepsToSimulate = (targetPack - 1) * effectivePackSize + (targetPick - 1);

  let session = createFullDraftSession(ctx, rng);
  // Coherent, sharp Seat-0 autopilot bot so the drafted pool reflects a realistic draft lane
  const seat0Bot: DraftBotState = {
    seatIndex: 0,
    pool: [],
    colorAffinity: { W: 0, U: 0, B: 0, R: 0, G: 0 },
  };

  for (let step = 0; step < stepsToSimulate && !session.isComplete; step++) {
    const pack = session.activePacks[0];
    if (!pack || pack.cards.length === 0) break;
    seat0Bot.pool = session.userPool;
    const smartPick = botChooseCard(
      pack.cards,
      seat0Bot,
      session.packNumber,
      session.pickNumber,
      ctx,
      rng,
      1.2, // Low noise for a coherent, realistic drafted pool
      'optimal'
    );
    session = submitFullDraftPick(session, smartPick.id, ctx, rng);
  }

  const currentPack = session.activePacks[0]?.cards ?? [];
  return {
    id: makeId('mdp', rng),
    packNumber: session.packNumber,
    pickNumber: session.pickNumber,
    passDirection: session.passDirection,
    pool: session.userPool,
    poolAnalysis: session.userPoolAnalysis,
    pack: currentPack,
    wheeledCardIds: session.wheeledCardIds,
    benchmarkSource: ctx.resolvedSource,
  };
}

// ==================== EXPORT HELPER ====================

export function formatPoolForMTGA(pool: Card[]): string {
  const counts = new Map<string, { count: number; card: Card }>();
  for (const card of pool) {
    const setUpper = (card.set || '').toUpperCase();
    const num = (card.collector_number || '').trim();
    const key = `${card.name}|${setUpper}|${num}`;
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(key, { count: 1, card });
    }
  }

  const sorted = Array.from(counts.values()).sort((a, b) => {
    const landDiff = (isCardLand(a.card) ? 1 : 0) - (isCardLand(b.card) ? 1 : 0);
    if (landDiff !== 0) return landDiff;
    if ((a.card.cmc || 0) !== (b.card.cmc || 0)) return (a.card.cmc || 0) - (b.card.cmc || 0);
    return a.card.name.localeCompare(b.card.name);
  });

  const lines = ['Deck'];
  for (const { count, card } of sorted) {
    const frontName = card.name.includes(' // ') ? card.name.split(' // ')[0].trim() : card.name;
    const setUpper = (card.set || '').toUpperCase();
    const num = (card.collector_number || '').trim();
    if (setUpper && num) {
      lines.push(`${count} ${frontName} (${setUpper}) ${num}`);
    } else {
      lines.push(`${count} ${frontName}`);
    }
  }
  return lines.join('\n');
}
