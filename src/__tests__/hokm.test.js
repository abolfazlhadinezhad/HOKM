// تست‌های unit برای منطق بازی حکم — فاز ۴

const {
  SUITS,
  RANKS,
  RANK_POWER,
  PLAYERS_COUNT,
  CARDS_PER_PLAYER,
  TRICKS_PER_ROUND,
  TRICKS_TO_WIN_ROUND,
  TEAM_OF_SEAT,
  makeCard,
  createOrderedDeck,
  shuffle,
  createShuffledDeck,
  dealToFindHakem,
  dealInitialFive,
  dealRemaining,
  dealFullHands,
  INITIAL_HAND_SIZE,
  selectHokmSuit,
  HokmSelectionError,
  isValidPlay,
  determineTrickWinner,
  InvalidMoveError,
  hasSuit,
  createInitialScoreState,
  recordTrickWin,
  checkRoundOver,
  nextSeat,
  HokmRoundEngine,
  PHASES,
  GameStateError,
} = require('../game/hokm');

// ============================================================================
// constants.js
// ============================================================================

describe('constants', () => {
  test('SUITS includes all 4 suits', () => {
    expect(SUITS).toHaveLength(4);
    expect(SUITS).toEqual(['SPADES', 'HEARTS', 'DIAMONDS', 'CLUBS']);
  });

  test('RANKS includes all 13 ranks from 2 to A', () => {
    expect(RANKS).toHaveLength(13);
    expect(RANKS[0]).toBe('2');
    expect(RANKS[12]).toBe('A');
  });

  test('RANK_POWER assigns increasing power to ranks', () => {
    expect(RANK_POWER['2']).toBe(0);
    expect(RANK_POWER['A']).toBe(12);
    for (let i = 1; i < RANKS.length; i++) {
      expect(RANK_POWER[RANKS[i]]).toBeGreaterThan(RANK_POWER[RANKS[i - 1]]);
    }
  });

  test('TEAM_OF_SEAT maps seats 0,2 to team 0 and seats 1,3 to team 1', () => {
    expect(TEAM_OF_SEAT[0]).toBe(0);
    expect(TEAM_OF_SEAT[1]).toBe(1);
    expect(TEAM_OF_SEAT[2]).toBe(0);
    expect(TEAM_OF_SEAT[3]).toBe(1);
  });

  test('PLAYERS_COUNT is 4, CARDS_PER_PLAYER is 13, TRICKS_PER_ROUND is 13', () => {
    expect(PLAYERS_COUNT).toBe(4);
    expect(CARDS_PER_PLAYER).toBe(13);
    expect(TRICKS_PER_ROUND).toBe(13);
    expect(TRICKS_TO_WIN_ROUND).toBe(7);
  });
});

// ============================================================================
// deck.js
// ============================================================================

describe('deck', () => {
  test('makeCard creates card with rank, suit, and id', () => {
    const card = makeCard('A', 'SPADES');
    expect(card).toEqual({ rank: 'A', suit: 'SPADES', id: 'A_SPADES' });
  });

  test('createOrderedDeck creates 52 unique cards', () => {
    const deck = createOrderedDeck();
    expect(deck).toHaveLength(52);
    const ids = deck.map((c) => c.id);
    expect(new Set(ids).size).toBe(52);
  });

  test('createOrderedDeck has all suits and ranks', () => {
    const deck = createOrderedDeck();
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        expect(deck).toEqual(expect.arrayContaining([expect.objectContaining({ rank, suit })]));
      }
    }
  });

  test('shuffle returns a new array without mutating original', () => {
    const original = [1, 2, 3, 4, 5];
    const originalCopy = [...original];
    const shuffled = shuffle(original);
    expect(original).toEqual(originalCopy);
    expect(shuffled).toHaveLength(original.length);
    expect(new Set(shuffled)).toEqual(new Set(original));
  });

  test('shuffle with deterministic rng produces consistent result', () => {
    let seed = 42;
    const deterministicRng = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const deck1 = createShuffledDeck(deterministicRng);
    seed = 42;
    const deck2 = createShuffledDeck(deterministicRng);
    expect(deck1.map((c) => c.id)).toEqual(deck2.map((c) => c.id));
  });

  test('createShuffledDeck returns 52 cards', () => {
    const deck = createShuffledDeck();
    expect(deck).toHaveLength(52);
  });
});

// ============================================================================
// dealer.js
// ============================================================================

describe('dealer', () => {
  test('dealToFindHakem returns hakemSeat and revealSequence', () => {
    const result = dealToFindHakem(0);
    expect(result).toHaveProperty('hakemSeat');
    expect(result).toHaveProperty('revealSequence');
    expect(typeof result.hakemSeat).toBe('number');
    expect(result.hakemSeat).toBeGreaterThanOrEqual(0);
    expect(result.hakemSeat).toBeLessThan(4);
  });

  test('dealToFindHakem hakem is the player who got an Ace', () => {
    const { hakemSeat, revealSequence } = dealToFindHakem(0);
    // The last card revealed is the Ace that determined hakem
    const lastReveal = revealSequence[revealSequence.length - 1];
    expect(lastReveal.card.rank).toBe('A');
    expect(lastReveal.seat).toBe(hakemSeat);
  });

  test('dealToFindHakem stops at the first Ace', () => {
    const { revealSequence } = dealToFindHakem(0);
    const aceIndex = revealSequence.findIndex((p) => p.card.rank === 'A');
    // All cards before the Ace should not be Aces
    for (let i = 0; i < aceIndex; i++) {
      expect(revealSequence[i].card.rank).not.toBe('A');
    }
  });

  test('dealToFindHakem respects startSeat rotation', () => {
    // Run multiple times with different start seats to ensure no crash
    for (let start = 0; start < 4; start++) {
      const { hakemSeat } = dealToFindHakem(start);
      expect(hakemSeat).toBeGreaterThanOrEqual(0);
      expect(hakemSeat).toBeLessThan(4);
    }
  });

  test('dealFullHands deals 13 cards to each of 4 players', () => {
    const { hands } = dealFullHands(0);
    expect(Object.keys(hands)).toHaveLength(4);
    for (let seat = 0; seat < 4; seat++) {
      expect(hands[seat]).toHaveLength(13);
    }
  });

  test('dealFullHands distributes all 52 cards uniquely', () => {
    const { hands } = dealFullHands(0);
    const allCards = [...hands[0], ...hands[1], ...hands[2], ...hands[3]];
    expect(allCards).toHaveLength(52);
    const ids = allCards.map((c) => c.id);
    expect(new Set(ids).size).toBe(52);
  });

  test('dealFullHands respects startSeat rotation', () => {
    const { hands } = dealFullHands(2);
    // Each player still gets exactly 13 cards
    for (let seat = 0; seat < 4; seat++) {
      expect(hands[seat]).toHaveLength(13);
    }
  });

  test('dealInitialFive deals exactly 5 cards to each of 4 players', () => {
    const { hands } = dealInitialFive(0);
    expect(INITIAL_HAND_SIZE).toBe(5);
    for (let seat = 0; seat < 4; seat++) {
      expect(hands[seat]).toHaveLength(5);
    }
  });

  test('dealInitialFive returns a remainingDeck of exactly 32 unique cards not present in any hand', () => {
    const { hands, remainingDeck } = dealInitialFive(0);
    expect(remainingDeck).toHaveLength(32);

    const dealtIds = new Set([...hands[0], ...hands[1], ...hands[2], ...hands[3]].map((c) => c.id));
    const remainingIds = remainingDeck.map((c) => c.id);
    expect(new Set(remainingIds).size).toBe(32);
    for (const id of remainingIds) {
      expect(dealtIds.has(id)).toBe(false);
    }
  });

  test('dealInitialFive + dealRemaining together distribute all 52 cards uniquely, 13 per player', () => {
    const startSeat = 1;
    const { hands: initialHands, remainingDeck } = dealInitialFive(startSeat);
    const { hands: finalHands } = dealRemaining(initialHands, remainingDeck, startSeat);

    for (let seat = 0; seat < 4; seat++) {
      expect(finalHands[seat]).toHaveLength(13);
    }
    const allCards = [...finalHands[0], ...finalHands[1], ...finalHands[2], ...finalHands[3]];
    expect(allCards).toHaveLength(52);
    expect(new Set(allCards.map((c) => c.id)).size).toBe(52);
  });

  test('dealRemaining preserves each player\'s original 5 cards as a prefix of their final 13', () => {
    const startSeat = 0;
    const { hands: initialHands, remainingDeck } = dealInitialFive(startSeat);
    const { hands: finalHands } = dealRemaining(initialHands, remainingDeck, startSeat);

    for (let seat = 0; seat < 4; seat++) {
      const originalIds = initialHands[seat].map((c) => c.id);
      const finalPrefixIds = finalHands[seat].slice(0, 5).map((c) => c.id);
      expect(finalPrefixIds).toEqual(originalIds);
    }
  });

  test('dealRemaining does not mutate the existingHands argument', () => {
    const startSeat = 0;
    const { hands: initialHands, remainingDeck } = dealInitialFive(startSeat);
    const snapshotBefore = JSON.parse(JSON.stringify(initialHands));

    dealRemaining(initialHands, remainingDeck, startSeat);

    expect(initialHands).toEqual(snapshotBefore);
  });
});

// ============================================================================
// hokmSelection.js
// ============================================================================

describe('hokmSelection', () => {
  test('selectHokmSuit returns the suit if valid', () => {
    for (const suit of SUITS) {
      expect(selectHokmSuit(suit)).toBe(suit);
    }
  });

  test('selectHokmSuit throws HokmSelectionError for invalid suit', () => {
    expect(() => selectHokmSuit('JOKER')).toThrow(HokmSelectionError);
    expect(() => selectHokmSuit('spades')).toThrow(HokmSelectionError);
    expect(() => selectHokmSuit('')).toThrow(HokmSelectionError);
  });
});

// ============================================================================
// turnOrder.js
// ============================================================================

describe('turnOrder', () => {
  test('nextSeat cycles through 0-3', () => {
    expect(nextSeat(0)).toBe(1);
    expect(nextSeat(1)).toBe(2);
    expect(nextSeat(2)).toBe(3);
    expect(nextSeat(3)).toBe(0);
  });
});

// ============================================================================
// trickRules.js
// ============================================================================

describe('trickRules', () => {
  describe('hasSuit', () => {
    test('returns true if hand has a card of the suit', () => {
      const hand = [makeCard('2', 'SPADES'), makeCard('A', 'HEARTS')];
      expect(hasSuit(hand, 'SPADES')).toBe(true);
    });

    test('returns false if hand has no card of the suit', () => {
      const hand = [makeCard('2', 'SPADES'), makeCard('A', 'HEARTS')];
      expect(hasSuit(hand, 'DIAMONDS')).toBe(false);
    });
  });

  describe('isValidPlay', () => {
    test('allows any card when ledSuit is null (first play)', () => {
      const hand = [makeCard('2', 'SPADES'), makeCard('A', 'HEARTS')];
      expect(() => isValidPlay(hand, hand[0], null)).not.toThrow();
      expect(() => isValidPlay(hand, hand[1], null)).not.toThrow();
    });

    test('allows playing a card of the led suit', () => {
      const hand = [makeCard('2', 'SPADES'), makeCard('A', 'HEARTS')];
      expect(() => isValidPlay(hand, hand[0], 'SPADES')).not.toThrow();
    });

    test('throws if player has led suit but plays different suit', () => {
      const hand = [makeCard('2', 'SPADES'), makeCard('A', 'HEARTS')];
      expect(() => isValidPlay(hand, hand[1], 'SPADES')).toThrow(InvalidMoveError);
    });

    test('allows any card if player has no led suit', () => {
      const hand = [makeCard('2', 'HEARTS'), makeCard('A', 'DIAMONDS')];
      expect(() => isValidPlay(hand, hand[0], 'SPADES')).not.toThrow();
      expect(() => isValidPlay(hand, hand[1], 'SPADES')).not.toThrow();
    });

    test('throws if card is not in hand', () => {
      const hand = [makeCard('2', 'SPADES')];
      const fakeCard = makeCard('A', 'HEARTS');
      expect(() => isValidPlay(hand, fakeCard, null)).toThrow(InvalidMoveError);
    });
  });

  describe('determineTrickWinner', () => {
    test('highest card of led suit wins when no trump is played', () => {
      const plays = [
        { seat: 0, card: makeCard('2', 'SPADES') },
        { seat: 1, card: makeCard('K', 'SPADES') },
        { seat: 2, card: makeCard('5', 'HEARTS') },
        { seat: 3, card: makeCard('9', 'SPADES') },
      ];
      const { winningSeat } = determineTrickWinner(plays, 'DIAMONDS');
      expect(winningSeat).toBe(1); // K of SPADES
    });

    test('highest trump wins over any non-trump card', () => {
      const plays = [
        { seat: 0, card: makeCard('A', 'SPADES') },
        { seat: 1, card: makeCard('2', 'HEARTS') },
        { seat: 2, card: makeCard('K', 'HEARTS') },
        { seat: 3, card: makeCard('Q', 'HEARTS') },
      ];
      const { winningSeat } = determineTrickWinner(plays, 'SPADES');
      expect(winningSeat).toBe(0); // A of SPADES (trump) beats all hearts
    });

    test('lowest trump beats highest non-trump', () => {
      const plays = [
        { seat: 0, card: makeCard('A', 'HEARTS') },
        { seat: 1, card: makeCard('2', 'SPADES') },
      ];
      const { winningSeat } = determineTrickWinner(plays, 'SPADES');
      expect(winningSeat).toBe(1); // 2 of SPADES (trump) beats A of HEARTS
    });

    test('highest trump among multiple trumps wins', () => {
      const plays = [
        { seat: 0, card: makeCard('K', 'SPADES') },
        { seat: 1, card: makeCard('2', 'HEARTS') },
        { seat: 2, card: makeCard('A', 'SPADES') },
        { seat: 3, card: makeCard('Q', 'HEARTS') },
      ];
      const { winningSeat } = determineTrickWinner(plays, 'SPADES');
      expect(winningSeat).toBe(2); // A of SPADES beats K of SPADES
    });

    test('throws on empty plays array', () => {
      expect(() => determineTrickWinner([], 'SPADES')).toThrow();
    });
  });
});

// ============================================================================
// scoring.js
// ============================================================================

describe('scoring', () => {
  test('createInitialScoreState starts with 0 tricks', () => {
    const state = createInitialScoreState();
    expect(state.tricksWon).toEqual({ 0: 0, 1: 0 });
    expect(state.tricksPlayed).toBe(0);
  });

  test('recordTrickWin increments correct team', () => {
    const state = createInitialScoreState();
    const updated = recordTrickWin(state, 0); // seat 0 -> team 0
    expect(updated.tricksWon[0]).toBe(1);
    expect(updated.tricksWon[1]).toBe(0);
    expect(updated.tricksPlayed).toBe(1);
  });

  test('recordTrickWin increments team 1 for seats 1 and 3', () => {
    let state = createInitialScoreState();
    state = recordTrickWin(state, 1);
    expect(state.tricksWon[1]).toBe(1);
    state = recordTrickWin(state, 3);
    expect(state.tricksWon[1]).toBe(2);
  });

  test('recordTrickWin throws for invalid seat', () => {
    const state = createInitialScoreState();
    expect(() => recordTrickWin(state, 5)).toThrow();
  });

  test('checkRoundOver returns isOver when team reaches 7 tricks', () => {
    const state = {
      tricksWon: { 0: 7, 1: 5 },
      tricksPlayed: 12,
    };
    const result = checkRoundOver(state);
    expect(result.isOver).toBe(true);
    expect(result.winningTeam).toBe(0);
    expect(result.reason).toBe('TEAM_REACHED_SEVEN_TRICKS');
  });

  test('checkRoundOver returns not over when no team has 7', () => {
    const state = {
      tricksWon: { 0: 5, 1: 4 },
      tricksPlayed: 9,
    };
    const result = checkRoundOver(state);
    expect(result.isOver).toBe(false);
  });

  test('checkRoundOver handles all 13 tricks played', () => {
    const state = {
      tricksWon: { 0: 7, 1: 6 },
      tricksPlayed: 13,
    };
    const result = checkRoundOver(state);
    expect(result.isOver).toBe(true);
    expect(result.winningTeam).toBe(0);
    expect(result.reason).toBe('TEAM_REACHED_SEVEN_TRICKS');
  });

  test('checkRoundOver handles tie at end (edge case)', () => {
    const state = {
      tricksWon: { 0: 6, 1: 7 },
      tricksPlayed: 13,
    };
    const result = checkRoundOver(state);
    expect(result.isOver).toBe(true);
    expect(result.winningTeam).toBe(1);
  });
});

// ============================================================================
// gameEngine.js — HokmRoundEngine
// ============================================================================

describe('HokmRoundEngine', () => {
  // Deterministic RNG for reproducible tests
  let seed;
  const deterministicRng = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  beforeEach(() => {
    seed = 12345;
  });

  test('starts in HAKEM_SELECTION phase', () => {
    const engine = new HokmRoundEngine({ rng: deterministicRng });
    expect(engine.phase).toBe(PHASES.HAKEM_SELECTION);
  });

  test('dealForHakem transitions to HOKM_SELECTION', () => {
    const engine = new HokmRoundEngine({ rng: deterministicRng });
    const result = engine.dealForHakem();
    expect(engine.phase).toBe(PHASES.HOKM_SELECTION);
    expect(result).toHaveProperty('hakemSeat');
    expect(result).toHaveProperty('revealSequence');
  });

  test('dealForHakem immediately deals exactly 5 cards to each player (visible to all, before hokm is chosen)', () => {
    const engine = new HokmRoundEngine({ rng: deterministicRng });
    engine.dealForHakem();
    for (let seat = 0; seat < 4; seat++) {
      expect(engine.hands[seat]).toHaveLength(5);
    }
  });

  test('getPlayerView in HOKM_SELECTION phase shows every seat their own 5 cards, not just the hakem', () => {
    const engine = new HokmRoundEngine({ rng: deterministicRng });
    const { hakemSeat } = engine.dealForHakem();
    for (let seat = 0; seat < 4; seat++) {
      const view = engine.getPlayerView(seat);
      // Own hand: fully visible, exactly 5 cards - regardless of whether this
      // seat is the hakem. Only the hakem *decides* the suit, but everyone
      // can already see their own initial 5.
      expect(view.hands[seat]).toHaveLength(5);
      // Other seats: only cardCount is exposed, never actual cards.
      for (let otherSeat = 0; otherSeat < 4; otherSeat++) {
        if (otherSeat === seat) continue;
        expect(view.hands[otherSeat]).toEqual({ cardCount: 5 });
      }
    }
    expect(hakemSeat).toBeGreaterThanOrEqual(0);
  });

  test('dealForHakem with forcedHakemSeat (round 2+) still deals the initial 5 cards to everyone', () => {
    const engine = new HokmRoundEngine({ rng: deterministicRng, forcedHakemSeat: 2, startSeat: 2 });
    const { hakemSeat, revealSequence } = engine.dealForHakem();
    expect(hakemSeat).toBe(2);
    expect(revealSequence).toEqual([]); // no single-card reveal on forced rounds
    for (let seat = 0; seat < 4; seat++) {
      expect(engine.hands[seat]).toHaveLength(5);
    }
  });

  test('chooseHokm completes each hand from 5 to 13 cards, preserving the original 5 as a prefix', () => {
    const engine = new HokmRoundEngine({ rng: deterministicRng });
    const { hakemSeat } = engine.dealForHakem();
    const initialFiveIds = {};
    for (let seat = 0; seat < 4; seat++) {
      initialFiveIds[seat] = engine.hands[seat].map((c) => c.id);
    }

    engine.chooseHokm(hakemSeat, 'SPADES');

    for (let seat = 0; seat < 4; seat++) {
      expect(engine.hands[seat]).toHaveLength(13);
      expect(engine.hands[seat].slice(0, 5).map((c) => c.id)).toEqual(initialFiveIds[seat]);
    }
    // All 52 cards distributed uniquely across the 4 completed hands.
    const allIds = [0, 1, 2, 3].flatMap((seat) => engine.hands[seat].map((c) => c.id));
    expect(new Set(allIds).size).toBe(52);
  });

  test('chooseHokm transitions to PLAYING and deals hands', () => {
    const engine = new HokmRoundEngine({ rng: deterministicRng });
    const { hakemSeat } = engine.dealForHakem();
    const result = engine.chooseHokm(hakemSeat, 'SPADES');
    expect(engine.phase).toBe(PHASES.PLAYING);
    expect(result.hokmSuit).toBe('SPADES');
    expect(result.firstTurnSeat).toBe(hakemSeat);
    // Each player should have 13 cards
    for (let seat = 0; seat < 4; seat++) {
      expect(engine.hands[seat]).toHaveLength(13);
    }
  });

  test('chooseHokm throws if not called by hakem', () => {
    const engine = new HokmRoundEngine({ rng: deterministicRng });
    const { hakemSeat } = engine.dealForHakem();
    const wrongSeat = (hakemSeat + 1) % 4;
    expect(() => engine.chooseHokm(wrongSeat, 'SPADES')).toThrow(HokmSelectionError);
  });

  test('playCard advances turn and tracks trick', () => {
    const engine = new HokmRoundEngine({ rng: deterministicRng });
    const { hakemSeat } = engine.dealForHakem();
    engine.chooseHokm(hakemSeat, 'SPADES');

    const card = engine.hands[hakemSeat][0];
    const result = engine.playCard(hakemSeat, card);

    expect(result.trickComplete).toBe(false);
    expect(engine.currentTrick).toHaveLength(1);
    expect(engine.turnSeat).toBe((hakemSeat + 1) % 4);
  });

  test('playCard throws if wrong seat plays', () => {
    const engine = new HokmRoundEngine({ rng: deterministicRng });
    const { hakemSeat } = engine.dealForHakem();
    engine.chooseHokm(hakemSeat, 'SPADES');

    const wrongSeat = (hakemSeat + 1) % 4;
    const card = engine.hands[wrongSeat][0];
    expect(() => engine.playCard(wrongSeat, card)).toThrow(InvalidMoveError);
  });

  test('playCard throws if card is not in hand', () => {
    const engine = new HokmRoundEngine({ rng: deterministicRng });
    const { hakemSeat } = engine.dealForHakem();
    engine.chooseHokm(hakemSeat, 'SPADES');

    const fakeCard = makeCard('2', 'CLUBS');
    expect(() => engine.playCard(hakemSeat, fakeCard)).toThrow(InvalidMoveError);
  });

  test('playCard completes trick when 4 cards are played', () => {
    const engine = new HokmRoundEngine({ rng: deterministicRng });
    const { hakemSeat } = engine.dealForHakem();
    engine.chooseHokm(hakemSeat, 'SPADES');

    let currentSeat = hakemSeat;
    for (let i = 0; i < 4; i++) {
      const hand = engine.hands[currentSeat];
      const ledSuit = engine.ledSuit;
      // Follow suit if possible, otherwise play first card
      const card = ledSuit ? hand.find((c) => c.suit === ledSuit) || hand[0] : hand[0];
      const result = engine.playCard(currentSeat, card);
      if (i < 3) {
        expect(result.trickComplete).toBe(false);
      } else {
        expect(result.trickComplete).toBe(true);
        expect(result).toHaveProperty('trickWinnerSeat');
      }
      currentSeat = (currentSeat + 1) % 4;
    }
  });

  test('full round can be played to completion', () => {
    const engine = new HokmRoundEngine({ rng: deterministicRng });
    const { hakemSeat } = engine.dealForHakem();
    engine.chooseHokm(hakemSeat, 'HEARTS');

    let roundOver = false;

    // Play up to 13 tricks (round should end when a team reaches 7)
    for (let trick = 0; trick < TRICKS_PER_ROUND && !roundOver; trick++) {
      for (let p = 0; p < PLAYERS_COUNT; p++) {
        const currentSeat = engine.turnSeat;
        const hand = engine.hands[currentSeat];
        const ledSuit = engine.ledSuit;
        // Follow suit if possible, otherwise play first card
        const card = ledSuit ? hand.find((c) => c.suit === ledSuit) || hand[0] : hand[0];
        const result = engine.playCard(currentSeat, card);

        if (result.roundOver) {
          roundOver = true;
          expect(engine.phase).toBe(PHASES.ROUND_OVER);
          expect(engine.roundResult).not.toBeNull();
          expect(engine.roundResult.winningTeam).toBeDefined();
          break;
        }
      }
    }

    expect(roundOver).toBe(true);
  });

  test('toJSON and fromJSON round-trip preserves state', () => {
    const engine = new HokmRoundEngine({ rng: deterministicRng });
    const { hakemSeat } = engine.dealForHakem();
    engine.chooseHokm(hakemSeat, 'CLUBS');

    // Play one card to create some state
    const card = engine.hands[hakemSeat][0];
    engine.playCard(hakemSeat, card);

    const json = engine.toJSON();
    const restored = HokmRoundEngine.fromJSON(json, { rng: deterministicRng });

    expect(restored.phase).toBe(engine.phase);
    expect(restored.hakemSeat).toBe(engine.hakemSeat);
    expect(restored.hokmSuit).toBe(engine.hokmSuit);
    expect(restored.turnSeat).toBe(engine.turnSeat);
    expect(restored.currentTrick).toHaveLength(engine.currentTrick.length);
  });

  test('toJSON/fromJSON round-trip mid-HOKM_SELECTION (between dealForHakem and chooseHokm) preserves the remaining deck so chooseHokm still completes hands correctly', () => {
    // این دقیقاً سناریوی واقعیه: بین تعیین حاکم و انتخاب خال حکم، room توی
    // Redis ذخیره و دوباره خونده می‌شه (دو request/socket-event مجزا).
    const engine = new HokmRoundEngine({ rng: deterministicRng });
    const { hakemSeat } = engine.dealForHakem();
    const fiveCardIds = {};
    for (let seat = 0; seat < 4; seat++) {
      fiveCardIds[seat] = engine.hands[seat].map((c) => c.id);
    }

    const json = engine.toJSON();
    // rng عمداً یک instance تازه/بی‌ربط می‌گیره - چون chooseHokm دیگه نباید
    // اصلاً rng صدا بزنه؛ اگه بزنه، این تست fail می‌شه چون خروجی با fiveCardIds
    // سازگار نمی‌مونه.
    let otherSeed = 999;
    const otherRng = () => {
      otherSeed = (otherSeed * 48271) % 2147483647;
      return (otherSeed - 1) / 2147483646;
    };
    const restored = HokmRoundEngine.fromJSON(json, { rng: otherRng });

    expect(restored.phase).toBe(PHASES.HOKM_SELECTION);
    for (let seat = 0; seat < 4; seat++) {
      expect(restored.hands[seat].map((c) => c.id)).toEqual(fiveCardIds[seat]);
    }

    restored.chooseHokm(hakemSeat, 'HEARTS');

    expect(restored.phase).toBe(PHASES.PLAYING);
    for (let seat = 0; seat < 4; seat++) {
      expect(restored.hands[seat]).toHaveLength(13);
      expect(restored.hands[seat].slice(0, 5).map((c) => c.id)).toEqual(fiveCardIds[seat]);
    }
    const allIds = [0, 1, 2, 3].flatMap((seat) => restored.hands[seat].map((c) => c.id));
    expect(new Set(allIds).size).toBe(52);
  });

  test('getPlayerView hides other players cards', () => {
    const engine = new HokmRoundEngine({ rng: deterministicRng });
    const { hakemSeat } = engine.dealForHakem();
    engine.chooseHokm(hakemSeat, 'DIAMONDS');

    const view = engine.getPlayerView(hakemSeat);
    // Viewer sees their own hand fully
    expect(view.hands[hakemSeat]).toEqual(engine.hands[hakemSeat]);
    // Other players only show card count
    for (let seat = 0; seat < 4; seat++) {
      if (seat !== hakemSeat) {
        expect(view.hands[seat]).toHaveProperty('cardCount');
        expect(view.hands[seat].cardCount).toBe(13);
        expect(Array.isArray(view.hands[seat])).toBe(false);
      }
    }
  });

  test('throws if operations called in wrong phase', () => {
    const engine = new HokmRoundEngine({ rng: deterministicRng });
    // Can't playCard in HAKEM_SELECTION
    expect(() => engine.playCard(0, makeCard('2', 'SPADES'))).toThrow(GameStateError);
    // Can't chooseHokm in HAKEM_SELECTION
    expect(() => engine.chooseHokm(0, 'SPADES')).toThrow(GameStateError);
  });
});
