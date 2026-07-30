// تست‌های آموزش داخل‌برنامه‌ای حکم ۴ نفره — فاز ۱۵
//
// این فایل سه لایه رو تست می‌کنه:
//   ۱) dealRigger: آیا rng ساخته‌شده واقعاً هر ترتیب دلخواه دسته رو تولید می‌کنه؟
//   ۲) dealPlan + script: آیا دیل نهایی دقیقاً همون SCRIPTED_HANDS رو می‌سازه؟
//   ۳) TutorialEngine: کل سناریوی ۹ دستی رو از اول تا آخر (روی موتور واقعی
//      HokmRoundEngine) بازی می‌کنه و enforcement (رد کارت/seat اشتباه) رو
//      هم چک می‌کنه.

const { createOrderedDeck, shuffle } = require('../game/hokm/deck');
const { solveRngSequenceForOrder, makeSequenceRng } = require('../game/hokm/tutorial/dealRigger');
const { buildFindHakemDeckOrder, buildFullHandsDeckOrder, buildTutorialRng } = require('../game/hokm/tutorial/dealPlan');
const { SCRIPTED_HANDS, TRICK_PLAN, USER_SEAT, TUTORIAL_HOKM_SUIT, allCardIds } = require('../game/hokm/tutorial/script');
const { TutorialEngine, TutorialActionError, TUTORIAL_STEPS } = require('../game/hokm/tutorial/tutorialEngine');
const { PHASES } = require('../game/hokm/gameEngine');

// ============================================================================
// dealRigger.js
// ============================================================================

describe('dealRigger', () => {
  test('solveRngSequenceForOrder forces shuffle to produce the exact target order', () => {
    const orderedIds = createOrderedDeck().map((c) => c.id);
    const target = [...orderedIds].reverse(); // یک ترتیب دلخواه و متفاوت از ترتیب طبیعی
    const rngValues = solveRngSequenceForOrder(target);
    const rng = makeSequenceRng(rngValues);

    const shuffled = shuffle(createOrderedDeck(), rng);
    expect(shuffled.map((c) => c.id)).toEqual(target);
  });

  test('solveRngSequenceForOrder works for an arbitrary custom permutation', () => {
    const orderedIds = createOrderedDeck().map((c) => c.id);
    const custom = [...orderedIds];
    // یک permutation دلخواه: هر ۲ کارت رو جابه‌جا کن
    for (let i = 0; i < custom.length - 1; i += 2) {
      [custom[i], custom[i + 1]] = [custom[i + 1], custom[i]];
    }
    const rngValues = solveRngSequenceForOrder(custom);
    const rng = makeSequenceRng(rngValues);
    const shuffled = shuffle(createOrderedDeck(), rng);
    expect(shuffled.map((c) => c.id)).toEqual(custom);
  });

  test('solveRngSequenceForOrder throws on wrong-length input', () => {
    expect(() => solveRngSequenceForOrder(['A_SPADES'])).toThrow();
  });

  test('makeSequenceRng throws once the sequence is exhausted', () => {
    const rng = makeSequenceRng([0.1]);
    expect(rng()).toBe(0.1);
    expect(() => rng()).toThrow();
  });
});

// ============================================================================
// script.js — internal consistency
// ============================================================================

describe('tutorial script', () => {
  test('SCRIPTED_HANDS has exactly 4 seats of 13 unique cards each, 52 total unique', () => {
    const allIds = [];
    for (let seat = 0; seat < 4; seat += 1) {
      expect(SCRIPTED_HANDS[seat]).toHaveLength(13);
      allIds.push(...SCRIPTED_HANDS[seat]);
    }
    expect(allIds).toHaveLength(52);
    expect(new Set(allIds).size).toBe(52);
    expect(new Set(allIds)).toEqual(new Set(allCardIds()));
  });

  test('TRICK_PLAN covers all 52 cards exactly once across its plays (or fewer if round ends early)', () => {
    const playedIds = [];
    for (const trick of TRICK_PLAN) {
      expect(trick.plays).toHaveLength(4);
      for (const play of trick.plays) {
        playedIds.push(play.cardId);
      }
    }
    // هیچ تکراری نباید باشه
    expect(new Set(playedIds).size).toBe(playedIds.length);
    // هر کارتِ بازی‌شده باید واقعاً تو دستِ همون seat (طبق SCRIPTED_HANDS) باشه
    for (const trick of TRICK_PLAN) {
      for (const play of trick.plays) {
        expect(SCRIPTED_HANDS[play.seat]).toContain(play.cardId);
      }
    }
  });

  test('user (seat 0) is void in CLUBS for the entire hand (required for the void+trump teaching step)', () => {
    const userClubs = SCRIPTED_HANDS[USER_SEAT].filter((id) => id.endsWith('_CLUBS'));
    expect(userClubs).toHaveLength(0);
  });
});

// ============================================================================
// dealPlan.js — derives correct rng from the scripted hands
// ============================================================================

describe('dealPlan', () => {
  test('buildFindHakemDeckOrder puts an Ace first so seat 0 becomes hakem', () => {
    const order = buildFindHakemDeckOrder();
    expect(order[0]).toBe('A_SPADES');
    expect(new Set(order).size).toBe(52);
  });

  test('buildFullHandsDeckOrder round-robin-deals into exactly SCRIPTED_HANDS per seat', () => {
    const order = buildFullHandsDeckOrder(USER_SEAT); // hakemSeat = USER_SEAT = 0
    expect(order).toHaveLength(52);

    // بازسازی دستی همون حلقه‌ی dealFullHands برای تأیید
    const hands = { 0: [], 1: [], 2: [], 3: [] };
    const startSeat = 1; // nextSeat(0)
    for (let i = 0; i < order.length; i += 1) {
      const seat = (startSeat + i) % 4;
      hands[seat].push(order[i]);
    }
    for (let seat = 0; seat < 4; seat += 1) {
      expect(hands[seat]).toEqual(SCRIPTED_HANDS[seat]);
    }
  });

  test('buildTutorialRng end-to-end: real HokmRoundEngine deals exactly SCRIPTED_HANDS', () => {
    const { HokmRoundEngine } = require('../game/hokm/gameEngine');
    const engine = new HokmRoundEngine({ rng: buildTutorialRng(), startSeat: 0 });

    const { hakemSeat } = engine.dealForHakem();
    expect(hakemSeat).toBe(USER_SEAT);

    engine.chooseHokm(USER_SEAT, TUTORIAL_HOKM_SUIT);
    for (let seat = 0; seat < 4; seat += 1) {
      expect(engine.hands[seat].map((c) => c.id)).toEqual(SCRIPTED_HANDS[seat]);
    }
  });
});

// ============================================================================
// TutorialEngine — full scripted playthrough + enforcement
// ============================================================================

describe('TutorialEngine', () => {
  test('constructor deals hands and makes seat 0 hakem automatically', () => {
    const engine = new TutorialEngine();
    expect(engine.roundEngine.hakemSeat).toBe(USER_SEAT);
    expect(engine.stepName).toBe(TUTORIAL_STEPS.HAKEM_INTRO);
    expect(engine.isWaitingForUser()).toBe(true);
  });

  test('acknowledgeIntro moves to CHOOSE_HOKM step', () => {
    const engine = new TutorialEngine();
    const step = engine.acknowledgeIntro();
    expect(step.stepName).toBe(TUTORIAL_STEPS.CHOOSE_HOKM);
    expect(engine.stepName).toBe(TUTORIAL_STEPS.CHOOSE_HOKM);
  });

  test('acknowledgeIntro throws if called twice', () => {
    const engine = new TutorialEngine();
    engine.acknowledgeIntro();
    expect(() => engine.acknowledgeIntro()).toThrow(TutorialActionError);
  });

  test('chooseHokm rejects a suit other than the scripted one', () => {
    const engine = new TutorialEngine();
    engine.acknowledgeIntro();
    expect(() => engine.chooseHokm(USER_SEAT, 'HEARTS')).toThrow(TutorialActionError);
  });

  test('chooseHokm rejects if called before acknowledgeIntro', () => {
    const engine = new TutorialEngine();
    expect(() => engine.chooseHokm(USER_SEAT, TUTORIAL_HOKM_SUIT)).toThrow(TutorialActionError);
  });

  test('chooseHokm with the scripted suit deals the full scripted hands and advances to PLAYING_TRICK', () => {
    const engine = new TutorialEngine();
    engine.acknowledgeIntro();
    engine.chooseHokm(USER_SEAT, TUTORIAL_HOKM_SUIT);

    expect(engine.stepName).toBe(TUTORIAL_STEPS.PLAYING_TRICK);
    expect(engine.roundEngine.phase).toBe(PHASES.PLAYING);
    for (let seat = 0; seat < 4; seat += 1) {
      expect(engine.roundEngine.hands[seat].map((c) => c.id)).toEqual(SCRIPTED_HANDS[seat]);
    }
  });

  test('playCard rejects a card other than the scripted one for this step', () => {
    const engine = new TutorialEngine();
    engine.acknowledgeIntro();
    engine.chooseHokm(USER_SEAT, TUTORIAL_HOKM_SUIT);

    // اولین دست: کاربر باید A_HEARTS بزنه؛ یک کارت دیگه رد بشه
    const wrongCard = engine.roundEngine.hands[USER_SEAT].find((c) => c.id !== 'A_HEARTS');
    expect(() => engine.playCard(USER_SEAT, wrongCard.id)).toThrow(TutorialActionError);
  });

  test('playCard rejects a play from the wrong seat', () => {
    const engine = new TutorialEngine();
    engine.acknowledgeIntro();
    engine.chooseHokm(USER_SEAT, TUTORIAL_HOKM_SUIT);
    expect(() => engine.playCard(1, 'A_HEARTS')).toThrow(TutorialActionError);
  });

  test('playScriptedBotTurnIfAny returns null when it is the user\'s turn', () => {
    const engine = new TutorialEngine();
    engine.acknowledgeIntro();
    engine.chooseHokm(USER_SEAT, TUTORIAL_HOKM_SUIT);
    expect(engine.playScriptedBotTurnIfAny()).toBeNull();
  });

  test('full scripted round can be played end-to-end via playCard (user) + playScriptedBotTurnIfAny (bots)', () => {
    const engine = new TutorialEngine();
    engine.acknowledgeIntro();
    engine.chooseHokm(USER_SEAT, TUTORIAL_HOKM_SUIT);

    let safety = 0;
    while (!engine.finished && safety < 200) {
      safety += 1;
      if (engine.isWaitingForUser()) {
        const trick = TRICK_PLAN[engine.trickIndex];
        const expectedPlay = trick.plays[engine.playIndex];
        engine.playCard(USER_SEAT, expectedPlay.cardId);
      } else {
        const result = engine.playScriptedBotTurnIfAny();
        expect(result).not.toBeNull();
      }
    }

    expect(engine.finished).toBe(true);
    expect(engine.roundEngine.phase).toBe(PHASES.ROUND_OVER);
    expect(engine.roundEngine.roundResult).not.toBeNull();
    expect(engine.roundEngine.roundResult.winningTeam).toBe(0); // تیم کاربر (seat 0 + seat 2)
    expect(engine.roundEngine.scoreState.tricksWon[0]).toBeGreaterThanOrEqual(7);
  });

  test('every trick winner during the full playthrough matches TRICK_PLAN.expectedWinnerSeat', () => {
    const engine = new TutorialEngine();
    engine.acknowledgeIntro();
    engine.chooseHokm(USER_SEAT, TUTORIAL_HOKM_SUIT);

    let safety = 0;
    while (!engine.finished && safety < 200) {
      safety += 1;
      let result;
      if (engine.isWaitingForUser()) {
        const trick = TRICK_PLAN[engine.trickIndex];
        const expectedPlay = trick.plays[engine.playIndex];
        result = engine.playCard(USER_SEAT, expectedPlay.cardId);
      } else {
        result = engine.playScriptedBotTurnIfAny();
      }
      if (result.trickComplete) {
        const completedTrickIndex = engine.trickIndex - 1; // trickIndex قبلاً جلو رفته
        const expectedWinner = TRICK_PLAN[completedTrickIndex].expectedWinnerSeat;
        expect(result.trickJustCompleted.winningSeat).toBe(expectedWinner);
      }
    }
  });

  test('toJSON/fromJSON round-trip preserves full tutorial + underlying round state', () => {
    const engine = new TutorialEngine();
    engine.acknowledgeIntro();
    engine.chooseHokm(USER_SEAT, TUTORIAL_HOKM_SUIT);
    engine.playCard(USER_SEAT, 'A_HEARTS');

    const json = engine.toJSON();
    const restored = TutorialEngine.fromJSON(json);

    expect(restored.stepName).toBe(engine.stepName);
    expect(restored.trickIndex).toBe(engine.trickIndex);
    expect(restored.playIndex).toBe(engine.playIndex);
    expect(restored.roundEngine.phase).toBe(engine.roundEngine.phase);
    expect(restored.roundEngine.turnSeat).toBe(engine.roundEngine.turnSeat);
  });

  test('getPlayerView exposes tutorial step info alongside the normal round view', () => {
    const engine = new TutorialEngine();
    const view = engine.getPlayerView();
    expect(view.tutorial).toBeDefined();
    expect(view.tutorial.stepName).toBe(TUTORIAL_STEPS.HAKEM_INTRO);
    // از دور اول به بعد، حاکم بلافاصله بعد از تعیین‌شدن (dealForHakem) ۵ کارت
    // اولش رو می‌بینه - قبل از این‌که خال حکم رو انتخاب کنه؛ پخش کامل به ۱۳
    // کارت فقط *بعد* از chooseHokm انجام می‌شه.
    expect(view.hands[USER_SEAT]).toHaveLength(5);
  });
});
