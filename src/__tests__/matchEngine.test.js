// تست‌های unit برای HokmMatchEngine - مدیریت چند دور پشت‌سرهم و شمارش ست‌ها

const { HokmMatchEngine, MATCH_PHASES, SETS_TO_WIN_MATCH, PHASES } = require('../game/hokm');

const deterministicRng = (initialSeed = 42) => {
  let seed = initialSeed;
  return () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
};

/**
 * یک کمک‌کننده‌ی تست: از فاز PLAYING یک روند بازی معتبر رو تا انتهای دور
 * (ROUND_OVER) بازی می‌کنه. هر نوبت، اولین کارت مجاز (طبق قانون فالو خال) از
 * دست بازیکن نوبت رو انتخاب می‌کنه - قانونی بودن رو رعایت می‌کنه ولی به هیچ
 * استراتژی خاصی پایبند نیست (فقط برای رسوندن بازی به ROUND_OVER در تست).
 */
function playRoundToCompletion(matchEngine) {
  const roundEngine = matchEngine.roundEngine;
  let guard = 0;
  while (roundEngine.phase === PHASES.PLAYING && guard < 60) {
    guard += 1;
    const seat = roundEngine.turnSeat;
    const hand = roundEngine.hands[seat];
    const ledSuit = roundEngine.ledSuit;

    let card = hand[0];
    if (ledSuit) {
      const followable = hand.find((c) => c.suit === ledSuit);
      if (followable) card = followable;
    }

    const result = matchEngine.playCard(seat, card);
    if (result.roundOver) return result;
  }
  throw new Error('playRoundToCompletion: guard exceeded, round never finished');
}

describe('HokmMatchEngine', () => {
  test('starts in IN_PROGRESS match phase with zero sets won', () => {
    const engine = new HokmMatchEngine({ rng: deterministicRng() });
    expect(engine.matchPhase).toBe(MATCH_PHASES.IN_PROGRESS);
    expect(engine.setsWon).toEqual({ 0: 0, 1: 0 });
    expect(engine.roundNumber).toBe(1);
  });

  test('a single finished round increments setsWon for the winning team', () => {
    const engine = new HokmMatchEngine({ rng: deterministicRng() });
    const { hakemSeat } = engine.dealForHakem();
    engine.chooseHokm(hakemSeat, 'SPADES');

    const result = playRoundToCompletion(engine);

    expect(result.roundOver).toBe(true);
    expect(engine.setsWon[result.trickWinnerSeat !== undefined ? result.winningTeam : result.winningTeam]).toBeGreaterThanOrEqual(1);
    const totalSets = engine.setsWon[0] + engine.setsWon[1];
    expect(totalSets).toBe(1);
    expect(engine.matchPhase).toBe(MATCH_PHASES.IN_PROGRESS); // 1 ست کافی نیست برای بردن کل بازی
  });

  test('hakem stays the same when his own team wins the round', () => {
    // rng ثابتی که هم برای پخش/بازی و هم برای انتخاب رندومِ حاکم بعدی استفاده
    // می‌شه - اینجا چون فرض می‌کنیم تیم حاکم می‌بره، این rng اصلاً برای انتخاب
    // حاکم بعد مصرف نمی‌شه (چون آن مسیر رندوم صدا زده نمی‌شه).
    const TEAM_OF_SEAT = { 0: 0, 1: 1, 2: 0, 3: 1 };
    const engine = new HokmMatchEngine({ rng: deterministicRng() });
    const { hakemSeat: firstHakem } = engine.dealForHakem();
    engine.chooseHokm(firstHakem, 'HEARTS');

    // دور رو تا انتها بازی می‌کنیم و فرض می‌کنیم تیم حاکم می‌بره؛ اگه این‌بار
    // تیم حریف برد، دوباره یک بازی جدید با rng دیگه امتحان می‌کنیم تا مورد
    // «تیم حاکم می‌بره» رو واقعاً پوشش بدیم (تست deterministic و پایدار می‌مونه).
    let roundResult;
    let seed = 1;
    let finalEngine = engine;
    let finalFirstHakem = firstHakem;
    while (true) {
      const e = new HokmMatchEngine({ rng: deterministicRng(seed) });
      const { hakemSeat: h } = e.dealForHakem();
      e.chooseHokm(h, 'HEARTS');
      const r = playRoundToCompletion(e);
      if (TEAM_OF_SEAT[h] === r.winningTeam) {
        finalEngine = e;
        finalFirstHakem = h;
        roundResult = r;
        break;
      }
      seed += 1;
      if (seed > 50) throw new Error('نتونستیم موردی پیدا کنیم که تیم حاکم ببره');
    }

    const { hakemSeat: secondHakem } = finalEngine.startNextRound();
    expect(roundResult.winningTeam).toBe(TEAM_OF_SEAT[finalFirstHakem]);
    expect(secondHakem).toBe(finalFirstHakem);
  });

  test('hakem is chosen randomly from the winning team when the opposing team wins', () => {
    const TEAM_OF_SEAT = { 0: 0, 1: 1, 2: 0, 3: 1 };
    let seed = 1;
    let finalEngine;
    let finalFirstHakem;
    let roundResult;
    while (true) {
      const e = new HokmMatchEngine({ rng: deterministicRng(seed) });
      const { hakemSeat: h } = e.dealForHakem();
      e.chooseHokm(h, 'HEARTS');
      const r = playRoundToCompletion(e);
      if (TEAM_OF_SEAT[h] !== r.winningTeam) {
        finalEngine = e;
        finalFirstHakem = h;
        roundResult = r;
        break;
      }
      seed += 1;
      if (seed > 50) throw new Error('نتونستیم موردی پیدا کنیم که تیم حریف ببره');
    }

    const { hakemSeat: secondHakem } = finalEngine.startNextRound();

    // حاکم جدید باید از تیم برنده باشه (نه لزوماً کسی که آخرین دست رو برده)
    expect(TEAM_OF_SEAT[secondHakem]).toBe(roundResult.winningTeam);
    // و مطمئناً نباید همون حاکم قبلی باشه (چون تیمش باخته)
    expect(secondHakem).not.toBe(finalFirstHakem);
  });

  test('cannot start next round before current round is over', () => {
    const engine = new HokmMatchEngine({ rng: deterministicRng() });
    engine.dealForHakem();
    expect(() => engine.startNextRound()).toThrow();
  });

  test('match ends once a team reaches SETS_TO_WIN_MATCH rounds won', () => {
    const engine = new HokmMatchEngine({ rng: deterministicRng() });
    engine.dealForHakem(); // فقط برای دور اول لازمه؛ startNextRound خودش برای بقیه صداش می‌زنه

    let guardRounds = 0;
    while (engine.matchPhase === MATCH_PHASES.IN_PROGRESS && guardRounds < SETS_TO_WIN_MATCH * 2) {
      guardRounds += 1;
      engine.chooseHokm(engine.roundEngine.hakemSeat, 'CLUBS');
      const result = playRoundToCompletion(engine);

      if (result.matchOver) {
        expect(engine.matchPhase).toBe(MATCH_PHASES.MATCH_OVER);
        expect(engine.matchWinningTeam).not.toBeNull();
        expect(engine.setsWon[engine.matchWinningTeam]).toBeGreaterThanOrEqual(SETS_TO_WIN_MATCH);
        return;
      }

      engine.startNextRound(); // این خودش دور بعد رو dealForHakem می‌کنه
    }

    throw new Error('match never finished within guard rounds');
  });

  test('toJSON/fromJSON round-trips match-level state', () => {
    const engine = new HokmMatchEngine({ rng: deterministicRng() });
    const { hakemSeat } = engine.dealForHakem();
    engine.chooseHokm(hakemSeat, 'DIAMONDS');
    playRoundToCompletion(engine);
    engine.startNextRound();

    const json = engine.toJSON();
    const restored = HokmMatchEngine.fromJSON(json);

    expect(restored.setsWon).toEqual(engine.setsWon);
    expect(restored.roundNumber).toBe(engine.roundNumber);
    expect(restored.matchPhase).toBe(engine.matchPhase);
    expect(restored.roundEngine.phase).toBe(engine.roundEngine.phase);
  });

  test('getPlayerView includes match-level fields alongside round view', () => {
    const engine = new HokmMatchEngine({ rng: deterministicRng() });
    const { hakemSeat } = engine.dealForHakem();
    engine.chooseHokm(hakemSeat, 'SPADES');

    const view = engine.getPlayerView(0);
    expect(view).toHaveProperty('setsWon');
    expect(view).toHaveProperty('roundNumber');
    expect(view).toHaveProperty('matchPhase');
    expect(view).toHaveProperty('phase'); // از round view میاد (HAKEM_SELECTION/PLAYING/...)
  });
});