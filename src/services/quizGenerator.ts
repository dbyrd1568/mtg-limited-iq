import { Card, MTGColor, QuestionCategory, QuizOption, QuizQuestion, QuizSettings, SeventeenLandsSetData } from '../types/mtg';
import { is17LandsEligibleForSet } from './seventeenLands';
import { getSetThreatCards } from './removalThreats';
import { getWOTCArchetypesForSet } from './wotcArchetypes';

function shuffle<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getRandomElements<T>(array: T[], count: number, excludePredicate?: (item: T) => boolean): T[] {
  const filtered = excludePredicate ? array.filter(item => !excludePredicate(item)) : array;
  return shuffle(filtered).slice(0, count);
}

/**
 * Parses a mana cost string into total mana value and per-color pip counts.
 */
function parseManaCost(manaCost?: string): { cmc: number; pips: Record<string, number>; hasHybridOrX: boolean } {
  const pips: Record<string, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  if (!manaCost) return { cmc: 0, pips, hasHybridOrX: false };

  let cmc = 0;
  let hasHybridOrX = false;
  const tokens = manaCost.match(/\{([^}]+)\}/g) || [];
  for (const raw of tokens) {
    const inner = raw.slice(1, -1).toUpperCase();
    if (/^\d+$/.test(inner)) {
      cmc += Number(inner);
    } else if (inner === 'X' || inner === 'Y' || inner === 'Z') {
      hasHybridOrX = true;
    } else if (inner.includes('/')) {
      hasHybridOrX = true;
      cmc += 1;
    } else if (inner in pips) {
      pips[inner] += 1;
      cmc += 1;
    } else {
      cmc += 1;
    }
  }
  return { cmc, pips, hasHybridOrX };
}

/**
 * Returns true if `cardManaCost` could plausibly be cast using the mana represented by `openManaCost`.
 * Used to guarantee open-mana distractors are NOT also live instant-speed threats for the same open mana.
 */
function canBeCastWithOpenMana(cardManaCost?: string, openManaCost?: string): boolean {
  if (!cardManaCost || !openManaCost) return false;
  const card = parseManaCost(cardManaCost);
  const open = parseManaCost(openManaCost);

  if (card.cmc > open.cmc) return false;
  if (card.hasHybridOrX || open.hasHybridOrX) return true;

  for (const color of ['W', 'U', 'B', 'R', 'G']) {
    if (card.pips[color] > open.pips[color]) {
      return false;
    }
  }
  return true;
}

/**
 * Returns true if two cards share at least one color.
 */
function sharesColor(a: Card, b: Card): boolean {
  const colorsA = a.colors || [];
  const colorsB = b.colors || [];
  if (colorsA.length === 0 && colorsB.length === 0) return true;
  return colorsA.some(c => colorsB.includes(c));
}

function summarizeOracle(text?: string, maxLen = 72): string {
  if (!text) return '';
  const singleLine = text.replace(/\s+/g, ' ').trim();
  return singleLine.length > maxLen ? `${singleLine.slice(0, maxLen).trimEnd()}...` : singleLine;
}

const RARITY_ORDER: Record<string, number> = {
  common: 0,
  uncommon: 1,
  rare: 2,
  mythic: 3,
};

/**
 * Intrinsic limited card power heuristic for draft picks when empirical 17Lands data is unavailable or ineligible (< 2 weeks old).
 */
function getIntrinsicCardPower(c: Card): number {
  let score = 50;
  if (c.rarity === 'mythic') score += 30;
  else if (c.rarity === 'rare') score += 20;
  else if (c.rarity === 'uncommon') score += 10;

  if (c.is_removal) score += 15;
  if ((c.type_line || '').toLowerCase().includes('planeswalker')) score += 20;

  // Good mana curve positioning (2-4 drops)
  if (c.cmc >= 2 && c.cmc <= 4) score += 5;
  else if (c.cmc > 6) score -= 5;

  return score;
}

// 1. Pack 1 Pick 1 (P1P1) Draft Priority Choice
function generateP1P1Question(
  cards: Card[],
  landsData: SeventeenLandsSetData | null,
  is17LandsEligible: boolean
): QuizQuestion | null {
  if (cards.length < 4) return null;

  let bestCard: Card | null = null;
  let distractors: Card[] = [];

  if (is17LandsEligible && landsData) {
    // Strictly use cards with authentic 17Lands GIH WR so we never mix WR and heuristics
    let ratedPool = cards.filter((c) => {
      const d = landsData.cards?.[c.name];
      return d && (d.game_count || 0) >= 50 && typeof d.win_rate === 'number';
    });
    if (ratedPool.length < 4) {
      ratedPool = cards.filter((c) => {
        const d = landsData.cards?.[c.name];
        return d && (d.game_count || 0) > 0 && typeof d.win_rate === 'number';
      });
    }
    if (ratedPool.length < 4) return null;

    const sample = getRandomElements(ratedPool, Math.min(14, ratedPool.length));
    const sorted = [...sample].sort((a, b) => landsData.cards[b.name].win_rate - landsData.cards[a.name].win_rate);

    const candidateBest = sorted[0];
    const bestWr = landsData.cards[candidateBest.name].win_rate;

    // Prefer a clear >= 2.0% WR lead over all 3 other pack cards, falling back to >= 1.0%
    let lowerPool = sorted.slice(1).filter(c => bestWr - landsData.cards[c.name].win_rate >= 0.02);
    if (lowerPool.length < 3) {
      lowerPool = sorted.slice(1).filter(c => bestWr - landsData.cards[c.name].win_rate >= 0.01);
    }
    if (lowerPool.length < 3) {
      lowerPool = sorted.slice(1).filter(c => bestWr > landsData.cards[c.name].win_rate);
    }
    if (lowerPool.length < 3) return null;

    bestCard = candidateBest;
    distractors = getRandomElements(lowerPool, 3);
  } else {
    // Strict intrinsic limited heuristic when 17Lands is ineligible or unreleased (< 2 weeks old)
    const sample = getRandomElements(cards, Math.min(14, cards.length));
    const sorted = [...sample].sort((a, b) => getIntrinsicCardPower(b) - getIntrinsicCardPower(a));
    const candidateBest = sorted[0];
    const bestScore = getIntrinsicCardPower(candidateBest);

    let lowerPool = sorted.slice(1).filter(c => bestScore - getIntrinsicCardPower(c) >= 10);
    if (lowerPool.length < 3) {
      lowerPool = sorted.slice(1).filter(c => bestScore > getIntrinsicCardPower(c));
    }
    if (lowerPool.length < 3) {
      lowerPool = sorted.slice(1);
    }
    if (lowerPool.length < 3) return null;

    bestCard = candidateBest;
    distractors = getRandomElements(lowerPool, 3);
  }

  if (!bestCard || distractors.length < 3) return null;

  // Shuffle pack cards once so packCards order and options order stay 1-to-1 aligned
  const packCards = shuffle([bestCard, ...distractors]);

  const options: QuizOption[] = packCards.map((c) => {
    const wr = is17LandsEligible ? landsData?.cards?.[c.name]?.win_rate : undefined;
    const isBest = c.id === bestCard!.id;
    return {
      id: c.id,
      label: c.name,
      description: `${c.type_line} • ${c.rarity.toUpperCase()}`,
      revealNote: typeof wr === 'number' ? `${(wr * 100).toFixed(1)}% GIH WR` : undefined,
      manaCost: c.mana_cost,
      isCorrect: isBest,
    };
  });

  const bestWr = is17LandsEligible ? landsData?.cards?.[bestCard.name]?.win_rate : undefined;
  const rationale = typeof bestWr === 'number'
    ? `${bestCard.name} leads this pack at ${(bestWr * 100).toFixed(1)}% GIH Win Rate on 17Lands, making it the highest-equity first pick.`
    : `${bestCard.name} (${bestCard.mana_cost || 'Cost N/A'}, ${bestCard.type_line}) is the premier P1P1 choice in this pack due to its raw card efficiency, removal/bomb status, and format impact.`;

  return {
    id: `p1p1_${bestCard.id}_${Date.now()}_${Math.random()}`,
    category: 'p1p1_pick',
    type: 'p1p1_pack',
    title: 'Pack 1, Pick 1 (P1P1) Draft Priority',
    prompt: `You open this booster pack in Draft. Which of these 4 cards is the optimal First Pick?`,
    tacticalContext: `In P1P1, prioritize flexible top-tier bombs and efficient unconditional removal over narrow synergy pieces to stay open.`,
    card: bestCard,
    packCards,
    obfuscation: {
      target: 'none',
      style: 'blur',
    },
    options,
    correctAnswer: bestCard.id,
    explanation: rationale,
  };
}

// 2. 17Lands Trap vs Sleeper Identification
function generateTrapOrSleeperQuestion(
  cards: Card[],
  landsData: SeventeenLandsSetData | null,
  is17LandsEligible: boolean
): QuizQuestion | null {
  if (!is17LandsEligible || !landsData || cards.length < 2) return null;

  // Prefer cards with meaningful 17Lands sample size
  let validCards = cards.filter((c) => {
    const d = landsData.cards?.[c.name];
    return d && (d.game_count || 0) >= 100 && typeof d.win_rate === 'number' && typeof d.avg_seen === 'number';
  });
  if (validCards.length === 0) {
    validCards = cards.filter((c) => {
      const d = landsData.cards?.[c.name];
      return d && (d.game_count || 0) >= 25 && typeof d.win_rate === 'number' && typeof d.avg_seen === 'number';
    });
  }
  if (validCards.length === 0) {
    validCards = cards.filter((c) => {
      const d = landsData.cards?.[c.name];
      return d && (d.game_count || 0) > 0 && typeof d.win_rate === 'number' && typeof d.avg_seen === 'number';
    });
  }
  if (validCards.length === 0) return null;

  const classify = (avgSeen: number, wr: number, relaxed: boolean): 'trap' | 'sleeper' | null => {
    if (!relaxed) {
      if (avgSeen <= 4.2 && wr < 0.535) return 'trap';
      if (avgSeen >= 5.0 && wr >= 0.560) return 'sleeper';
      return null;
    }
    if (avgSeen <= 4.6 && wr <= 0.540) return 'trap';
    if (avgSeen >= 4.8 && wr >= 0.555) return 'sleeper';
    return null;
  };

  let candidates = validCards
    .map((c) => ({ card: c, role: classify(landsData.cards[c.name].avg_seen, landsData.cards[c.name].win_rate, false) }))
    .filter((entry): entry is { card: Card; role: 'trap' | 'sleeper' } => entry.role !== null);

  if (candidates.length === 0) {
    candidates = validCards
      .map((c) => ({ card: c, role: classify(landsData.cards[c.name].avg_seen, landsData.cards[c.name].win_rate, true) }))
      .filter((entry): entry is { card: Card; role: 'trap' | 'sleeper' } => entry.role !== null);
  }

  // Never misclassify random average/unplayable cards when no genuine Trap or Sleeper exists
  if (candidates.length === 0) return null;

  const picked = candidates[Math.floor(Math.random() * candidates.length)];
  const target = picked.card;
  const isTrap = picked.role === 'trap';
  const data = landsData.cards[target.name];

  const wrPercent = (data.win_rate * 100).toFixed(1);
  const alsaFormatted = data.avg_seen.toFixed(1);
  const gamesText = data.game_count ? ` across ${data.game_count.toLocaleString()} games` : '';

  const options: QuizOption[] = [
    {
      id: 'trap',
      label: 'Draft Trap',
      description: 'Overrated — taken early in packs, but underperforms in win rate',
      revealNote: isTrap ? `ALSA ${alsaFormatted} • ${wrPercent}% GIH WR` : undefined,
      isCorrect: isTrap,
    },
    {
      id: 'sleeper',
      label: 'Sleeper',
      description: 'Undervalued — wheels late in packs, but overperforms in win rate',
      revealNote: !isTrap ? `ALSA ${alsaFormatted} • ${wrPercent}% GIH WR` : undefined,
      isCorrect: !isTrap,
    },
  ];

  return {
    id: `trap_sleep_${target.id}_${Date.now()}_${Math.random()}`,
    category: 'trap_or_sleeper',
    type: 'multiple_choice',
    title: '17Lands Trap vs. Sleeper Detection',
    prompt: `According to 17Lands format data, is "${target.name}" a Draft Trap or a Sleeper?`,
    tacticalContext: `Evaluating how a card actually plays versus how early drafters take it separates trophy decks from flashy traps.`,
    card: target,
    obfuscation: {
      target: 'none',
      style: 'blur',
    },
    options,
    correctAnswer: isTrap ? 'trap' : 'sleeper',
    explanation: `"${target.name}" is a ${isTrap ? 'DRAFT TRAP' : 'SLEEPER'}. On 17Lands it has an ALSA of Pick ${alsaFormatted} with a ${wrPercent}% GIH Win Rate${gamesText}.`,
  };
}

// 3. Quadrant Theory: Stabilizer vs Stall-Breaker
function generateQuadrantQuestion(cards: Card[]): QuizQuestion | null {
  const nonLands = cards.filter(c => !c.is_land && !(c.type_line || '').toLowerCase().includes('land'));
  if (nonLands.length < 4) return null;

  const removals = nonLands.filter(c => c.is_removal);
  const stallBreakers = nonLands.filter(c =>
    !c.is_removal &&
    (c.keywords || []).some(k => k === 'Flying' || k === 'Menace') &&
    (c.is_creature ? (Number(c.power) >= 2 || Number.isNaN(Number(c.power))) : true)
  );

  const isBehindScenario = Math.random() > 0.5;

  if (isBehindScenario && removals.length > 0) {
    // Quadrant: When Behind (Stabilizer / Removal)
    const correctCard = removals[Math.floor(Math.random() * removals.length)];
    const nonRemovalPool = nonLands.filter(c =>
      c.id !== correctCard.id &&
      !c.is_removal &&
      !(c.oracle_text || '').toLowerCase().includes('destroy all') &&
      !(c.oracle_text || '').toLowerCase().includes('exile all') &&
      !(c.keywords || []).includes('Lifelink')
    );

    if (nonRemovalPool.length < 3) return null;
    const distractors = getRandomElements(nonRemovalPool, 3);
    const packCards = shuffle([correctCard, ...distractors]);

    const options: QuizOption[] = packCards.map(c => ({
      id: c.id,
      label: c.name,
      description: c.type_line,
      revealNote: c.id === correctCard.id ? 'Direct Removal / Stabilizer' : 'Low Stabilization Impact',
      manaCost: c.mana_cost,
      isCorrect: c.id === correctCard.id,
    }));

    return {
      id: `quad_behind_${correctCard.id}_${Date.now()}_${Math.random()}`,
      category: 'quadrant_role',
      type: 'p1p1_pack',
      title: 'Quadrant Theory: Stabilization When Behind',
      prompt: `You are falling BEHIND on board against an aggressive start. Which of these 4 cards offers the best stabilization?`,
      tacticalContext: `Cards that excel when Behind stop the bleeding by directly answering the opponent's best threat.`,
      card: correctCard,
      packCards,
      obfuscation: { target: 'none', style: 'blur' },
      options,
      correctAnswer: correctCard.id,
      explanation: `${correctCard.name} (${correctCard.mana_cost || 'N/A'}) directly removes or neutralizes an opposing threat to stabilize the board when you are behind.`,
    };
  } else if (stallBreakers.length > 0) {
    // Quadrant: At Parity (Evasive Stall-Breaker)
    const correctCard = stallBreakers[Math.floor(Math.random() * stallBreakers.length)];
    const groundDistractorPool = nonLands.filter(c =>
      c.id !== correctCard.id &&
      !c.is_removal &&
      c.cmc < 5 &&
      !(c.keywords || []).some(k => ['Flying', 'Menace', 'Trample', 'Deathtouch'].includes(k)) &&
      !(c.oracle_text || '').toLowerCase().includes("can't be blocked")
    );

    if (groundDistractorPool.length < 3) return null;
    const distractors = getRandomElements(groundDistractorPool, 3);
    const packCards = shuffle([correctCard, ...distractors]);

    const options: QuizOption[] = packCards.map(c => ({
      id: c.id,
      label: c.name,
      description: c.type_line,
      revealNote: c.id === correctCard.id ? 'Evasive Stall-Breaker' : 'Ground / Low Parity Reach',
      manaCost: c.mana_cost,
      isCorrect: c.id === correctCard.id,
    }));

    return {
      id: `quad_parity_${correctCard.id}_${Date.now()}_${Math.random()}`,
      category: 'quadrant_role',
      type: 'p1p1_pack',
      title: 'Quadrant Theory: Stall-Breakers at Parity',
      prompt: `Both players have clogged the ground with blockers and are stalled at PARITY. Which of these 4 cards breaks the deadlock best?`,
      tacticalContext: `At parity, ground creatures trade off or get brick-walled. Evasion lets you push damage past stalled boards.`,
      card: correctCard,
      packCards,
      obfuscation: { target: 'none', style: 'blur' },
      options,
      correctAnswer: correctCard.id,
      explanation: `${correctCard.name} (${correctCard.mana_cost || 'N/A'}) brings built-in evasion to attack past ground blockers when the board stalls at parity.`,
    };
  }

  return null;
}

// 4. Combat Tricks & Open Mana Blowout Anticipation
function generateCombatTrickQuestion(cards: Card[], trickCards: Card[]): QuizQuestion | null {
  const validTricks = trickCards.filter(c => Boolean(c.mana_cost));
  const pool = validTricks.length >= 1
    ? validTricks
    : cards.filter(c => c.is_instant_speed && Boolean(c.mana_cost) && !c.is_land);
  if (pool.length < 1 || cards.length < 4) return null;

  const target = pool[Math.floor(Math.random() * pool.length)];
  const manaHint = target.mana_cost || '';

  // Distractors must NOT also be instant-speed combat tricks castable with the exact same open mana
  const isNotCompetingTrick = (c: Card) => {
    if (c.id === target.id || c.is_land) return false;
    if ((c.is_combat_trick || c.is_instant_speed) && canBeCastWithOpenMana(c.mana_cost, manaHint)) {
      return false;
    }
    return true;
  };

  // Prefer same-color distractors so players must actually recall the set's open-mana tricks
  const sameColorDistractors = cards.filter(c => isNotCompetingTrick(c) && sharesColor(c, target));
  const fallbackDistractors = cards.filter(c => isNotCompetingTrick(c) && !sharesColor(c, target));

  const pickedSameColor = getRandomElements(sameColorDistractors, 3);
  const distractors = pickedSameColor.length === 3
    ? pickedSameColor
    : [...pickedSameColor, ...getRandomElements(fallbackDistractors, 3 - pickedSameColor.length)];

  if (distractors.length < 3) return null;

  const choices = shuffle([target, ...distractors]);
  const options: QuizOption[] = choices.map((c) => {
    const isInstant = Boolean(c.is_instant_speed || (c.type_line || '').toLowerCase().includes('instant') || (c.keywords || []).includes('Flash'));
    return {
      id: c.id,
      label: c.name,
      // Zero mana cost or oracle text before answering!
      revealNote: `${c.mana_cost || 'N/A'} • ${isInstant ? 'Instant-speed' : (c.type_line || 'Card').split('—')[0].trim()} — ${summarizeOracle(c.oracle_text, 68)}`,
      isCorrect: c.id === target.id,
    };
  });

  return {
    id: `trick_${target.id}_${Date.now()}_${Math.random()}`,
    category: 'combat_tricks',
    type: 'multiple_choice',
    title: 'Combat Trick & Open Mana Anticipation',
    prompt: `Your opponent has ${manaHint} untapped during combat. Which card from this set is an instant-speed combat trick they can cast right now?`,
    tacticalContext: `Recognizing live instant-speed tricks from opponent open mana before declaring attacks or blocks prevents game-losing blowouts.`,
    card: target,
    hideCardBeforeAnswer: true,
    obfuscation: {
      target: 'name_and_cost',
      style: 'blur',
      customOverlayText: 'Combat Trick Concealed',
    },
    options,
    correctAnswer: target.id,
    explanation: `${target.name} costs ${target.mana_cost}. ${target.oracle_text || ''}`,
    manaFilterHint: target.mana_cost,
  };
}

// 5. Instant vs Sorcery Speed
function generateInstantSpeedQuestion(cards: Card[]): QuizQuestion | null {
  const spells = cards.filter((c) => {
    if (c.is_creature || c.is_land) return false;
    const tl = (c.type_line || '').toLowerCase();
    const hasInstant = tl.includes('instant');
    const hasSorcery = tl.includes('sorcery');
    // Exclude split Instant // Sorcery cards that match both
    return hasInstant !== hasSorcery;
  });
  if (spells.length === 0) return null;

  const target = spells[Math.floor(Math.random() * spells.length)];
  const isInstant = (target.type_line || '').toLowerCase().includes('instant');

  const options: QuizOption[] = [
    { id: 'instant', label: 'Instant Speed', description: 'Can be cast on opponent\'s turn or during combat', isCorrect: isInstant },
    { id: 'sorcery', label: 'Sorcery Speed', description: 'Main phase only with an empty stack', isCorrect: !isInstant },
  ];

  return {
    id: `speed_${target.id}_${Date.now()}_${Math.random()}`,
    category: 'instant_speed',
    type: 'multiple_choice',
    title: 'Speed & Cast Timing Verification',
    prompt: `Is "${target.name}" an Instant or a Sorcery?`,
    tacticalContext: `Mistaking a sorcery for an instant can cost you a game when sequencing removal or holding up mana for combat.`,
    card: target,
    obfuscation: {
      target: 'type_and_text',
      style: 'blur',
      customOverlayText: 'Type & Rules Concealed',
    },
    options,
    correctAnswer: isInstant ? 'instant' : 'sorcery',
    explanation: `${target.name} is a ${target.type_line} (${target.mana_cost || 'N/A'}). ${summarizeOracle(target.oracle_text, 120)}`,
  };
}

// 6. Mana Cost, Curve & Splashability
function generateManaCostAndSplashQuestion(cards: Card[]): QuizQuestion | null {
  const pool = cards.filter(c => c.mana_cost && c.mana_cost.length > 0 && !c.is_land);
  if (pool.length < 4) return null;

  const isSplashQuestion = Math.random() > 0.5;

  if (isSplashQuestion) {
    // Strictly monocolored non-land spells with unambiguous splashability
    const splashCandidates = pool.filter((c) => {
      const colors = c.colors || [];
      if (colors.length !== 1) return false;
      const parsed = parseManaCost(c.mana_cost);
      if (parsed.hasHybridOrX) return false;
      const totalColoredPips = Object.values(parsed.pips).reduce((a, b) => a + b, 0);
      if (totalColoredPips === 0) return false;

      const isClearSafeSplash =
        totalColoredPips === 1 &&
        c.cmc >= 3 &&
        (c.is_removal || c.rarity === 'rare' || c.rarity === 'mythic' || c.cmc >= 4);
      const isClearBadSplash = totalColoredPips >= 2 || c.cmc <= 2;

      return isClearSafeSplash || isClearBadSplash;
    });

    if (splashCandidates.length === 0) return null;

    const target = splashCandidates[Math.floor(Math.random() * splashCandidates.length)];
    const parsed = parseManaCost(target.mana_cost);
    const totalColoredPips = Object.values(parsed.pips).reduce((a, b) => a + b, 0);
    const hasDoublePips = totalColoredPips >= 2;
    const isSplashable = !hasDoublePips && target.cmc >= 3;

    const options: QuizOption[] = [
      {
        id: 'yes_splash',
        label: 'Yes — Safe Splash',
        isCorrect: isSplashable,
      },
      {
        id: 'no_splash',
        label: 'No — Too Demanding to Splash',
        isCorrect: !isSplashable,
      },
    ];

    return {
      id: `splash_${target.id}_${Date.now()}_${Math.random()}`,
      category: 'mana_cost_and_splash',
      type: 'multiple_choice',
      title: 'Mana Base Math & Splashability',
      prompt: `You are drafting a 2-color deck with 3 fixing sources for a splash color. Should you splash "${target.name}"?`,
      tacticalContext: `Evaluate both the colored pip commitment and when in the game you need to cast this card on curve.`,
      card: target,
      obfuscation: { target: 'none', style: 'blur' },
      options,
      correctAnswer: isSplashable ? 'yes_splash' : 'no_splash',
      explanation: `${target.name} costs ${target.mana_cost} (CMC ${target.cmc}). By Frank Karsten's mana math, it is ${
        isSplashable ? 'SAFE' : 'NOT SAFE'
      } to splash off 3 sources because ${
        hasDoublePips
          ? 'double colored pips require ~7+ sources to cast reliably'
          : target.cmc <= 2
          ? 'early 1–2 drops lose most of their value when stuck in hand waiting for a splash land'
          : 'a single colored pip on a mid/late-game impact spell is well supported by 3 sources'
      }.`,
    };
  } else {
    // Exact Mana Cost Recall (deduplicated realistic mana costs)
    const target = pool[Math.floor(Math.random() * pool.length)];
    const targetCost = target.mana_cost!;

    // Prefer same-color and nearby-CMC distractors with strictly unique mana_cost strings
    const sameColorNearby = pool.filter(c =>
      c.mana_cost &&
      c.mana_cost !== targetCost &&
      sharesColor(c, target) &&
      Math.abs(c.cmc - target.cmc) <= 2
    );
    const otherDistinct = pool.filter(c => c.mana_cost && c.mana_cost !== targetCost);

    const uniqueCosts: string[] = [];
    const seen = new Set<string>([targetCost]);

    for (const c of shuffle(sameColorNearby)) {
      if (c.mana_cost && !seen.has(c.mana_cost)) {
        seen.add(c.mana_cost);
        uniqueCosts.push(c.mana_cost);
        if (uniqueCosts.length >= 3) break;
      }
    }
    if (uniqueCosts.length < 3) {
      for (const c of shuffle(otherDistinct)) {
        if (c.mana_cost && !seen.has(c.mana_cost)) {
          seen.add(c.mana_cost);
          uniqueCosts.push(c.mana_cost);
          if (uniqueCosts.length >= 3) break;
        }
      }
    }

    if (uniqueCosts.length < 3) return null;

    const options: QuizOption[] = shuffle([
      { id: targetCost, label: targetCost, manaCost: targetCost, isCorrect: true },
      ...uniqueCosts.map(cost => ({ id: cost, label: cost, manaCost: cost, isCorrect: false })),
    ]);

    return {
      id: `cost_${target.id}_${Date.now()}_${Math.random()}`,
      category: 'mana_cost_and_splash',
      type: 'multiple_choice',
      title: 'Exact Mana Cost & Curve Memorization',
      prompt: `What is the exact casting cost of "${target.name}"?`,
      tacticalContext: `Knowing exact casting costs lets you plan double-spell turns and anticipate opponent open mana.`,
      card: target,
      obfuscation: {
        target: 'mana_cost',
        style: 'blur',
        customOverlayText: 'Mana Cost Concealed',
      },
      options,
      correctAnswer: targetCost,
      explanation: `${target.name} costs exactly ${targetCost} (Mana Value ${target.cmc}).`,
    };
  }
}

// 7. Power / Toughness & Combat Math
function generatePowerToughnessQuestion(cards: Card[]): QuizQuestion | null {
  const creatures = cards.filter(
    c => /^\d+$/.test(c.power || '') && /^\d+$/.test(c.toughness || '')
  );
  if (creatures.length < 1) return null;

  const target = creatures[Math.floor(Math.random() * creatures.length)];
  const p = Number(target.power);
  const t = Number(target.toughness);
  const correctPT = `${p}/${t}`;

  const candidateVariations = [
    `${p + 1}/${t}`,
    `${p}/${t + 1}`,
    ...(p > 0 ? [`${p - 1}/${t}`] : [`${p}/${t + 2}`]),
    ...(t > 1 ? [`${p}/${t - 1}`] : [`${p + 1}/${t + 1}`]),
    ...(p !== t && t > 0 ? [`${t}/${p}`] : []),
    `${p + 1}/${t + 1}`,
    `${p + 2}/${t}`,
  ];

  const dummySet = new Set<string>();
  for (const v of shuffle(candidateVariations)) {
    if (v !== correctPT) dummySet.add(v);
    if (dummySet.size >= 3) break;
  }

  if (dummySet.size < 3) return null;

  const options: QuizOption[] = shuffle([
    { id: correctPT, label: correctPT, isCorrect: true },
    ...Array.from(dummySet).map(pt => ({ id: pt, label: pt, isCorrect: false })),
  ]);

  return {
    id: `pt_${target.id}_${Date.now()}_${Math.random()}`,
    category: 'power_toughness',
    type: 'multiple_choice',
    title: 'Base Power & Toughness Combat Sizing',
    prompt: `What are the base Power and Toughness of "${target.name}"?`,
    tacticalContext: `Remembering creature stat lines is critical when planning attacks, multi-blocks, and burn thresholds.`,
    card: target,
    obfuscation: {
      target: 'power_toughness',
      style: 'whiteout',
      customOverlayText: '? / ?',
    },
    options,
    correctAnswer: correctPT,
    explanation: `${target.name} is a ${correctPT} ${target.type_line}.`,
  };
}

// 8. Archetype Strategy & Signpost Mechanics (Set-Aware via wotcArchetypes.ts)
const COLOR_AND_GUILD_WORDS_REGEX = /\b(Azorius|Dimir|Rakdos|Gruul|Selesnya|Orzhov|Izzet|Golgari|Boros|Simic|Silverquill|Prismari|Witherbloom|Lorehold|Quandrix|White|Blue|Black|Red|Green|WU|UB|BR|RG|GW|WB|UR|BG|RW|GU)\b[:\-\s•]*/gi;

function sanitizeArchetypeOptionLabel(rawLabel: string): string {
  const cleaned = rawLabel
    .replace(COLOR_AND_GUILD_WORDS_REGEX, '')
    .replace(/^[\s•\-–—:/]+|[\s•\-–—:/]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || rawLabel.trim();
}

function generateArchetypeEngineQuestion(cards: Card[], setCode: string): QuizQuestion | null {
  const setArchetypes = getWOTCArchetypesForSet(setCode, cards);
  if (setArchetypes.length < 4) return null;

  const matchArchetypeForCard = (card: Card) => {
    const colors = card.colors || [];
    if (colors.length !== 2) return null;
    return setArchetypes.find(
      arch => colors.includes(arch.colors[0] as MTGColor) && colors.includes(arch.colors[1] as MTGColor)
    ) || null;
  };

  // Prefer 2-color uncommon signposts, falling back to any 2-color card in the set
  let signposts = cards.filter(c => c.rarity === 'uncommon' && matchArchetypeForCard(c) !== null);
  if (signposts.length === 0) {
    signposts = cards.filter(c => matchArchetypeForCard(c) !== null);
  }
  if (signposts.length === 0) return null;

  const target = signposts[Math.floor(Math.random() * signposts.length)];
  const matchedArch = matchArchetypeForCard(target);
  if (!matchedArch) return null;

  const correctLabel = sanitizeArchetypeOptionLabel(matchedArch.headline || matchedArch.name);
  if (!correctLabel) return null;

  const distractorLabels: string[] = [];
  const seenLabels = new Set<string>([correctLabel.toLowerCase()]);

  for (const arch of shuffle(setArchetypes)) {
    if (arch.code === matchedArch.code) continue;
    const label = sanitizeArchetypeOptionLabel(arch.headline || arch.name);
    if (label && !seenLabels.has(label.toLowerCase())) {
      seenLabels.add(label.toLowerCase());
      distractorLabels.push(label);
      if (distractorLabels.length >= 3) break;
    }
  }

  if (distractorLabels.length < 3) return null;

  const options: QuizOption[] = shuffle([
    { id: matchedArch.code, label: correctLabel, revealNote: `${matchedArch.guildName || matchedArch.code} (${matchedArch.code})`, isCorrect: true },
    ...distractorLabels.map((lbl, idx) => ({ id: `arch_dist_${idx}_${lbl}`, label: lbl, isCorrect: false })),
  ]);

  return {
    id: `arch_engine_${target.id}_${Date.now()}_${Math.random()}`,
    category: 'archetype_engine',
    type: 'multiple_choice',
    title: 'Draft Archetype Strategy',
    prompt: `Which ${setCode.toUpperCase()} draft archetype theme does "${target.name}" anchor?`,
    tacticalContext: `Knowing each signpost's core theme helps you read open lanes and draft synergistic enablers and payoffs.`,
    card: target,
    obfuscation: {
      target: 'oracle_text',
      style: 'blur',
      customOverlayText: 'Rules Text Concealed',
    },
    options,
    correctAnswer: matchedArch.code,
    explanation: `"${target.name}" anchors ${matchedArch.guildName || matchedArch.code} (${matchedArch.headline || matchedArch.name}). Rules text: ${summarizeOracle(target.oracle_text, 150)}`,
  };
}

// 9. 17Lands Head-to-Head Win Rate Comparison
function generateCardEvaluationQuestion(
  cards: Card[],
  landsData: SeventeenLandsSetData | null,
  is17LandsEligible: boolean
): QuizQuestion | null {
  if (!is17LandsEligible || !landsData || cards.length < 2) return null;

  // Prefer cards with reliable 17Lands sample size
  let validCards = cards.filter((c) => {
    const d = landsData.cards?.[c.name];
    return d && (d.game_count || 0) >= 200 && typeof d.win_rate === 'number';
  });
  if (validCards.length < 2) {
    validCards = cards.filter((c) => {
      const d = landsData.cards?.[c.name];
      return d && (d.game_count || 0) >= 50 && typeof d.win_rate === 'number';
    });
  }
  if (validCards.length < 2) {
    validCards = cards.filter((c) => {
      const d = landsData.cards?.[c.name];
      return d && (d.game_count || 0) > 0 && typeof d.win_rate === 'number';
    });
  }
  if (validCards.length < 2) return null;

  const sample = getRandomElements(validCards, Math.min(20, validCards.length));

  const findPair = (minGap: number, maxRarityDiff: number): [Card, Card] | null => {
    for (let i = 0; i < sample.length; i++) {
      for (let j = i + 1; j < sample.length; j++) {
        const c1 = sample[i];
        const c2 = sample[j];
        const r1 = landsData.cards[c1.name]?.win_rate;
        const r2 = landsData.cards[c2.name]?.win_rate;
        const rarityDiff = Math.abs((RARITY_ORDER[c1.rarity] ?? 0) - (RARITY_ORDER[c2.rarity] ?? 0));

        if (
          typeof r1 === 'number' &&
          typeof r2 === 'number' &&
          Math.abs(r1 - r2) >= minGap &&
          rarityDiff <= maxRarityDiff
        ) {
          return [c1, c2];
        }
      }
    }
    return null;
  };

  // Prefer same-rarity duels with >= 2.5% WR gap, relaxing gracefully if needed
  const pair =
    findPair(0.025, 0) ||
    findPair(0.025, 1) ||
    findPair(0.020, 3);

  if (!pair) return null;

  const [cardA, cardB] = pair;
  const ratingA = landsData.cards[cardA.name].win_rate;
  const ratingB = landsData.cards[cardB.name].win_rate;

  const aIsBetter = ratingA >= ratingB;
  const bestCard = aIsBetter ? cardA : cardB;
  const wrA = (ratingA * 100).toFixed(1);
  const wrB = (ratingB * 100).toFixed(1);

  const options: QuizOption[] = [
    { id: cardA.id, label: cardA.name, manaCost: cardA.mana_cost, revealNote: `${wrA}% GIH WR`, isCorrect: aIsBetter },
    { id: cardB.id, label: cardB.name, manaCost: cardB.mana_cost, revealNote: `${wrB}% GIH WR`, isCorrect: !aIsBetter },
  ];

  return {
    id: `eval_${cardA.id}_${cardB.id}_${Date.now()}_${Math.random()}`,
    category: 'card_evaluation',
    type: 'head_to_head',
    title: '17Lands Head-to-Head Card Power Duel',
    prompt: `Between these two cards in Limited, which one achieves a higher Game-In-Hand Win Rate (GIH WR) on 17Lands?`,
    tacticalContext: `Testing your intuition against 17Lands win rates sharpens card evaluation across close picks.`,
    card: cardA,
    comparisonCard: cardB,
    obfuscation: {
      target: 'none',
      style: 'blur',
    },
    options,
    correctAnswer: bestCard.id,
    explanation: `${bestCard.name} has a ${aIsBetter ? wrA : wrB}% GIH Win Rate on 17Lands, whereas ${!aIsBetter ? cardA.name : cardB.name} sits at ${!aIsBetter ? wrA : wrB}%.`,
  };
}

// 10. Removal to Play Around (Open Mana & Threat Recognition)
function generateRemovalToPlayAroundQuestion(cards: Card[]): QuizQuestion | null {
  const threats = getSetThreatCards(cards);
  if (threats.length === 0) return null;

  const removalThreats = threats.filter((t) =>
    t.card.is_removal ||
    t.classification.mechanism === 'Burn' ||
    t.classification.mechanism === 'Destroy' ||
    t.classification.mechanism === 'Exile' ||
    t.classification.mechanism === '-N/-N' ||
    t.classification.mechanism === 'Fight/Bite' ||
    t.classification.mechanism === 'Bounce' ||
    t.classification.mechanism === 'Counterspell' ||
    t.classification.mechanism === 'Pacifism' ||
    t.classification.mechanism === 'Sweeper'
  );

  const pool = removalThreats.length > 0 ? removalThreats : threats;
  const instantThreats = pool.filter((t) => t.classification.isInstantOrFlash && Boolean(t.card.mana_cost));
  const instantThreatIds = new Set(instantThreats.map(t => t.card.id));

  // 60% of the time, drill Open Mana Instant-Speed Blowout Anticipation if instant threats exist
  if (instantThreats.length >= 1 && cards.length >= 4 && Math.random() < 0.6) {
    const target = instantThreats[Math.floor(Math.random() * instantThreats.length)];
    const manaHint = target.card.mana_cost || '';

    // Exclude any OTHER instant-speed removal/interaction castable with the same open mana
    const isValidDistractor = (c: Card) => {
      if (c.id === target.card.id || c.is_land) return false;
      const isLiveInstantThreat =
        (instantThreatIds.has(c.id) || c.is_instant_speed) &&
        canBeCastWithOpenMana(c.mana_cost, manaHint);
      return !isLiveInstantThreat;
    };

    const sameColorSorceryRemoval = cards.filter(c =>
      isValidDistractor(c) &&
      sharesColor(c, target.card) &&
      (c.type_line || '').toLowerCase().includes('sorcery') &&
      (c.is_removal || /destroy|exile|damage|-\d+\/-\d+/i.test(c.oracle_text || ''))
    );
    const sameColorOther = cards.filter(c => isValidDistractor(c) && sharesColor(c, target.card));
    const anyOther = cards.filter(c => isValidDistractor(c));

    const pickedIds = new Set<string>([target.card.id]);
    const distractors: Card[] = [];
    for (const bucket of [sameColorSorceryRemoval, sameColorOther, anyOther]) {
      for (const c of shuffle(bucket)) {
        if (!pickedIds.has(c.id)) {
          pickedIds.add(c.id);
          distractors.push(c);
          if (distractors.length >= 3) break;
        }
      }
      if (distractors.length >= 3) break;
    }

    if (distractors.length < 3) return null;

    const choices = shuffle([target.card, ...distractors]);
    const options: QuizOption[] = choices.map((c) => {
      const isTarget = c.id === target.card.id;
      const isInstant = Boolean(
        isTarget ||
        instantThreatIds.has(c.id) ||
        (c.type_line || '').toLowerCase().includes('instant') ||
        (c.keywords || []).includes('Flash')
      );
      const summary = isTarget ? target.classification.shortSummary : summarizeOracle(c.oracle_text, 64);
      return {
        id: c.id,
        label: c.name,
        // ZERO "Instant:" / "Sorcery:" prefixes, ZERO mana costs, ZERO oracle text before answering!
        revealNote: `${c.mana_cost || 'N/A'} • ${isInstant ? 'Instant-speed' : (c.type_line || 'Sorcery').split('—')[0].trim()} — ${summary}`,
        isCorrect: isTarget,
      };
    });

    return {
      id: `removal_blowout_${target.card.id}_${Date.now()}_${Math.random()}`,
      category: 'removal_to_play_around',
      type: 'multiple_choice',
      title: 'Removal to Play Around (Open Mana Threat)',
      prompt: `Your opponent passes with ${manaHint} untapped as you declare your attack. Which card from this set is an instant-speed removal spell they can cast right now?`,
      tacticalContext: `Walking creatures or aura/pump spells into live instant-speed removal is the fastest way to suffer a 2-for-1 blowout.`,
      card: target.card,
      hideCardBeforeAnswer: true,
      obfuscation: {
        target: 'name_and_cost',
        style: 'blur',
        customOverlayText: 'Removal Threat Concealed',
      },
      options,
      correctAnswer: target.card.id,
      explanation: `${target.card.name} costs ${target.card.mana_cost} and operates at instant speed (${target.classification.shortSummary}).`,
      manaFilterHint: target.card.mana_cost,
    };
  }

  // 40% of the time, drill Timing & Speed (mask BOTH type line and rules text so Flash / Instant text can't leak!)
  const timingPool = pool.filter((t) => {
    const tl = (t.card.type_line || '').toLowerCase();
    return !(tl.includes('instant') && tl.includes('sorcery'));
  });
  if (timingPool.length === 0) return null;

  const target = timingPool[Math.floor(Math.random() * timingPool.length)];
  const isInstant = target.classification.isInstantOrFlash;

  const options: QuizOption[] = [
    {
      id: 'instant',
      label: 'Instant Speed',
      description: 'Can be cast on your turn / during combat to disrupt attacks',
      isCorrect: isInstant,
    },
    {
      id: 'sorcery',
      label: 'Sorcery Speed',
      description: 'Only castable on opponent’s main phase — cannot disrupt combat',
      isCorrect: !isInstant,
    },
  ];

  return {
    id: `removal_speed_${target.card.id}_${Date.now()}_${Math.random()}`,
    category: 'removal_to_play_around',
    type: 'multiple_choice',
    title: 'Removal to Play Around (Speed & Timing)',
    prompt: `Your opponent has "${target.card.name}" (${target.card.mana_cost || 'N/A'}) in hand with open mana. Can they cast it on YOUR turn during combat, or is it Sorcery speed?`,
    tacticalContext: `Knowing whether key removal is Instant or Sorcery speed dictates when you can safely attack or deploy combat tricks.`,
    card: target.card,
    obfuscation: {
      target: 'type_and_text',
      style: 'blur',
      customOverlayText: 'Speed & Rules Concealed',
    },
    options,
    correctAnswer: isInstant ? 'instant' : 'sorcery',
    explanation: `${target.card.name} is a ${target.card.type_line} (${target.card.mana_cost || 'N/A'}). ${target.classification.shortSummary}. ${
      isInstant
        ? 'Because it operates at instant speed, you must play around it during combat.'
        : 'Because it is sorcery speed, you do NOT have to worry about it blowing you out mid-combat.'
    }`,
  };
}

export function generateQuiz(
  allCards: Card[],
  settings: QuizSettings,
  landsData: SeventeenLandsSetData | null,
  missedCardIds?: Set<string>,
  fallbackReleasedAt?: string
): QuizQuestion[] {
  const setCodeUpper = settings.setCode.toUpperCase();

  // Strict Set Isolation Guarantee
  let cardPool = allCards.filter(c => c.set.toUpperCase() === setCodeUpper);
  if (cardPool.length === 0) {
    cardPool = [...allCards];
  }

  if (settings.rarities && settings.rarities.length > 0) {
    const rarityFiltered = cardPool.filter(c => settings.rarities.includes(c.rarity));
    if (rarityFiltered.length > 0) {
      cardPool = rarityFiltered;
    }
  }

  if (settings.onlyMissedCards && missedCardIds && missedCardIds.size > 0) {
    const filteredMissed = cardPool.filter(c => missedCardIds.has(`${c.set}_${c.id}`));
    if (filteredMissed.length >= 2) {
      cardPool = filteredMissed;
    }
  }

  // Strict 17Lands Maturity Check (< 2 weeks since release or unreleased = strictly ineligible)
  const effectiveReleasedAt = settings.releasedAt || fallbackReleasedAt;
  const is17LandsEligible = is17LandsEligibleForSet(effectiveReleasedAt, landsData, settings.setCode, cardPool);

  const trickCards = cardPool.filter(c => c.is_combat_trick);

  const generators: Record<QuestionCategory, () => QuizQuestion | null> = {
    p1p1_pick: () => generateP1P1Question(cardPool, landsData, is17LandsEligible),
    trap_or_sleeper: () => generateTrapOrSleeperQuestion(cardPool, landsData, is17LandsEligible),
    quadrant_role: () => generateQuadrantQuestion(cardPool),
    combat_tricks: () => generateCombatTrickQuestion(cardPool, trickCards),
    instant_speed: () => generateInstantSpeedQuestion(cardPool),
    mana_cost_and_splash: () => generateManaCostAndSplashQuestion(cardPool),
    power_toughness: () => generatePowerToughnessQuestion(cardPool),
    archetype_engine: () => generateArchetypeEngineQuestion(cardPool, setCodeUpper),
    removal_to_play_around: () => generateRemovalToPlayAroundQuestion(cardPool),
    card_evaluation: () => generateCardEvaluationQuestion(cardPool, landsData, is17LandsEligible),
  };

  const rawSelectedCategories = settings.categories.length > 0
    ? settings.categories
    : (Object.keys(generators) as QuestionCategory[]);

  // Strict exclusion of 17Lands categories when ineligible (< 2 weeks old, unreleased, or no authentic data)
  const selectedCategories = rawSelectedCategories.filter((cat) => {
    if (!is17LandsEligible && (cat === 'trap_or_sleeper' || cat === 'card_evaluation')) {
      return false;
    }
    return true;
  });

  const activeCategories = selectedCategories.length > 0
    ? selectedCategories
    : (['p1p1_pick', 'combat_tricks', 'instant_speed', 'quadrant_role', 'removal_to_play_around'] as QuestionCategory[]);

  const questions: QuizQuestion[] = [];
  const targetCount = settings.questionCount > 0 ? settings.questionCount : Math.min(30, cardPool.length);

  let attempts = 0;
  while (questions.length < targetCount && attempts < targetCount * 10) {
    attempts++;
    const cat = activeCategories[Math.floor(Math.random() * activeCategories.length)];
    const gen = generators[cat];
    if (gen) {
      const q = gen();
      if (q && !questions.some(existing => existing.card.id === q.card.id && existing.category === q.category)) {
        questions.push(q);
      }
    }
  }

  return questions;
}
