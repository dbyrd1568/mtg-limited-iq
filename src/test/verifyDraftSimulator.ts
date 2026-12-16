import assert from 'node:assert/strict';
import {
  Card,
  MTGColor,
  MTGRarity,
  SeventeenLandsCardRating,
  SeventeenLandsSetData,
  UserCardEvaluation,
} from '../types/mtg';
import {
  botChooseCard,
  createDraftBenchmarkContext,
  createDraftBot,
  createFullDraftSession,
  formatPoolForMTGA,
  generateMidDraftScenario,
  generatePlayBoosterPack,
  generateRankThePackDrill,
  getCardBenchmarkInfo,
  gradeDraftPick,
  gradePackOrder,
  isCardLand,
  scoreCardInContext,
  submitFullDraftPick,
} from '../services/draftSimulator';
import { isBasicLand } from '../services/scryfall';
import { normalizeQuizSubtab, normalizeTab, parseAppUrlParams } from '../services/urlParams';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCard(overrides: Partial<Card> & { id: string; name: string; rarity: MTGRarity }): Card {
  return {
    set: 'tst',
    set_name: 'Synthetic Test Set',
    collector_number: overrides.id.replace(/\D/g, '') || '1',
    mana_cost: '{2}',
    cmc: 2,
    type_line: 'Creature — Construct',
    oracle_text: '',
    colors: [],
    color_identity: [],
    keywords: [],
    booster: true,
    is_creature: true,
    is_land: false,
    is_removal: false,
    ...overrides,
  };
}

function makeRating(name: string, winRate: number, avgSeen: number, iwd = 0.02): SeventeenLandsCardRating {
  return {
    name,
    color: 'C',
    rarity: 'common',
    seen_count: 5000,
    avg_seen: avgSeen,
    pick_rate: 0.25,
    game_count: 3500,
    win_rate: winRate,
    iwd,
  };
}

function buildSyntheticSet(): { cards: Card[]; landsData: SeventeenLandsSetData } {
  const colors: MTGColor[] = ['W', 'U', 'B', 'R', 'G'];
  const cards: Card[] = [];
  const ratingMap: Record<string, SeventeenLandsCardRating> = {};
  let seq = 1;

  // 5 basic lands (must be excluded from all generated packs)
  for (const [name, c] of [
    ['Plains', 'W'],
    ['Island', 'U'],
    ['Swamp', 'B'],
    ['Mountain', 'R'],
    ['Forest', 'G'],
  ] as const) {
    cards.push(
      makeCard({
        id: `basic-${seq++}`,
        name,
        rarity: 'common',
        mana_cost: '',
        cmc: 0,
        type_line: `Basic Land — ${name}`,
        colors: [],
        color_identity: [c],
        is_creature: false,
        is_land: true,
      })
    );
  }

  const addBatch = (count: number, rarity: MTGRarity, wrStart: number, wrStep: number, alsaStart: number) => {
    for (let i = 0; i < count; i++) {
      const c = colors[i % colors.length];
      const cmc = 2 + (i % 5);
      const generic = Math.max(0, cmc - 1);
      const isRem = rarity !== 'mythic' && i % 7 === 0;
      const name = `Synth ${rarity} ${c} ${i + 1}`;
      const id = `c-${seq++}`;
      cards.push(
        makeCard({
          id,
          name,
          rarity,
          collector_number: String(seq),
          mana_cost: `${generic > 0 ? `{${generic}}` : ''}{${c}}`,
          cmc,
          type_line: isRem ? 'Instant' : 'Creature — Soldier',
          oracle_text: isRem ? 'Destroy target creature.' : '',
          power: isRem ? undefined : String(cmc),
          toughness: isRem ? undefined : String(cmc),
          colors: [c],
          color_identity: [c],
          is_creature: !isRem,
          is_removal: isRem,
          is_instant_speed: isRem,
        })
      );
      const wr = Number((wrStart - i * wrStep).toFixed(4));
      const alsa = Number(Math.min(13.5, Math.max(1.1, alsaStart + i * 0.14)).toFixed(2));
      ratingMap[name] = makeRating(name, wr, alsa, Number(((wr - 0.54) * 0.7).toFixed(4)));
    }
  };

  addBatch(8, 'mythic', 0.645, 0.008, 1.2);
  addBatch(20, 'rare', 0.625, 0.005, 1.5);
  addBatch(30, 'uncommon', 0.595, 0.003, 2.8);
  addBatch(60, 'common', 0.575, 0.0018, 4.2);

  // Add 1 non-booster promo duplicate of the first rare (must deduplicate to booster printing)
  cards.push(
    makeCard({
      id: 'promo-dup-rare-1',
      name: 'Synth rare W 1',
      rarity: 'rare',
      collector_number: '999',
      booster: false,
      promo: true,
      mana_cost: '{1}{W}',
      cmc: 2,
      colors: ['W'],
      color_identity: ['W'],
    })
  );

  // Add a land-heavy realistic land suite (10 common duals + 1 common utility, 5 uncommon, 10 rare, 1 mythic)
  // mirroring high-land Play Booster sets so collation invariants are stress-tested.
  const dualPairs: [MTGColor, MTGColor][] = [
    ['W', 'U'], ['U', 'B'], ['B', 'R'], ['R', 'G'], ['G', 'W'],
    ['W', 'B'], ['U', 'R'], ['B', 'G'], ['R', 'W'], ['G', 'U'],
  ];
  for (const [c1, c2] of dualPairs) {
    const cName = `Synth ${c1}${c2} Common Dual`;
    cards.push(
      makeCard({
        id: `c-${seq++}`,
        name: cName,
        rarity: 'common',
        collector_number: String(seq),
        mana_cost: '',
        cmc: 0,
        type_line: 'Land',
        oracle_text: `This land enters tapped. {T}: Add {${c1}} or {${c2}}.`,
        colors: [],
        color_identity: [c1, c2],
        is_creature: false,
        is_land: true,
      })
    );
    ratingMap[cName] = makeRating(cName, 0.535, 7.5, -0.002);

    const rName = `Synth ${c1}${c2} Rare Dual`;
    cards.push(
      makeCard({
        id: `c-${seq++}`,
        name: rName,
        rarity: 'rare',
        collector_number: String(seq),
        mana_cost: '',
        cmc: 0,
        type_line: 'Land',
        oracle_text: `As this land enters, you may pay 2 life. {T}: Add {${c1}} or {${c2}}.`,
        colors: [],
        color_identity: [c1, c2],
        is_creature: false,
        is_land: true,
      })
    );
    ratingMap[rName] = makeRating(rName, 0.555, 2.6, 0.005);
  }
  const commonUtilLand = makeCard({
    id: `c-${seq++}`,
    name: 'Synth Common Fetch',
    rarity: 'common',
    collector_number: String(seq),
    mana_cost: '',
    cmc: 0,
    type_line: 'Land',
    oracle_text: '{T}, Sacrifice this land: Search your library for a basic land card.',
    colors: [],
    color_identity: [],
    is_creature: false,
    is_land: true,
  });
  cards.push(commonUtilLand);
  ratingMap[commonUtilLand.name] = makeRating(commonUtilLand.name, 0.53, 8.2, -0.004);

  for (let i = 0; i < 5; i++) {
    const uName = `Synth Uncommon Land ${i + 1}`;
    cards.push(
      makeCard({
        id: `c-${seq++}`,
        name: uName,
        rarity: 'uncommon',
        collector_number: String(seq),
        mana_cost: '',
        cmc: 0,
        type_line: 'Land',
        oracle_text: '{T}: Add {C}.',
        colors: [],
        color_identity: [],
        is_creature: false,
        is_land: true,
      })
    );
    ratingMap[uName] = makeRating(uName, 0.54, 6.2, 0.001);
  }
  const mLand = makeCard({
    id: `c-${seq++}`,
    name: 'Synth Mythic Land',
    rarity: 'mythic',
    collector_number: String(seq),
    mana_cost: '',
    cmc: 0,
    type_line: 'Legendary Land',
    oracle_text: '{T}: Add {C}.',
    colors: [],
    color_identity: [],
    is_creature: false,
    is_land: true,
  });
  cards.push(mLand);
  ratingMap[mLand.name] = makeRating(mLand.name, 0.58, 1.9, 0.02);

  // Add a few colorless artifacts
  for (let i = 0; i < 4; i++) {
    const name = `Synth Artifact ${i + 1}`;
    cards.push(
      makeCard({
        id: `c-${seq++}`,
        name,
        rarity: 'common',
        collector_number: String(seq),
        mana_cost: '{3}',
        cmc: 3,
        type_line: 'Artifact Creature — Golem',
        colors: [],
        color_identity: [],
        is_creature: true,
      })
    );
    ratingMap[name] = makeRating(name, 0.525 + i * 0.006, 8.0 - i * 0.4, 0.0);
  }

  return {
    cards,
    landsData: {
      setCode: 'TST',
      setName: 'Synthetic Test Set',
      format: 'PremierDraft',
      sampleSize: 40000,
      cards: ratingMap,
      updatedAt: '2026-12-01T00:00:00Z',
    },
  };
}

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

const { cards, landsData } = buildSyntheticSet();
const ctx17L = createDraftBenchmarkContext({
  setCode: 'TST',
  cards,
  seventeenLandsData: landsData,
  is17LandsEligible: true,
  requestedSource: 'AUTO',
});

test('1. Play Booster collation obeys official slot structure, color balance, and strict land caps', () => {
  assert.equal(ctx17L.resolvedSource, '17L');
  const promoPresent = ctx17L.boosterPool.some((c) => c.id === 'promo-dup-rare-1');
  assert.equal(promoPresent, false, 'Non-booster promo duplicate should be excluded');

  // Spell//Land MDFCs must be treated as spells, not lands
  const mdfcSpellLand = makeCard({
    id: 'mdfc-1',
    name: 'Synth Bounce // Synth Island',
    rarity: 'uncommon',
    type_line: 'Instant // Land',
    is_land: true, // scryfall.ts sets true on combined type_line
    colors: ['U'],
    card_faces: [
      { name: 'Synth Bounce', type_line: 'Instant', mana_cost: '{1}{U}{U}', colors: ['U'] },
      { name: 'Synth Island', type_line: 'Land' },
    ],
  });
  assert.equal(isCardLand(mdfcSpellLand), false, 'Spell//Land MDFC front face should not be treated as a land');

  const rng = mulberry32(42);
  let sawMythic = false;
  let sawSingleRare = false;
  let sawDoubleRare = false;
  let sawExtraUncommon = false;
  let sawZeroLands = false;
  let sawOneLand = false;
  let totalCommonLands = 0;

  for (let i = 0; i < 200; i++) {
    const pack = generatePlayBoosterPack(ctx17L, { packSize: 14, rng });
    assert.equal(pack.length, 14);
    const names = new Set(pack.map((c) => c.name.toLowerCase()));
    assert.equal(names.size, 14, 'Pack must not contain duplicate card names');
    assert.equal(pack.some(isBasicLand), false, 'Pack must not contain basic lands');

    const rm = pack.filter((c) => c.rarity === 'rare' || c.rarity === 'mythic').length;
    const u = pack.filter((c) => c.rarity === 'uncommon').length;
    if (pack.some((c) => c.rarity === 'mythic')) sawMythic = true;
    if (rm === 1) sawSingleRare = true;
    if (rm >= 2) sawDoubleRare = true;
    if (u >= 4) sawExtraUncommon = true;
    assert.ok(rm >= 1 && rm <= 3, `Expected 1–3 R/M, got ${rm}`);
    assert.ok(u >= 3 && u <= 5, `Expected 3–5 U, got ${u}`);

    // Official land slot caps (never 3–5 lands in a pack!)
    const commonLands = pack.filter((c) => c.rarity === 'common' && isCardLand(c));
    const uncommonLands = pack.filter((c) => c.rarity === 'uncommon' && isCardLand(c));
    const rmLands = pack.filter((c) => (c.rarity === 'rare' || c.rarity === 'mythic') && isCardLand(c));
    const allLands = pack.filter(isCardLand);
    totalCommonLands += commonLands.length;

    assert.ok(commonLands.length <= 1, `Expected <= 1 common land, got ${commonLands.length}`);
    assert.ok(uncommonLands.length <= 1, `Expected <= 1 uncommon land, got ${uncommonLands.length}`);
    assert.ok(rmLands.length <= 1, `Expected <= 1 R/M land, got ${rmLands.length}`);
    assert.ok(allLands.length <= 2, `Expected <= 2 total lands, got ${allLands.length}`);
    if (allLands.length === 0) sawZeroLands = true;
    if (allLands.length === 1) sawOneLand = true;

    // Common land (if present) sits at the back of the pack
    if (commonLands.length === 1) {
      assert.equal(isCardLand(pack[pack.length - 1]) && pack[pack.length - 1].rarity === 'common', true);
    }

    // Color balance: all 5 WUBRG colors represented across non-land commons
    const commonColors = new Set<string>();
    for (const c of pack) {
      if (c.rarity === 'common' && !isCardLand(c)) {
        for (const col of c.colors) commonColors.add(col);
      }
    }
    assert.equal(commonColors.size, 5, `Expected all 5 colors in commons, got ${Array.from(commonColors).join('')}`);

    // Uncommon spread: never 3 monocolor uncommons of the same color in a 3-uncommon pack
    if (u === 3) {
      const uMono: Record<string, number> = {};
      for (const c of pack) {
        if (c.rarity === 'uncommon' && !isCardLand(c) && c.colors.length === 1) {
          uMono[c.colors[0]] = (uMono[c.colors[0]] || 0) + 1;
        }
      }
      assert.ok(Math.max(0, ...Object.values(uMono)) <= 2, 'Should not clump 3 uncommons of the same color');
    }
  }

  assert.equal(sawMythic, true, 'Expected at least 1 mythic across 200 packs');
  assert.equal(sawSingleRare, true, 'Expected 1-rare packs');
  assert.equal(sawDoubleRare, true, 'Expected occasional 2+ rare packs from Play Booster wildcards');
  assert.equal(sawExtraUncommon, true, 'Expected occasional 4+ uncommon packs from Play Booster wildcards');
  assert.equal(sawZeroLands, true, 'Expected some packs with 0 non-basic lands');
  assert.equal(sawOneLand, true, 'Expected some packs with 1 non-basic land');
  // Dedicated common land slot fires ~50% of the time when >= 5 common lands exist (allow wide deterministic band)
  assert.ok(totalCommonLands >= 60 && totalCommonLands <= 140, `Expected ~100 common lands across 200 packs, got ${totalCommonLands}`);

  // Smaller slices (6-card and 10-card) cap total lands at <= 1
  for (let i = 0; i < 60; i++) {
    const p6 = generatePlayBoosterPack(ctx17L, { packSize: 6, rng });
    const p10 = generatePlayBoosterPack(ctx17L, { packSize: 10, rng });
    assert.equal(p6.length, 6);
    assert.equal(p10.length, 10);
    assert.ok(p6.filter(isCardLand).length <= 1, '6-card slice must have <= 1 land');
    assert.ok(p10.filter(isCardLand).length <= 1, '10-card slice must have <= 1 land');
  }

  // Partial rating bias check: rating ONLY the 11 common lands and 1 rare land must NOT flood packs with lands
  const landOnlyEvals: Record<string, UserCardEvaluation> = {};
  for (const c of ctx17L.boosterPool.filter(isCardLand)) {
    landOnlyEvals[`tst_${c.name.toLowerCase()}`] = {
      cardId: c.id,
      cardName: c.name,
      setCode: 'TST',
      userGrade: 'C+',
      userScore: 3.0,
      pickPriority: 'Mid Pick',
      updatedAt: '2026-12-01T00:00:00Z',
    };
  }
  const landBiasCtx = createDraftBenchmarkContext({
    setCode: 'TST',
    cards,
    is17LandsEligible: false,
    userEvaluations: landOnlyEvals,
    requestedSource: 'ME',
  });
  let biasRareLands = 0;
  for (let i = 0; i < 50; i++) {
    const pack = generatePlayBoosterPack(landBiasCtx, { packSize: 14, preferRated: true, rng });
    assert.ok(pack.filter((c) => c.rarity === 'common' && isCardLand(c)).length <= 1);
    assert.ok(pack.filter(isCardLand).length <= 2);
    if (pack.some((c) => (c.rarity === 'rare' || c.rarity === 'mythic') && isCardLand(c))) biasRareLands += 1;
  }
  assert.ok(biasRareLands < 35, `Expected natural rare land rate under partial ratings, got ${biasRareLands}/50`);
});

test('2. Rank the Pack presets, exact/reversed grading, and near-tie deadzone', () => {
  const rng = mulberry32(101);
  const dTop5 = generateRankThePackDrill(ctx17L, 'top5', rng);
  assert.equal(dTop5.pack.length, 14);
  assert.equal(dTop5.targetRankCount, 5);
  assert.equal(generateRankThePackDrill(ctx17L, '6', rng).pack.length, 6);
  assert.equal(generateRankThePackDrill(ctx17L, '10', rng).pack.length, 10);
  assert.equal(generateRankThePackDrill(ctx17L, '14', rng).pack.length, 14);

  // Build 6 clearly separated cards
  const orderedPack: Card[] = [
    makeCard({ id: 't1', name: 'Tier One', rarity: 'mythic' }),
    makeCard({ id: 't2', name: 'Tier Two', rarity: 'rare' }),
    makeCard({ id: 't3', name: 'Tier Three', rarity: 'uncommon' }),
    makeCard({ id: 't4', name: 'Tier Four', rarity: 'uncommon' }),
    makeCard({ id: 't5', name: 'Tier Five', rarity: 'common' }),
    makeCard({ id: 't6', name: 'Tier Six', rarity: 'common' }),
  ];
  const sepLands: SeventeenLandsSetData = {
    ...landsData,
    cards: {
      'Tier One': makeRating('Tier One', 0.64, 1.1),
      'Tier Two': makeRating('Tier Two', 0.60, 1.8),
      'Tier Three': makeRating('Tier Three', 0.56, 3.0),
      'Tier Four': makeRating('Tier Four', 0.53, 5.0),
      'Tier Five': makeRating('Tier Five', 0.50, 8.0),
      'Tier Six': makeRating('Tier Six', 0.46, 12.0),
    },
  };
  const sepCtx = createDraftBenchmarkContext({
    setCode: 'TST',
    cards: orderedPack,
    seventeenLandsData: sepLands,
    is17LandsEligible: true,
    requestedSource: '17L',
  });

  const perfect = gradePackOrder(orderedPack, orderedPack.map((c) => c.id), 6, sepCtx);
  assert.equal(perfect.scorePercent, 100);
  assert.equal(perfect.letterGrade, 'A+');
  assert.equal(perfect.pairwiseAccuracy, 100);
  assert.equal(perfect.hitFirstPick, true);

  const reversed = gradePackOrder(orderedPack, [...orderedPack].reverse().map((c) => c.id), 6, sepCtx);
  assert.equal(reversed.scorePercent, 0);
  assert.equal(reversed.letterGrade, 'F');
  assert.equal(reversed.hitFirstPick, false);

  // Near-tie deadzone: 56.1% vs 56.0% swap is forgiven
  const tieLands: SeventeenLandsSetData = {
    ...landsData,
    cards: {
      'Tier One': makeRating('Tier One', 0.561, 3.0),
      'Tier Two': makeRating('Tier Two', 0.560, 3.1),
      'Tier Three': makeRating('Tier Three', 0.540, 4.5),
      'Tier Four': makeRating('Tier Four', 0.520, 6.0),
      'Tier Five': makeRating('Tier Five', 0.500, 8.0),
      'Tier Six': makeRating('Tier Six', 0.480, 10.0),
    },
  };
  const tieCtx = createDraftBenchmarkContext({
    setCode: 'TST',
    cards: orderedPack,
    seventeenLandsData: tieLands,
    is17LandsEligible: true,
    requestedSource: '17L',
  });
  const swapped = gradePackOrder(orderedPack, ['t2', 't1', 't3', 't4', 't5', 't6'], 6, tieCtx);
  assert.equal(swapped.scorePercent, 100);
  assert.equal(swapped.letterGrade, 'A+');
  assert.equal(swapped.nearTiesForgiven, 1);
  assert.equal(swapped.hitFirstPick, true);

  // Top-5 Sprint grading (K < N)
  const sprintExact = gradePackOrder(
    dTop5.pack,
    [...dTop5.pack]
      .sort((a, b) => getCardBenchmarkInfo(b, ctx17L).rawScore - getCardBenchmarkInfo(a, ctx17L).rawScore)
      .slice(0, 5)
      .map((c) => c.id),
    5,
    ctx17L
  );
  assert.equal(sprintExact.scorePercent, 100);
  assert.equal(sprintExact.letterGrade, 'A+');

  // Pro creator grade-scale near-tie deadzone (0.10 < 0.15)
  const proScores: Record<string, number> = {
    'Tier One': 3.6,
    'Tier Two': 3.5,
    'Tier Three': 3.0,
    'Tier Four': 2.5,
    'Tier Five': 2.0,
    'Tier Six': 1.5,
  };
  const lsvCtx = createDraftBenchmarkContext({
    setCode: 'TST',
    cards: orderedPack,
    is17LandsEligible: false,
    requestedSource: 'LSV',
    proRatingResolver: (c, src) =>
      src === 'LSV' && proScores[c.name] !== undefined ? { score: proScores[c.name], grade: 'B-' } : null,
  });
  assert.equal(lsvCtx.resolvedSource, 'LSV');
  const lsvSwap = gradePackOrder(orderedPack, ['t2', 't1', 't3', 't4', 't5', 't6'], 6, lsvCtx);
  assert.equal(lsvSwap.scorePercent, 100);
  assert.equal(lsvSwap.nearTiesForgiven, 1);
});

test('3. Strict zero-estimation for ineligible sets & My Grades benchmark', () => {
  const crossSetCard = makeCard({
    id: 'cross-1',
    name: 'Expressive Iteration',
    rarity: 'uncommon',
    mana_cost: '{U}{R}',
    cmc: 2,
    colors: ['U', 'R'],
  });
  const ctxIneligible = createDraftBenchmarkContext({
    setCode: 'NEW',
    cards: [crossSetCard, ...cards.slice(0, 25)],
    seventeenLandsData: landsData,
    is17LandsEligible: false,
    requestedSource: '17L',
  });
  assert.equal(ctxIneligible.resolvedSource, 'HEURISTIC');
  const a17 = ctxIneligible.availability.find((a) => a.source === '17L')!;
  assert.equal(a17.isAvailable, false);
  assert.equal(a17.ratedCount, 0);
  const info = getCardBenchmarkInfo(crossSetCard, ctxIneligible);
  assert.equal(info.winRate, undefined);
  assert.equal(info.alsa, undefined);
  assert.equal(info.hasRealRating, false);

  // My Grades benchmark
  const userEvals: Record<string, UserCardEvaluation> = {};
  for (let i = 0; i < 15; i++) {
    const c = ctx17L.boosterPool[i];
    userEvals[`tst_${c.name.toLowerCase()}`] = {
      cardId: c.id,
      cardName: c.name,
      setCode: 'TST',
      userGrade: 'B',
      userScore: 3.7,
      pickPriority: 'Early Pick',
      updatedAt: '2026-12-01T00:00:00Z',
    };
  }
  const ctxMe = createDraftBenchmarkContext({
    setCode: 'TST',
    cards,
    is17LandsEligible: false,
    userEvaluations: userEvals,
    requestedSource: 'ME',
  });
  assert.equal(ctxMe.resolvedSource, 'ME');
  const meInfo = getCardBenchmarkInfo(ctx17L.boosterPool[0], ctxMe);
  assert.equal(meInfo.hasRealRating, true);
  assert.equal(meInfo.scale, 'grade_5');
  assert.equal(meInfo.rawScore, 3.7);
});

test('4. Mid-Draft Pick scenario generation (P2P5 pool=18 pack=10, P1P9 wheeling, no WR leak)', () => {
  const rng = mulberry32(2026);
  const p2p5 = generateMidDraftScenario(ctx17L, 2, 5, rng);
  assert.equal(p2p5.packNumber, 2);
  assert.equal(p2p5.pickNumber, 5);
  assert.equal(p2p5.passDirection, 'right');
  assert.equal(p2p5.pool.length, 18);
  assert.equal(p2p5.pack.length, 10);
  assert.equal(new Set(p2p5.pack.map((c) => c.name.toLowerCase())).size, 10);
  assert.equal(p2p5.pack.some(isBasicLand), false);
  assert.equal(p2p5.pool.some(isBasicLand), false);

  const p1p9 = generateMidDraftScenario(ctx17L, 1, 9, mulberry32(777));
  assert.equal(p1p9.pool.length, 8);
  assert.equal(p1p9.pack.length, 6);
  assert.equal(p1p9.wheeledCardIds.length, 6, 'All 6 cards remaining at P1P9 should be flagged as wheeled');

  const ctxIneligible = createDraftBenchmarkContext({
    setCode: 'NEW',
    cards,
    seventeenLandsData: null,
    is17LandsEligible: false,
  });
  const unratedScenario = generateMidDraftScenario(ctxIneligible, 2, 5, mulberry32(99));
  const grade = gradeDraftPick(
    unratedScenario.pack,
    unratedScenario.pack[0].id,
    unratedScenario.pool,
    2,
    5,
    ctxIneligible
  );
  assert.equal(
    grade.scoredPack.every((s) => s.benchmark.winRate === undefined && !s.benchmark.hasRealRating),
    true,
    'Ineligible set must never expose synthetic 17Lands win rates'
  );
});

test('5. Context-aware pick scoring honors lane commitment, Karsten splash pip math, and fixing', () => {
  const ubPool: Card[] = [];
  for (let i = 0; i < 9; i++) {
    ubPool.push(
      makeCard({
        id: `ub-u-${i}`,
        name: `Pool U ${i}`,
        rarity: 'common',
        mana_cost: '{2}{U}',
        cmc: 3,
        colors: ['U'],
        is_creature: true,
      }),
      makeCard({
        id: `ub-b-${i}`,
        name: `Pool B ${i}`,
        rarity: 'common',
        mana_cost: '{2}{B}',
        cmc: 3,
        colors: ['B'],
        is_creature: true,
      })
    );
  }

  const onColorRem = makeCard({
    id: 'cand-ub',
    name: 'Cand B Removal',
    rarity: 'common',
    mana_cost: '{2}{B}',
    cmc: 3,
    type_line: 'Instant',
    oracle_text: 'Destroy target creature.',
    colors: ['B'],
    is_creature: false,
    is_removal: true,
  });
  const offDoublePip = makeCard({
    id: 'cand-ww',
    name: 'Cand WW SameWR',
    rarity: 'rare',
    mana_cost: '{3}{W}{W}',
    cmc: 5,
    colors: ['W'],
  });
  const offSingleBomb = makeCard({
    id: 'cand-w-bomb',
    name: 'Cand W Bomb',
    rarity: 'mythic',
    mana_cost: '{3}{W}',
    cmc: 4,
    colors: ['W'],
  });
  const offDoubleBomb = makeCard({
    id: 'cand-ww-bomb',
    name: 'Cand WW Bomb',
    rarity: 'mythic',
    mana_cost: '{3}{W}{W}',
    cmc: 5,
    colors: ['W'],
  });
  const offCheapTwoDrop = makeCard({
    id: 'cand-w-2',
    name: 'Cand W TwoDrop',
    rarity: 'uncommon',
    mana_cost: '{1}{W}',
    cmc: 2,
    colors: ['W'],
  });
  const wuFixing = makeCard({
    id: 'fix-wu',
    name: 'Pool WU Dual',
    rarity: 'common',
    mana_cost: '',
    cmc: 0,
    type_line: 'Land',
    oracle_text: '{T}: Add {W} or {U}.',
    colors: [],
    is_creature: false,
    is_land: true,
  });

  const testCards = [...ubPool, onColorRem, offDoublePip, offSingleBomb, offDoubleBomb, offCheapTwoDrop, wuFixing];
  const ratingMap: Record<string, SeventeenLandsCardRating> = {
    'Cand B Removal': makeRating('Cand B Removal', 0.56, 3.2),
    'Cand WW SameWR': makeRating('Cand WW SameWR', 0.56, 3.2),
    'Cand W Bomb': makeRating('Cand W Bomb', 0.63, 1.2),
    'Cand WW Bomb': makeRating('Cand WW Bomb', 0.63, 1.2),
    'Cand W TwoDrop': makeRating('Cand W TwoDrop', 0.60, 2.5),
    'Pool WU Dual': makeRating('Pool WU Dual', 0.535, 7.0),
  };
  for (const c of ubPool) ratingMap[c.name] = makeRating(c.name, 0.54, 6.0);

  const sCtx = createDraftBenchmarkContext({
    setCode: 'TST',
    cards: testCards,
    seventeenLandsData: { ...landsData, cards: ratingMap },
    is17LandsEligible: true,
    requestedSource: '17L',
  });

  const sOnColor = scoreCardInContext(onColorRem, ubPool, 2, 5, sCtx);
  const sOffWW = scoreCardInContext(offDoublePip, ubPool, 2, 5, sCtx);
  assert.ok(sOnColor.total > sOffWW.total, `Expected on-color (${sOnColor.total}) > off double-pip (${sOffWW.total})`);
  assert.ok(sOnColor.roleNeed > 0, 'Expected removal role bonus when pool has 0 removal');

  const sSingleBomb = scoreCardInContext(offSingleBomb, ubPool, 2, 5, sCtx);
  const sDoubleBomb = scoreCardInContext(offDoubleBomb, ubPool, 2, 5, sCtx);
  assert.ok(sSingleBomb.splashBonus > 0, 'Single-pip high-power bomb should earn splash bonus');
  assert.equal(sDoubleBomb.splashBonus, 0, 'Double-pip off-color bomb without fixing should get 0 splash bonus');
  assert.ok(sSingleBomb.total > sDoubleBomb.total, 'Single-pip bomb should beat double-pip bomb of equal WR');

  const sSingleBombWithFix = scoreCardInContext(offSingleBomb, [...ubPool, wuFixing], 2, 5, sCtx);
  assert.ok(
    sSingleBombWithFix.splashBonus > sSingleBomb.splashBonus,
    'Having a fixing dual should increase splash bonus'
  );

  const sCheapTwo = scoreCardInContext(offCheapTwoDrop, ubPool, 2, 5, sCtx);
  assert.equal(sCheapTwo.splashBonus, 0, 'Cheap off-color 2-drop should not receive splash bonus');
  assert.ok(sOnColor.total > sCheapTwo.total, 'On-color removal should beat off-color 2-drop at P2P5');

  // At P1P1 (empty pool), raw power wins
  const p1p1B = scoreCardInContext(onColorRem, [], 1, 1, sCtx);
  const p1p1WWBomb = scoreCardInContext(offDoubleBomb, [], 1, 1, sCtx);
  assert.ok(p1p1WWBomb.total > p1p1B.total, 'P1P1 should prioritize raw power');

  // Grade verdict checks
  const optGrade = gradeDraftPick([onColorRem, offDoublePip], onColorRem.id, ubPool, 2, 5, sCtx);
  assert.equal(optGrade.verdict, 'Optimal Pick');
  assert.equal(optGrade.score, 100);
});

test('6. Full 3-pack 8-seat bot draft passes Left -> Right -> Left, wheels packs, and completes 42 picks', () => {
  const rng = mulberry32(9001);
  let session = createFullDraftSession(ctx17L, rng);
  assert.equal(session.passDirection, 'left');
  assert.equal(session.activePacks.length, 8);

  const p1p1PackId = session.activePacks[0].packId;
  const p1p1CardIds = new Set(session.activePacks[0].cards.map((c) => c.id));
  const p1p1PickedId = session.activePacks[0].cards[0].id;

  // Pick 1 -> passes left, so Seat 0 should receive Seat 7's original pack
  session = submitFullDraftPick(session, p1p1PickedId, ctx17L, rng);
  assert.equal(session.packNumber, 1);
  assert.equal(session.pickNumber, 2);
  assert.equal(session.activePacks[0].originSeat, 7);

  // Advance to P1P9 (picks 2..8)
  for (let pk = 2; pk <= 8; pk++) {
    session = submitFullDraftPick(session, session.activePacks[0].cards[0].id, ctx17L, rng);
  }
  assert.equal(session.packNumber, 1);
  assert.equal(session.pickNumber, 9);
  assert.equal(session.activePacks[0].packId, p1p1PackId, 'Seat 0 must receive its own P1P1 pack back at P1P9');
  assert.equal(session.activePacks[0].originSeat, 0);
  assert.equal(session.activePacks[0].cards.length, 6);
  for (const c of session.activePacks[0].cards) {
    assert.equal(p1p1CardIds.has(c.id), true);
    assert.notEqual(c.id, p1p1PickedId);
  }
  assert.equal(session.wheeledCardIds.length, 6);

  // Finish Pack 1 (picks 9..14)
  for (let pk = 9; pk <= 14; pk++) {
    session = submitFullDraftPick(session, session.activePacks[0].cards[0].id, ctx17L, rng);
  }
  assert.equal(session.packNumber, 2);
  assert.equal(session.pickNumber, 1);
  assert.equal(session.passDirection, 'right');
  assert.equal(session.wheeledCardIds.length, 0);

  // P2P1 -> passes right, so Seat 0 receives Seat 1's original pack
  session = submitFullDraftPick(session, session.activePacks[0].cards[0].id, ctx17L, rng);
  assert.equal(session.activePacks[0].originSeat, 1);

  // Finish Pack 2 (picks 2..14)
  for (let pk = 2; pk <= 14; pk++) {
    session = submitFullDraftPick(session, session.activePacks[0].cards[0].id, ctx17L, rng);
  }
  assert.equal(session.packNumber, 3);
  assert.equal(session.pickNumber, 1);
  assert.equal(session.passDirection, 'left');

  // Finish Pack 3 (picks 1..14)
  for (let pk = 1; pk <= 14; pk++) {
    session = submitFullDraftPick(session, session.activePacks[0].cards[0].id, ctx17L, rng);
  }
  assert.equal(session.isComplete, true);
  assert.equal(session.userPool.length, 42);
  assert.equal(session.picks.length, 42);
  for (const bot of session.bots) {
    assert.equal(bot.pool.length, 42, `Bot seat ${bot.seatIndex} must have 42 cards`);
  }
  assert.ok(session.reportCard, 'Completed draft must include a report card');
  assert.equal(session.reportCard.evaluatedPicks, 39, '3 forced Pick 14s should be excluded from average');
  const verdictSum =
    session.reportCard.optimalCount +
    session.reportCard.defensibleCount +
    session.reportCard.solidCount +
    session.reportCard.reachCount +
    session.reportCard.missCount;
  assert.equal(verdictSum, 39);
  assert.ok(session.reportCard.overallScore >= 0 && session.reportCard.overallScore <= 100);

  // MTGA export sums cleanly to 42 cards
  const exported = formatPoolForMTGA(session.userPool);
  const lines = exported.split('\n');
  assert.equal(lines[0], 'Deck');
  const totalExported = lines.slice(1).reduce((sum, line) => sum + Number(line.split(' ')[0]), 0);
  assert.equal(totalExported, 42);
});

test('7. URL parameter normalization routes draft aliases to quiz/draft', () => {
  assert.equal(normalizeTab('draft'), 'quiz');
  assert.equal(normalizeTab('draft-drills'), 'quiz');
  assert.equal(normalizeTab('simulator'), 'quiz');
  assert.equal(normalizeQuizSubtab(null, 'draft'), 'draft');
  assert.equal(normalizeQuizSubtab('drills', 'quiz'), 'draft');
  assert.equal(normalizeQuizSubtab('pack', 'quiz'), 'draft');
  const parsed = parseAppUrlParams('?tab=quiz&subtab=draft');
  assert.equal(parsed.tab, 'quiz');
  assert.equal(parsed.quiz_subtab, 'draft');
});

test('8. Opponent bots follow 17Lands ALSA pick order so rares are not routinely passed past P1P4–P1P8', () => {
  // Low-WR but P1P1-ALSA rare (e.g. iconic flagship/mythic) must beat a higher-WR uncommon with later ALSA
  const iconicRare = makeCard({
    id: 'alsa-r1',
    name: 'Synth Iconic Rare',
    rarity: 'mythic',
    mana_cost: '{2}{U}{R}',
    cmc: 4,
    colors: ['U', 'R'],
  });
  const strongUncommon = makeCard({
    id: 'alsa-u1',
    name: 'Synth Strong Uncommon',
    rarity: 'uncommon',
    mana_cost: '{1}{B}',
    cmc: 2,
    colors: ['B'],
  });
  const chaffRare = makeCard({
    id: 'alsa-r2',
    name: 'Synth Chaff Rare',
    rarity: 'rare',
    mana_cost: '{4}{W}',
    cmc: 5,
    colors: ['W'],
  });
  const solidUncommon = makeCard({
    id: 'alsa-u2',
    name: 'Synth Solid Uncommon',
    rarity: 'uncommon',
    mana_cost: '{2}{G}',
    cmc: 3,
    colors: ['G'],
  });
  const miniCtx = createDraftBenchmarkContext({
    setCode: 'TST',
    cards: [iconicRare, strongUncommon, solidUncommon, chaffRare],
    seventeenLandsData: {
      ...landsData,
      cards: {
        'Synth Iconic Rare': makeRating('Synth Iconic Rare', 0.575, 1.22),
        'Synth Strong Uncommon': makeRating('Synth Strong Uncommon', 0.610, 2.65),
        'Synth Solid Uncommon': makeRating('Synth Solid Uncommon', 0.555, 4.50),
        'Synth Chaff Rare': makeRating('Synth Chaff Rare', 0.465, 6.20),
      },
    },
    is17LandsEligible: true,
    requestedSource: '17L',
  });
  const sharpBot = { ...createDraftBot(1, mulberry32(1)), rareDraftBias: 0, wrWeight: 0.14 };
  const p1Pick = botChooseCard([iconicRare, strongUncommon], sharpBot, 1, 1, miniCtx, mulberry32(2), 0);
  assert.equal(p1Pick.id, iconicRare.id, 'Opponent bot should prioritize ALSA 1.22 rare over ALSA 2.65 uncommon P1P1');

  const chaffVsUnc = botChooseCard([chaffRare, solidUncommon], sharpBot, 1, 1, miniCtx, mulberry32(3), 0);
  assert.equal(chaffVsUnc.id, solidUncommon.id, 'Sharp non-rare-drafting bot should pass ALSA 6.20 chaff rare for ALSA 4.50 playable');

  const rareDrafterBot = { ...sharpBot, rareDraftBias: 24 };
  const rdPick = botChooseCard([chaffRare, solidUncommon], rareDrafterBot, 1, 1, miniCtx, mulberry32(3), 0);
  assert.equal(rdPick.id, chaffRare.id, 'Rare-drafter seat should take chaff rare over a mid-tier playable');

  // Across 120 simulated Pack 1s, rares should dry up realistically by P1P4–P1P8
  const rng = mulberry32(5150);
  const N = 120;
  let p1p4WithRare = 0;
  let p1p8WithRare = 0;
  let allFourWithRare = 0;
  for (let i = 0; i < N; i++) {
    let s = createFullDraftSession(ctx17L, rng);
    let first4 = true;
    for (let pk = 1; pk <= 8; pk++) {
      const pack = s.activePacks[0].cards;
      const hasRare = pack.some((c) => c.rarity === 'rare' || c.rarity === 'mythic');
      if (pk <= 4 && !hasRare) first4 = false;
      if (pk === 4 && hasRare) p1p4WithRare += 1;
      if (pk === 8 && hasRare) p1p8WithRare += 1;
      // Seat 0 takes the highest-ranked card in its pack (first slot is R/M if present)
      s = submitFullDraftPick(s, pack[0].id, ctx17L, rng);
    }
    if (first4) allFourWithRare += 1;
  }
  assert.ok(p1p4WithRare / N <= 0.30, `Expected <= 30% of P1P4 packs to contain a rare, got ${p1p4WithRare}/${N}`);
  assert.ok(p1p8WithRare / N <= 0.12, `Expected <= 12% of P1P8 packs to contain a rare, got ${p1p8WithRare}/${N}`);
  assert.ok(allFourWithRare / N <= 0.08, `Expected <= 8% of drafts with rares in all P1P1–P1P4, got ${allFourWithRare}/${N}`);
});

console.log(`\nAll ${passed} Draft Simulator tests finished.`);
