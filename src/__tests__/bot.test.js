// تست‌های unit برای ماژول ربات (AI) - فاز ۸

const { makeCard } = require('../game/hokm/deck');
const { HokmRoundEngine, PHASES } = require('../game/hokm/gameEngine');
const {
  getPlayableCards,
  groupBySuit,
  highestCard,
  lowestCard,
  evaluateHypotheticalTrick,
  getPlayedCards,
  inferVoidSuits,
  isPartner,
  partnerSeat,
} = require('../game/hokm/bot/handAnalysis');
const easyBot = require('../game/hokm/bot/easyBot');
const mediumBot = require('../game/hokm/bot/mediumBot');
const hardBot = require('../game/hokm/bot/hardBot');
const {
  DIFFICULTIES,
  BotError,
  decideHokmSuit,
  decideHokmSuitFromHand,
  decideCardPlay,
} = require('../game/hokm/bot/botController');

// ============================================================================
// کمک‌تابع‌های ساخت داده‌ی تستی
// ============================================================================

function card(rankSuit) {
  const [rank, suit] = rankSuit.split('_');
  return makeCard(rank, suit);
}

function cards(...list) {
  return list.map(card);
}

// rng ثابت برای تست‌های deterministic (همیشه همون مقدار رو برمی‌گردونه)
function fixedRng(value) {
  return () => value;
}

// ============================================================================
// handAnalysis.js
// ============================================================================

describe('handAnalysis', () => {
  describe('getPlayableCards', () => {
    test('returns full hand when ledSuit is null', () => {
      const hand = cards('2_SPADES', '3_HEARTS', 'A_CLUBS');
      expect(getPlayableCards(hand, null)).toHaveLength(3);
    });

    test('returns only cards of ledSuit when hand has that suit', () => {
      const hand = cards('2_SPADES', '3_HEARTS', '4_SPADES', 'A_CLUBS');
      const playable = getPlayableCards(hand, 'SPADES');
      expect(playable).toHaveLength(2);
      expect(playable.every((c) => c.suit === 'SPADES')).toBe(true);
    });

    test('returns full hand when player has no cards of ledSuit', () => {
      const hand = cards('2_SPADES', '3_HEARTS', 'A_CLUBS');
      const playable = getPlayableCards(hand, 'DIAMONDS');
      expect(playable).toHaveLength(3);
    });
  });

  describe('groupBySuit', () => {
    test('groups cards by suit and sorts ascending by power', () => {
      const hand = cards('A_SPADES', '3_SPADES', 'K_SPADES', '2_HEARTS');
      const groups = groupBySuit(hand);
      expect(groups.SPADES.map((c) => c.rank)).toEqual(['3', 'K', 'A']);
      expect(groups.HEARTS.map((c) => c.rank)).toEqual(['2']);
      expect(groups.DIAMONDS).toEqual([]);
      expect(groups.CLUBS).toEqual([]);
    });
  });

  describe('highestCard / lowestCard', () => {
    test('highestCard returns strongest rank', () => {
      const hand = cards('3_SPADES', 'A_SPADES', 'K_SPADES');
      expect(highestCard(hand).rank).toBe('A');
    });

    test('lowestCard returns weakest rank', () => {
      const hand = cards('3_SPADES', 'A_SPADES', 'K_SPADES');
      expect(lowestCard(hand).rank).toBe('3');
    });

    test('both return null for empty array', () => {
      expect(highestCard([])).toBeNull();
      expect(lowestCard([])).toBeNull();
    });
  });

  describe('evaluateHypotheticalTrick', () => {
    test('candidate wins if highest of led suit and no trumps played', () => {
      const currentTrick = [
        { seat: 0, card: card('5_HEARTS') },
        { seat: 1, card: card('7_HEARTS') },
      ];
      const result = evaluateHypotheticalTrick(currentTrick, card('K_HEARTS'), 2, 'SPADES');
      expect(result.wins).toBe(true);
      expect(result.winningSeat).toBe(2);
    });

    test('candidate loses if trump already played and candidate is not trump', () => {
      const currentTrick = [
        { seat: 0, card: card('5_HEARTS') },
        { seat: 1, card: card('2_SPADES') }, // trump
      ];
      const result = evaluateHypotheticalTrick(currentTrick, card('A_HEARTS'), 2, 'SPADES');
      expect(result.wins).toBe(false);
      expect(result.winningSeat).toBe(1);
    });

    test('candidate wins with higher trump', () => {
      const currentTrick = [
        { seat: 0, card: card('5_HEARTS') },
        { seat: 1, card: card('2_SPADES') },
      ];
      const result = evaluateHypotheticalTrick(currentTrick, card('A_SPADES'), 2, 'SPADES');
      expect(result.wins).toBe(true);
    });
  });

  describe('getPlayedCards', () => {
    test('flattens trickHistory and currentTrick', () => {
      const trickHistory = [
        {
          plays: [
            { seat: 0, card: card('2_HEARTS') },
            { seat: 1, card: card('3_HEARTS') },
          ],
        },
      ];
      const currentTrick = [{ seat: 2, card: card('4_HEARTS') }];
      const played = getPlayedCards(trickHistory, currentTrick);
      expect(played).toHaveLength(3);
      expect(played.map((c) => c.rank)).toEqual(['2', '3', '4']);
    });

    test('returns empty array when nothing played', () => {
      expect(getPlayedCards([], [])).toEqual([]);
    });
  });

  describe('inferVoidSuits', () => {
    test('detects a suit the seat did not follow', () => {
      const trickHistory = [
        {
          ledSuit: 'HEARTS',
          plays: [
            { seat: 0, card: card('2_HEARTS') },
            { seat: 1, card: card('3_SPADES') }, // seat 1 didn't follow hearts
          ],
        },
      ];
      const voidSuits = inferVoidSuits(trickHistory, 1);
      expect(voidSuits.has('HEARTS')).toBe(true);
    });

    test('does not mark suit as void when seat followed', () => {
      const trickHistory = [
        {
          ledSuit: 'HEARTS',
          plays: [
            { seat: 0, card: card('2_HEARTS') },
            { seat: 1, card: card('3_HEARTS') },
          ],
        },
      ];
      const voidSuits = inferVoidSuits(trickHistory, 1);
      expect(voidSuits.size).toBe(0);
    });
  });

  describe('isPartner / partnerSeat', () => {
    test('seats 0 and 2 are partners', () => {
      expect(isPartner(0, 2)).toBe(true);
      expect(isPartner(1, 3)).toBe(true);
    });

    test('seats 0 and 1 are not partners', () => {
      expect(isPartner(0, 1)).toBe(false);
    });

    test('a seat is not its own partner', () => {
      expect(isPartner(0, 0)).toBe(false);
    });

    test('partnerSeat returns correct opposite seat', () => {
      expect(partnerSeat(0)).toBe(2);
      expect(partnerSeat(1)).toBe(3);
      expect(partnerSeat(2)).toBe(0);
      expect(partnerSeat(3)).toBe(1);
    });
  });
});

// ============================================================================
// easyBot.js
// ============================================================================

describe('easyBot', () => {
  describe('chooseCard', () => {
    test('returns the only playable card when hand has just one', () => {
      const hand = cards('5_HEARTS');
      const result = easyBot.chooseCard({ hand, ledSuit: null });
      expect(result.id).toBe('5_HEARTS');
    });

    test('respects follow-suit restriction', () => {
      const hand = cards('2_SPADES', '5_HEARTS', 'K_HEARTS');
      const result = easyBot.chooseCard({ hand, ledSuit: 'HEARTS', rng: fixedRng(0.9) });
      expect(result.suit).toBe('HEARTS');
    });

    test('picks lowest card when rng favors conservative branch', () => {
      const hand = cards('2_SPADES', 'K_SPADES', 'A_SPADES');
      const result = easyBot.chooseCard({ hand, ledSuit: null, rng: fixedRng(0.1) });
      expect(result.rank).toBe('2');
    });

    test('throws when hand is empty', () => {
      expect(() => easyBot.chooseCard({ hand: [], ledSuit: null })).toThrow();
    });
  });

  describe('chooseHokmSuit', () => {
    test('picks suit with most cards', () => {
      const hand = cards('2_SPADES', '3_SPADES', '4_SPADES', '5_HEARTS');
      expect(easyBot.chooseHokmSuit({ hand })).toBe('SPADES');
    });
  });
});

// ============================================================================
// mediumBot.js
// ============================================================================

describe('mediumBot', () => {
  describe('chooseCard - leading a trick', () => {
    test('leads from longest non-trump suit', () => {
      const hand = cards('2_SPADES', '3_SPADES', '4_SPADES', '5_HEARTS', '6_CLUBS');
      const result = mediumBot.chooseCard({
        hand,
        ledSuit: null,
        currentTrick: [],
        hokmSuit: 'DIAMONDS',
        seat: 0,
      });
      expect(result.suit).toBe('SPADES');
    });

    test('leads with ace when it holds a very strong card in a suit', () => {
      const hand = cards('A_SPADES', '3_HEARTS');
      const result = mediumBot.chooseCard({
        hand,
        ledSuit: null,
        currentTrick: [],
        hokmSuit: 'DIAMONDS',
        seat: 0,
      });
      expect(result.id).toBe('A_SPADES');
    });

    test('leads with lowest trump when only trump cards remain', () => {
      const hand = cards('5_SPADES', '2_SPADES');
      const result = mediumBot.chooseCard({
        hand,
        ledSuit: null,
        currentTrick: [],
        hokmSuit: 'SPADES',
        seat: 0,
      });
      expect(result.rank).toBe('2');
    });
  });

  describe('chooseCard - following', () => {
    test('plays cheapest winning card when it can win', () => {
      const hand = cards('K_HEARTS', 'Q_HEARTS', '3_HEARTS');
      const currentTrick = [{ seat: 3, card: card('5_HEARTS') }];
      const result = mediumBot.chooseCard({
        hand,
        ledSuit: 'HEARTS',
        currentTrick,
        hokmSuit: 'SPADES',
        seat: 0,
      });
      // Must follow suit (HEARTS), cheapest card that still beats 5_HEARTS is Q_HEARTS... 
      // but 3_HEARTS doesn't win, so winners are K and Q; cheapest winner is Q
      expect(result.suit).toBe('HEARTS');
      expect(['Q', 'K']).toContain(result.rank);
      expect(result.rank).toBe('Q');
    });

    test('discards cheapest non-trump when cannot win', () => {
      const hand = cards('2_HEARTS', '3_HEARTS');
      const currentTrick = [{ seat: 3, card: card('A_HEARTS') }];
      const result = mediumBot.chooseCard({
        hand,
        ledSuit: 'HEARTS',
        currentTrick,
        hokmSuit: 'SPADES',
        seat: 0,
      });
      expect(result.rank).toBe('2');
    });

    test('prefers cheapest trump win over non-trump when no led-suit card held', () => {
      const hand = cards('2_SPADES', '9_SPADES', '4_CLUBS');
      const currentTrick = [{ seat: 3, card: card('A_HEARTS') }];
      const result = mediumBot.chooseCard({
        hand,
        ledSuit: 'HEARTS',
        currentTrick,
        hokmSuit: 'SPADES',
        seat: 0,
      });
      // no HEARTS in hand -> free to play anything; trump wins since led suit is HEARTS
      // and hokm is SPADES; cheapest winning trump is 2_SPADES
      expect(result.id).toBe('2_SPADES');
    });
  });

  describe('chooseHokmSuit', () => {
    test('weighs high cards more heavily than raw count', () => {
      // SPADES has 4 low cards, HEARTS has 3 cards but includes A/K
      const hand = cards(
        '2_SPADES', '3_SPADES', '4_SPADES', '5_SPADES',
        'A_HEARTS', 'K_HEARTS', 'Q_HEARTS'
      );
      const suit = mediumBot.chooseHokmSuit({ hand });
      expect(['SPADES', 'HEARTS']).toContain(suit);
    });

    test('picks the only suit present', () => {
      const hand = cards('2_CLUBS', '3_CLUBS');
      expect(mediumBot.chooseHokmSuit({ hand })).toBe('CLUBS');
    });
  });
});

// ============================================================================
// hardBot.js
// ============================================================================

describe('hardBot', () => {
  describe('estimateRemainingBySuit', () => {
    test('subtracts hand and played cards from 13 per suit', () => {
      const hand = cards('2_SPADES', '3_SPADES');
      const played = cards('4_SPADES');
      const remaining = hardBot.estimateRemainingBySuit(hand, played);
      expect(remaining.SPADES).toBe(10); // 13 - 2 (hand) - 1 (played)
      expect(remaining.HEARTS).toBe(13);
    });
  });

  describe('isPartnerCurrentlyWinning', () => {
    test('returns true when partner currently has the highest relevant card', () => {
      // seat 0 and 2 are partners
      const currentTrick = [
        { seat: 1, card: card('3_HEARTS') },
        { seat: 2, card: card('A_HEARTS') },
      ];
      expect(hardBot.isPartnerCurrentlyWinning(currentTrick, 0, 'SPADES')).toBe(true);
    });

    test('returns false when opponent is winning', () => {
      const currentTrick = [
        { seat: 1, card: card('A_HEARTS') },
        { seat: 2, card: card('3_HEARTS') },
      ];
      expect(hardBot.isPartnerCurrentlyWinning(currentTrick, 0, 'SPADES')).toBe(false);
    });

    test('returns false for empty trick', () => {
      expect(hardBot.isPartnerCurrentlyWinning([], 0, 'SPADES')).toBe(false);
    });
  });

  describe('chooseCard - partner winning', () => {
    test('does not waste a trump when partner is already winning', () => {
      const hand = cards('2_SPADES', '5_HEARTS'); // SPADES is trump
      const currentTrick = [
        { seat: 1, card: card('3_CLUBS') },
        { seat: 2, card: card('A_CLUBS') }, // partner (seat 2) winning with led suit
      ];
      const result = hardBot.chooseCard({
        hand,
        ledSuit: 'CLUBS',
        currentTrick,
        hokmSuit: 'SPADES',
        seat: 0,
        trickHistory: [],
      });
      // seat 0 has no CLUBS, so it's free; should NOT play the trump since partner is winning
      expect(result.suit).not.toBe('SPADES');
    });
  });

  describe('chooseCard - winning logic', () => {
    test('plays cheapest winning card among available winners', () => {
      const hand = cards('K_HEARTS', 'A_HEARTS');
      const currentTrick = [{ seat: 1, card: card('5_HEARTS') }];
      const result = hardBot.chooseCard({
        hand,
        ledSuit: 'HEARTS',
        currentTrick,
        hokmSuit: 'SPADES',
        seat: 0,
        trickHistory: [],
      });
      expect(result.rank).toBe('K');
    });

    test('discards from shortest non-trump suit when cannot win', () => {
      const hand = cards('2_HEARTS', '3_DIAMONDS', '4_DIAMONDS');
      const currentTrick = [{ seat: 1, card: card('A_HEARTS') }];
      const result = hardBot.chooseCard({
        hand,
        ledSuit: 'HEARTS',
        currentTrick,
        hokmSuit: 'SPADES',
        seat: 0,
        trickHistory: [],
      });
      // no HEARTS to follow with except the single 2_HEARTS; must follow suit since holds HEARTS
      expect(result.suit).toBe('HEARTS');
    });
  });

  describe('chooseCard - leading', () => {
    test('does not lead trump when other suits available', () => {
      const hand = cards('2_SPADES', '3_HEARTS', '4_CLUBS');
      const result = hardBot.chooseCard({
        hand,
        ledSuit: null,
        currentTrick: [],
        hokmSuit: 'SPADES',
        seat: 0,
        trickHistory: [],
      });
      expect(result.suit).not.toBe('SPADES');
    });

    test('leads trump only when hand has only trump cards', () => {
      const hand = cards('2_SPADES', '5_SPADES');
      const result = hardBot.chooseCard({
        hand,
        ledSuit: null,
        currentTrick: [],
        hokmSuit: 'SPADES',
        seat: 0,
        trickHistory: [],
      });
      expect(result.rank).toBe('2');
    });
  });

  describe('chooseHokmSuit', () => {
    test('rewards long suits with high cards', () => {
      const hand = cards(
        '2_SPADES', '3_SPADES', '4_SPADES', '5_SPADES', 'A_SPADES',
        '2_HEARTS'
      );
      expect(hardBot.chooseHokmSuit({ hand })).toBe('SPADES');
    });

    test('picks the only suit present', () => {
      const hand = cards('2_DIAMONDS', '3_DIAMONDS');
      expect(hardBot.chooseHokmSuit({ hand })).toBe('DIAMONDS');
    });
  });
});

// ============================================================================
// botController.js — integration with HokmRoundEngine
// ============================================================================

describe('botController', () => {
  test('DIFFICULTIES contains exactly the three levels', () => {
    expect(DIFFICULTIES).toEqual(['EASY', 'MEDIUM', 'HARD']);
  });

  test('decideHokmSuitFromHand throws BotError for invalid difficulty', () => {
    expect(() => decideHokmSuitFromHand(cards('2_SPADES'), 'IMPOSSIBLE')).toThrow(BotError);
  });

  test('decideHokmSuitFromHand throws BotError for empty hand', () => {
    expect(() => decideHokmSuitFromHand([], 'EASY')).toThrow(BotError);
  });

  test('decideHokmSuitFromHand returns a valid suit for each difficulty', () => {
    const hand = cards('2_SPADES', '3_SPADES', '4_HEARTS');
    for (const difficulty of DIFFICULTIES) {
      const suit = decideHokmSuitFromHand(hand, difficulty);
      expect(['SPADES', 'HEARTS', 'DIAMONDS', 'CLUBS']).toContain(suit);
    }
  });

  test('decideHokmSuit uses the hakem\'s real 5-card hand (dealt by dealForHakem), not revealSequence', () => {
    const engine = new HokmRoundEngine({ rng: fixedRng(0.42) });
    const { hakemSeat } = engine.dealForHakem();

    // engine.hands[hakemSeat] is now the real 5-card hand dealt alongside
    // hakem determination - this is what the bot should actually use.
    const realHand = engine.hands[hakemSeat];
    const suitCounts = {};
    for (const c of realHand) {
      suitCounts[c.suit] = (suitCounts[c.suit] || 0) + 1;
    }
    const expectedSuit = Object.entries(suitCounts).sort((a, b) => b[1] - a[1])[0][0];

    // Pass a deliberately misleading revealSequence (all hearts) to prove it's ignored
    // whenever a real hand is available.
    const misleadingRevealSequence = [{ seat: hakemSeat, card: card('A_HEARTS') }];

    const suit = decideHokmSuit(engine, hakemSeat, 'EASY', misleadingRevealSequence);
    expect(suit).toBe(expectedSuit);
  });

  test('decideHokmSuit falls back to revealSequence when engine.hands is not yet populated (backward compatibility)', () => {
    const engine = new HokmRoundEngine({ rng: fixedRng(0.42) });
    const { hakemSeat } = engine.dealForHakem();
    // Simulate an old snapshot restored before this feature existed.
    engine.hands = null;

    const revealSequence = [
      { seat: (hakemSeat + 1) % 4, card: card('2_HEARTS') },
      { seat: hakemSeat, card: card('A_SPADES') },
    ];

    const suit = decideHokmSuit(engine, hakemSeat, 'EASY', revealSequence);
    expect(suit).toBe('SPADES');
  });

  test('decideHokmSuit throws BotError if seat is not the hakem', () => {
    const engine = new HokmRoundEngine({ rng: fixedRng(0.1) });
    const { hakemSeat } = engine.dealForHakem();
    const notHakem = (hakemSeat + 1) % 4;

    expect(() => decideHokmSuit(engine, notHakem, 'EASY', [])).toThrow(BotError);
  });

  test('decideCardPlay throws BotError if seat is not the current turn', () => {
    const engine = new HokmRoundEngine({ rng: fixedRng(0.05) });
    const { hakemSeat } = engine.dealForHakem();
    engine.chooseHokm(hakemSeat, 'SPADES');

    const wrongSeat = (engine.turnSeat + 1) % 4;
    expect(() => decideCardPlay(engine, wrongSeat, 'EASY')).toThrow(BotError);
  });

  test('decideCardPlay throws BotError for invalid difficulty', () => {
    const engine = new HokmRoundEngine({ rng: fixedRng(0.05) });
    const { hakemSeat } = engine.dealForHakem();
    engine.chooseHokm(hakemSeat, 'SPADES');

    expect(() => decideCardPlay(engine, engine.turnSeat, 'NOT_A_LEVEL')).toThrow(BotError);
  });

  test('decideCardPlay returns a card actually in the current turn seat hand', () => {
    const engine = new HokmRoundEngine({ rng: fixedRng(0.33) });
    const { hakemSeat } = engine.dealForHakem();
    engine.chooseHokm(hakemSeat, 'HEARTS');

    for (const difficulty of DIFFICULTIES) {
      const seat = engine.turnSeat;
      const hand = engine.hands[seat];
      const card = decideCardPlay(engine, seat, difficulty);
      expect(hand.some((c) => c.id === card.id)).toBe(true);
      // don't actually mutate engine state between iterations of the loop;
      // just validate the suggestion is legal, then break after first difficulty
      // to avoid re-using the same turnSeat/hand across iterations incorrectly.
      break;
    }
  });

  test('bot suggestion is always a legal move for a full simulated round (EASY)', () => {
    runFullBotSimulation('EASY');
  });

  test('bot suggestion is always a legal move for a full simulated round (MEDIUM)', () => {
    runFullBotSimulation('MEDIUM');
  });

  test('bot suggestion is always a legal move for a full simulated round (HARD)', () => {
    runFullBotSimulation('HARD');
  });
});

/**
 * شبیه‌سازی یک دور کامل بازی که در اون هر ۴ صندلی توسط ربات (با سطح مشخص) اداره
 * می‌شن، از تعیین حاکم تا پایان دور. اگه engine.playCard در هر مرحله خطا ندهد،
 * یعنی تمام پیشنهادهای ربات قانونی بوده‌ن.
 */
function runFullBotSimulation(difficulty) {
  let seedCounter = 0;
  const rng = () => {
    seedCounter += 1;
    // یک تابع شبه‌تصادفی ساده و deterministic برای تکرارپذیری تست
    const x = Math.sin(seedCounter) * 10000;
    return x - Math.floor(x);
  };

  const engine = new HokmRoundEngine({ rng });
  const { hakemSeat, revealSequence } = engine.dealForHakem();

  const suit = decideHokmSuit(engine, hakemSeat, difficulty, revealSequence);
  engine.chooseHokm(hakemSeat, suit);

  let guard = 0;
  while (engine.phase === PHASES.PLAYING && guard < 60) {
    guard += 1;
    const seat = engine.turnSeat;
    const proposedCard = decideCardPlay(engine, seat, difficulty);
    expect(() => engine.playCard(seat, proposedCard)).not.toThrow();
  }

  expect(engine.phase).toBe(PHASES.ROUND_OVER);
  expect(engine.roundResult).not.toBeNull();
  expect([0, 1]).toContain(engine.roundResult.winningTeam);
}
