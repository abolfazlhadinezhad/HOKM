// تست‌های unit برای HokmMatchEngine - مدیریت چند دور پشت‌سرهم و شمارش ست‌ها

const { HokmMatchEngine, MATCH_PHASES, SETS_TO_WIN_MATCH, PHASES } = require('../game/hokm');

const deterministicRng = () => {
  let seed = 42;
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

  test('startNextRound deals a fresh hakem-selection starting from the last trick winner of the previous round', () => {
    const engine = new HokmMatchEngine({ rng: deterministicRng() });
    const { hakemSeat: firstHakem } = engine.dealForHakem();
    engine.chooseHokm(firstHakem, 'HEARTS');
    const roundResult = playRoundToCompletion(engine);

    expect(engine.roundEngine.phase).toBe(PHASES.ROUND_OVER);

    // startNextRound خودش dealForHakem رو صدا می‌زنه - دیگه لازم نیست دستی صدا بزنیم
    const { hakemSeat: secondHakem } = engine.startNextRound();

    expect(engine.roundNumber).toBe(2);
    expect(engine.roundEngine.phase).toBe(PHASES.HOKM_SELECTION);
    // پخشِ تعیین حاکم دور جدید از seat برنده‌ی آخرین دستِ دور قبل شروع می‌شه
    // (طبق قانون رایج حکم - نه چرخشی صرف از حاکم قبلی) - ولی حاکم واقعی
    // هرکسی می‌تونه باشه که تو این پخش اولین آس رو بیاره.
    expect(roundResult.trickWinnerSeat).toBeDefined();
    expect(typeof secondHakem).toBe('number');
    expect(secondHakem).toBeGreaterThanOrEqual(0);
    expect(secondHakem).toBeLessThan(4);
  });

  test('cannot start next round before current round is over', () => {
    const engine = new HokmMatchEngine({ rng: deterministicRng() });
    engine.dealForHakem();
    expect(() => engine.startNextRound()).toThrow();
  });

  test('next hakem is on the winning team, even when it differs from the seat after the previous hakem', () => {
    const engine = new HokmMatchEngine({ rng: deterministicRng() });
    const { hakemSeat: firstHakem } = engine.dealForHakem();
    engine.chooseHokm(firstHakem, 'HEARTS');
    const roundResult = playRoundToCompletion(engine);

    const TEAM_OF_SEAT = { 0: 0, 1: 1, 2: 0, 3: 1 };
    const lastTrickWinnerSeat = roundResult.trickWinnerSeat;

    engine.startNextRound();

    // خود پخش (dealForHakem) تصادفیه، ولی seat شروع اون پخش باید حتماً
    // برنده‌ی آخرین دست (تریک) دور قبل باشه - یعنی همیشه روی تیم برنده،
    // نه صرفاً نفر بعد از حاکم قبلی (که می‌تونست تیم بازنده باشه).
    expect(engine.roundEngine._initialStartSeat).toBe(lastTrickWinnerSeat);
    expect(TEAM_OF_SEAT[engine.roundEngine._initialStartSeat]).toBe(roundResult.winningTeam);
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