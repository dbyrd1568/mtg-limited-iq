import assert from 'node:assert';
import { generateQuiz } from '../services/quizGenerator';
import { Card, QuestionCategory, QuizSettings, SeventeenLandsSetData } from '../types/mtg';

console.log('=== Verifying Quiz Integrity & Zero Answer Leaks Across All 10 Categories ===\n');

const makeCard = (overrides: Partial<Card> & { id: string; name: string }): Card => ({
  set: 'TST',
  set_name: 'Test Set',
  collector_number: overrides.id,
  cmc: 3,
  mana_cost: '{2}{W}',
  type_line: 'Creature — Human Soldier',
  oracle_text: 'Vigilance',
  colors: ['W'],
  color_identity: ['W'],
  keywords: [],
  rarity: 'common',
  is_creature: true,
  is_removal: false,
  is_combat_trick: false,
  is_instant_speed: false,
  is_land: false,
  power: '3',
  toughness: '3',
  ...overrides,
});

const cards: Card[] = [
  // White cards
  makeCard({ id: 'w1', name: 'Aegis Sentinel', mana_cost: '{1}{W}', cmc: 2, power: '0', toughness: '4', oracle_text: 'Defender' }),
  makeCard({ id: 'w2', name: 'Skyward Hawk', mana_cost: '{2}{W}', cmc: 3, power: '2', toughness: '3', keywords: ['Flying'], oracle_text: 'Flying' }),
  makeCard({ id: 'w3', name: 'Radiant Strike', mana_cost: '{1}{W}', cmc: 2, type_line: 'Instant', is_creature: false, is_removal: true, is_instant_speed: true, power: undefined, toughness: undefined, oracle_text: 'Destroy target tapped creature.' }),
  makeCard({ id: 'w4', name: 'Solemn Verdict', mana_cost: '{2}{W}', cmc: 3, type_line: 'Sorcery', is_creature: false, is_removal: true, is_instant_speed: false, power: undefined, toughness: undefined, oracle_text: 'Exile target creature with power 4 or greater.' }),
  makeCard({ id: 'w5', name: 'Valor Surge', mana_cost: '{1}{W}', cmc: 2, type_line: 'Instant', is_creature: false, is_combat_trick: true, is_instant_speed: true, power: undefined, toughness: undefined, oracle_text: 'Target creature gets +2/+2 and gains indestructible until end of turn.' }),
  makeCard({ id: 'w6', name: 'Archangel of Dawn', mana_cost: '{3}{W}{W}', cmc: 5, rarity: 'mythic', power: '5', toughness: '5', keywords: ['Flying'], oracle_text: 'Flying, vigilance' }),
  makeCard({ id: 'w7', name: 'Field Squire', mana_cost: '{1}{W}', cmc: 2, power: '2', toughness: '2', oracle_text: 'First strike' }),

  // Blue cards
  makeCard({ id: 'u1', name: 'Tidecaller Drake', mana_cost: '{3}{U}', cmc: 4, colors: ['U'], color_identity: ['U'], power: '3', toughness: '2', keywords: ['Flying'], oracle_text: 'Flying' }),
  makeCard({ id: 'u2', name: 'Disperse Current', mana_cost: '{1}{U}', cmc: 2, colors: ['U'], color_identity: ['U'], type_line: 'Instant', is_creature: false, is_removal: true, is_instant_speed: true, power: undefined, toughness: undefined, oracle_text: 'Return target creature to its owner\'s hand.' }),
  makeCard({ id: 'u3', name: 'Deep Research', mana_cost: '{2}{U}', cmc: 3, colors: ['U'], color_identity: ['U'], type_line: 'Sorcery', is_creature: false, power: undefined, toughness: undefined, oracle_text: 'Draw two cards.' }),
  makeCard({ id: 'u4', name: 'Aether Trickster', mana_cost: '{2}{U}', cmc: 3, colors: ['U'], color_identity: ['U'], power: '2', toughness: '2', keywords: ['Flash'], is_instant_speed: true, oracle_text: 'Flash' }),
  makeCard({ id: 'u5', name: 'Frost Warden', mana_cost: '{3}{U}', cmc: 4, rarity: 'uncommon', colors: ['U'], color_identity: ['U'], power: '3', toughness: '4', oracle_text: 'When this creature enters, tap target creature.' }),

  // Black cards
  makeCard({ id: 'b1', name: 'Shadow Blade', mana_cost: '{1}{B}', cmc: 2, colors: ['B'], color_identity: ['B'], type_line: 'Instant', is_creature: false, is_removal: true, is_instant_speed: true, power: undefined, toughness: undefined, oracle_text: 'Destroy target nonblack creature.' }),
  makeCard({ id: 'b2', name: 'Grim Harvest', mana_cost: '{2}{B}', cmc: 3, colors: ['B'], color_identity: ['B'], type_line: 'Sorcery', is_creature: false, is_removal: true, power: undefined, toughness: undefined, oracle_text: 'Target creature gets -4/-4 until end of turn.' }),
  makeCard({ id: 'b3', name: 'Dread Stalker', mana_cost: '{2}{B}', cmc: 3, colors: ['B'], color_identity: ['B'], power: '3', toughness: '2', keywords: ['Menace'], oracle_text: 'Menace' }),
  makeCard({ id: 'b4', name: 'Mire Lurker', mana_cost: '{1}{B}', cmc: 2, colors: ['B'], color_identity: ['B'], power: '2', toughness: '1', oracle_text: 'When this creature dies, each opponent loses 1 life.' }),
  makeCard({ id: 'b5', name: 'Soul Drain', mana_cost: '{3}{B}', cmc: 4, rarity: 'uncommon', colors: ['B'], color_identity: ['B'], type_line: 'Sorcery', is_creature: false, is_removal: true, power: undefined, toughness: undefined, oracle_text: 'Exile target creature. You gain 2 life.' }),

  // Red & Green cards
  makeCard({ id: 'r1', name: 'Scorching Bolt', mana_cost: '{1}{R}', cmc: 2, colors: ['R'], color_identity: ['R'], type_line: 'Instant', is_creature: false, is_removal: true, is_instant_speed: true, power: undefined, toughness: undefined, oracle_text: 'Scorching Bolt deals 3 damage to target creature.' }),
  makeCard({ id: 'r2', name: 'Lava Wave', mana_cost: '{3}{R}', cmc: 4, colors: ['R'], color_identity: ['R'], type_line: 'Sorcery', is_creature: false, is_removal: true, power: undefined, toughness: undefined, oracle_text: 'Lava Wave deals 5 damage to target creature.' }),
  makeCard({ id: 'r3', name: 'Furious Charge', mana_cost: '{R}', cmc: 1, colors: ['R'], color_identity: ['R'], type_line: 'Instant', is_creature: false, is_combat_trick: true, is_instant_speed: true, power: undefined, toughness: undefined, oracle_text: 'Target creature gets +3/+1 and gains first strike until end of turn.' }),
  makeCard({ id: 'g1', name: 'Giant Might', mana_cost: '{1}{G}', cmc: 2, colors: ['G'], color_identity: ['G'], type_line: 'Instant', is_creature: false, is_combat_trick: true, is_instant_speed: true, power: undefined, toughness: undefined, oracle_text: 'Target creature gets +4/+4 until end of turn.' }),
  makeCard({ id: 'g2', name: 'Forest Bear', mana_cost: '{1}{G}', cmc: 2, colors: ['G'], color_identity: ['G'], power: '2', toughness: '2', oracle_text: '' }),
  makeCard({ id: 'g3', name: 'Timber Giant', mana_cost: '{4}{G}', cmc: 5, rarity: 'rare', colors: ['G'], color_identity: ['G'], power: '5', toughness: '5', oracle_text: 'Reach' }),
  makeCard({ id: 'g4', name: 'Star Beast', mana_cost: '{3}{G}', cmc: 4, rarity: 'rare', colors: ['G'], color_identity: ['G'], power: '3', toughness: '*', oracle_text: 'Star Beast\'s toughness is equal to the number of lands you control.' }),

  // Colorless artifact & Split card edge cases
  makeCard({ id: 'c1', name: 'Relic Golem', mana_cost: '{4}', cmc: 4, colors: [], color_identity: [], type_line: 'Artifact Creature — Golem', power: '4', toughness: '4', oracle_text: 'Vigilance' }),
  makeCard({ id: 'sp1', name: 'Fire // Ice', mana_cost: '{1}{R} // {1}{U}', cmc: 4, colors: ['R', 'U'], color_identity: ['R', 'U'], type_line: 'Instant // Sorcery', is_creature: false, is_instant_speed: true, power: undefined, toughness: undefined, oracle_text: 'Fire deals 2 damage divided as you choose.' }),

  // 2-Color Uncommon Signposts (for archetype_engine)
  makeCard({ id: 'wu1', name: 'Cloudspire Mentor', mana_cost: '{1}{W}{U}', cmc: 3, rarity: 'uncommon', colors: ['W', 'U'], color_identity: ['W', 'U'], power: '2', toughness: '3', keywords: ['Flying'], oracle_text: 'Flying. Whenever a creature with flying enters, draw a card.' }),
  makeCard({ id: 'ub1', name: 'Nightveil Schemer', mana_cost: '{1}{U}{B}', cmc: 3, rarity: 'uncommon', colors: ['U', 'B'], color_identity: ['U', 'B'], power: '2', toughness: '3', oracle_text: 'Whenever you draw your second card each turn, surveil 1.' }),
  makeCard({ id: 'br1', name: 'Cinder Cultist', mana_cost: '{1}{B}{R}', cmc: 3, rarity: 'uncommon', colors: ['B', 'R'], color_identity: ['B', 'R'], power: '3', toughness: '2', oracle_text: 'Sacrifice another creature: Deal 2 damage to each opponent.' }),
  makeCard({ id: 'rg1', name: 'Wildwood Brawler', mana_cost: '{2}{R}{G}', cmc: 4, rarity: 'uncommon', colors: ['R', 'G'], color_identity: ['R', 'G'], power: '4', toughness: '4', oracle_text: 'Whenever a creature with power 4 or greater enters, put a +1/+1 counter on it.' }),
  makeCard({ id: 'gw1', name: 'Sunpetal Keeper', mana_cost: '{1}{G}{W}', cmc: 3, rarity: 'uncommon', colors: ['G', 'W'], color_identity: ['G', 'W'], power: '2', toughness: '3', oracle_text: 'Whenever a token enters under your control, put a +1/+1 counter on it.' }),
];

const landsData: SeventeenLandsSetData = {
  setCode: 'TST',
  setName: 'Test Set',
  format: 'PremierDraft',
  sampleSize: 25000,
  updatedAt: new Date().toISOString(),
  cards: Object.fromEntries(
    cards.map((c, idx) => {
      // Create authentic Traps, Sleepers, Bombs, and Medium cards
      let wr = 0.545;
      let alsa = 5.0;
      if (c.name === 'Archangel of Dawn') { wr = 0.642; alsa = 1.4; }
      else if (c.name === 'Timber Giant') { wr = 0.512; alsa = 2.6; } // Genuine Draft Trap!
      else if (c.name === 'Skyward Hawk') { wr = 0.588; alsa = 6.2; } // Genuine Sleeper!
      else if (c.name === 'Shadow Blade') { wr = 0.595; alsa = 3.1; }
      else if (c.name === 'Scorching Bolt') { wr = 0.582; alsa = 3.5; }
      else if (c.name === 'Field Squire') { wr = 0.502; alsa = 8.9; }
      else if (c.name === 'Forest Bear') { wr = 0.495; alsa = 9.5; }
      else { wr = 0.515 + (idx % 6) * 0.012; alsa = 4.2 + (idx % 4) * 0.7; }

      return [
        c.name,
        {
          name: c.name,
          color: (c.colors || []).join(''),
          rarity: c.rarity,
          seen_count: 1200,
          avg_seen: alsa,
          pick_rate: 0.25,
          game_count: 850,
          win_rate: wr,
          iwd: wr - 0.54,
        },
      ];
    })
  ),
};

const allCategories: QuestionCategory[] = [
  'p1p1_pick',
  'trap_or_sleeper',
  'quadrant_role',
  'combat_tricks',
  'instant_speed',
  'mana_cost_and_splash',
  'power_toughness',
  'archetype_engine',
  'removal_to_play_around',
  'card_evaluation',
];

for (const cat of allCategories) {
  const settings: QuizSettings = {
    setCode: 'TST',
    setName: 'Test Set',
    releasedAt: '2024-01-01',
    questionCount: 15,
    categories: [cat],
    rarities: ['common', 'uncommon', 'rare', 'mythic'],
    timerSeconds: 0,
    mode: 'quiz',
  };

  const generated = generateQuiz(cards, settings, landsData);
  assert.ok(generated.length > 0, `Category "${cat}" must generate at least 1 question`);

  for (const q of generated) {
    // Global invariants
    const optIds = q.options.map(o => o.id);
    assert.strictEqual(new Set(optIds).size, optIds.length, `[${cat}] Duplicate option IDs detected: ${optIds.join(', ')}`);
    const correctOptions = q.options.filter(o => o.isCorrect);
    assert.strictEqual(correctOptions.length, 1, `[${cat}] Must have exactly 1 correct option`);
    assert.strictEqual(correctOptions[0].id, q.correctAnswer, `[${cat}] correctAnswer must match the single isCorrect option`);
    assert.ok(q.explanation.length > 10, `[${cat}] Must include informative explanation`);

    // Category-specific zero-leak assertions
    if (cat === 'p1p1_pick') {
      assert.strictEqual(q.type, 'p1p1_pack', '[p1p1_pick] Must use 4-card p1p1_pack layout');
      assert.strictEqual(q.packCards?.length, 4, '[p1p1_pick] Must supply 4 distinct packCards');
      assert.strictEqual(new Set(q.packCards!.map(c => c.id)).size, 4, '[p1p1_pick] All 4 packCards must be unique');
      for (const opt of q.options) {
        assert.ok(!opt.label.includes('GIH WR') && !opt.label.includes('%'), `[p1p1_pick] Option label must NEVER leak WR: ${opt.label}`);
        assert.ok(!(opt.description || '').includes('GIH WR') && !(opt.description || '').includes('%'), `[p1p1_pick] Option description must NEVER leak WR: ${opt.description}`);
        assert.ok(!opt.label.includes('{'), `[p1p1_pick] Option label must not duplicate raw mana string: ${opt.label}`);
        assert.ok(opt.revealNote?.includes('% GIH WR'), `[p1p1_pick] Post-answer revealNote should contain WR%`);
      }
    }

    if (cat === 'trap_or_sleeper') {
      assert.ok(!q.prompt.includes('%') && !q.prompt.includes('ALSA') && !/Pick \d/.test(q.prompt), `[trap_or_sleeper] Prompt must NOT leak ALSA or WR%: ${q.prompt}`);
      const stats = landsData.cards[q.card.name];
      if (q.correctAnswer === 'trap') {
        assert.ok(stats.avg_seen <= 4.6 && stats.win_rate <= 0.54, `[trap_or_sleeper] Trap must be early pick + low WR, got ALSA=${stats.avg_seen}, WR=${stats.win_rate}`);
      } else {
        assert.ok(stats.avg_seen >= 4.8 && stats.win_rate >= 0.555, `[trap_or_sleeper] Sleeper must be late pick + high WR, got ALSA=${stats.avg_seen}, WR=${stats.win_rate}`);
      }
    }

    if (cat === 'quadrant_role') {
      assert.strictEqual(q.type, 'p1p1_pack', '[quadrant_role] Must use 4-card pack grid so answer card is not shown alone');
      assert.strictEqual(q.packCards?.length, 4, '[quadrant_role] Must supply 4 distinct packCards');
      assert.strictEqual(new Set(q.packCards!.map(c => c.id)).size, 4, '[quadrant_role] All 4 packCards must be unique');
    }

    if (cat === 'combat_tricks') {
      assert.strictEqual(q.hideCardBeforeAnswer, true, '[combat_tricks] Must conceal card face before answering');
      for (const opt of q.options) {
        assert.strictEqual(opt.manaCost, undefined, '[combat_tricks] Must NOT show manaCost on options before answering');
        assert.strictEqual(opt.description, undefined, '[combat_tricks] Must NOT show oracle text on options before answering');
        assert.ok(!opt.label.includes('{'), '[combat_tricks] Must NOT leak mana cost in option label');
      }
    }

    if (cat === 'removal_to_play_around') {
      if (q.id.startsWith('removal_blowout_')) {
        assert.strictEqual(q.hideCardBeforeAnswer, true, '[removal_to_play_around] Open-mana threat must conceal card face before answering');
        for (const opt of q.options) {
          assert.strictEqual(opt.manaCost, undefined, '[removal_to_play_around] Must NOT show manaCost in options');
          assert.strictEqual(opt.description, undefined, '[removal_to_play_around] Must NOT show Instant:/Sorcery: prefix in description');
          assert.ok(!opt.label.includes('{'), '[removal_to_play_around] Must NOT leak mana cost in option label');
        }
      } else {
        assert.strictEqual(q.obfuscation.target, 'type_and_text', '[removal_to_play_around] Speed sub-mode must mask both type_line and oracle_text');
      }
    }

    if (cat === 'instant_speed') {
      assert.strictEqual(q.obfuscation.target, 'type_and_text', '[instant_speed] Must mask both type_line and oracle_text');
      assert.notStrictEqual(q.card.name, 'Fire // Ice', '[instant_speed] Must exclude split Instant // Sorcery cards');
    }

    if (cat === 'mana_cost_and_splash') {
      if (q.id.startsWith('splash_')) {
        assert.strictEqual(q.card.colors.length, 1, `[mana_cost_and_splash] Splash card must be strictly monocolored, got ${q.card.name}`);
        assert.ok(!q.tacticalContext.includes('Karsten'), '[mana_cost_and_splash] Must not leak exact splash formula in tacticalContext');
        for (const opt of q.options) {
          assert.ok(!opt.label.toLowerCase().includes('double colored'), '[mana_cost_and_splash] Must not leak formula in option label');
        }
      }
    }

    if (cat === 'power_toughness') {
      assert.notStrictEqual(q.card.name, 'Star Beast', '[power_toughness] Must exclude * toughness creatures');
      if (q.card.name === 'Aegis Sentinel') {
        assert.strictEqual(q.correctAnswer, '0/4', '[power_toughness] 0/4 creature must preserve 0 power');
        const hasZeroPowerDistractor = q.options.some(o => !o.isCorrect && o.id.startsWith('0/'));
        assert.ok(hasZeroPowerDistractor, '[power_toughness] 0/4 creature should include realistic 0-power neighbor distractors');
      }
    }

    if (cat === 'archetype_engine') {
      for (const opt of q.options) {
        assert.notStrictEqual(opt.label, '2-Color Archetype Signpost', '[archetype_engine] Must never fall back to generic placeholder label');
        assert.ok(!/\b(Azorius|Dimir|Rakdos|Gruul|Selesnya)\b/i.test(opt.label), `[archetype_engine] Option must not leak guild name: ${opt.label}`);
      }
    }

    if (cat === 'card_evaluation') {
      assert.strictEqual(q.type, 'head_to_head', '[card_evaluation] Must use head_to_head type');
      assert.ok(q.comparisonCard, '[card_evaluation] Must supply comparisonCard');
      for (const opt of q.options) {
        assert.ok(!opt.label.includes('%') && !(opt.description || '').includes('%'), '[card_evaluation] Must not leak WR% before answering');
        assert.ok(opt.revealNote?.includes('% GIH WR'), '[card_evaluation] Post-answer revealNote should show WR%');
      }
    }
  }

  console.log(`  ✓ ${cat.padEnd(24)} (${generated.length} questions verified — 0 leaks, 0 duplicates)`);
}

// Verify Trap/Sleeper returns 0 questions when NO genuine traps or sleepers exist
const neutralOnlyLands: SeventeenLandsSetData = {
  ...landsData,
  cards: Object.fromEntries(
    cards.map(c => [
      c.name,
      {
        name: c.name,
        color: (c.colors || []).join(''),
        rarity: c.rarity,
        seen_count: 500,
        avg_seen: 10.5, // Late pick
        pick_rate: 0.1,
        game_count: 400,
        win_rate: 0.46, // Bad WR (neither trap nor sleeper!)
        iwd: -0.05,
      },
    ])
  ),
};

const noTrapOrSleeper = generateQuiz(
  cards,
  {
    setCode: 'TST',
    setName: 'Test Set',
    releasedAt: '2024-01-01',
    questionCount: 5,
    categories: ['trap_or_sleeper'],
    rarities: ['common', 'uncommon', 'rare', 'mythic'],
    timerSeconds: 0,
    mode: 'quiz',
  },
  neutralOnlyLands
);
assert.strictEqual(noTrapOrSleeper.length, 0, 'Must NOT misclassify unplayable late-pick filler as a Sleeper');
console.log('  ✓ trap_or_sleeper          (verified: never misclassifies unplayable late filler as Sleeper)');

console.log('\n🎉 ALL QUIZ INTEGRITY & ZERO-LEAK AUDITS PASSED!');
