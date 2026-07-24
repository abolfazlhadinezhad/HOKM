// موتور سطح «بازی» (Match) حکم - چند «دور» (round) پشت‌سرهم رو مدیریت می‌کنه
// و ست‌های برده‌شده‌ی هر تیم رو می‌شمره تا وقتی یک تیم به SETS_TO_WIN_MATCH برسه.
//
// یک HokmRoundEngine فقط مسئول یک دوره (۱۳ دست، تا ۷ تریک) هست. این فایل
// دور اون رو wrap می‌کنه: وقتی یک دور با ROUND_OVER تموم می‌شه، ست تیم برنده
// رو یکی زیاد می‌کنه، و اگه بازی هنوز تموم نشده، حاکم دور بعد رو (چرخشی، از
// نفر بعد از حاکم قبلی) تعیین می‌کنه و یک HokmRoundEngine جدید می‌سازه.
//
// فعلاً هر ست برد = ۱ امتیاز (کت/حاکم‌کت بعداً اضافه می‌شه).

const { HokmRoundEngine, PHASES } = require('./gameEngine');

const SETS_TO_WIN_MATCH = 7;

const MATCH_PHASES = {
  IN_PROGRESS: 'IN_PROGRESS',
  MATCH_OVER: 'MATCH_OVER',
};

class HokmMatchEngine {
  /**
   * @param {object} [options]
   * @param {Function} [options.rng]
   * @param {number} [options.startSeat] - seat شروع پخشِ اولین دور بازی
   */
  constructor(options = {}) {
    this.rng = options.rng || Math.random;
    this._initialStartSeat = options.startSeat ?? 0;

    this.setsWon = { 0: 0, 1: 0 }; // تعداد دورهای (ست‌های) برده‌شده به تفکیک تیم
    this.roundNumber = 1;
    this.matchPhase = MATCH_PHASES.IN_PROGRESS;
    this.matchWinningTeam = null;
    this.roundHistory = []; // آرشیو نتیجه‌ی هر دور تمام‌شده (roundResult ها)

    this.roundEngine = new HokmRoundEngine({ rng: this.rng, startSeat: this._initialStartSeat });
  }

  /**
   * اجرای پخش تکی دور جاری برای تعیین حاکم. باید دقیقاً معادل
   * roundEngine.dealForHakem() باشه - این فقط یک proxy برای دور فعلیه.
   */
  dealForHakem() {
    return this.roundEngine.dealForHakem();
  }

  chooseHokm(seat, suit) {
    return this.roundEngine.chooseHokm(seat, suit);
  }

  /**
   * یک بازیکن یک کارت بازی می‌کنه. اگه با این کارت دور تموم بشه، خودکار
   * ست تیم برنده رو ثبت می‌کنه و - اگه بازی هنوز تموم نشده - دور بعدی رو
   * می‌سازه (بدون پخش خودکار؛ dealForHakem دور جدید باید جداگانه صدا زده بشه
   * تا لایه‌ی سوکت بتونه بین دو دور یک مکث/انیمیشن نمایش بده).
   *
   * @returns همون خروجی roundEngine.playCard به‌اضافه‌ی اطلاعات matchOver/setsWon
   */
  playCard(seat, card) {
    const result = this.roundEngine.playCard(seat, card);

    if (result.roundOver) {
      this._onRoundOver();
    }

    return {
      ...result,
      matchOver: this.matchPhase === MATCH_PHASES.MATCH_OVER,
      matchWinningTeam: this.matchWinningTeam,
      setsWon: { ...this.setsWon },
    };
  }

  /**
   * @private
   * بعد از پایان یک دور صدا زده می‌شه: ست تیم برنده رو زیاد می‌کنه و چک
   * می‌کنه آیا کل بازی (match) هم تموم شده.
   */
  _onRoundOver() {
    const roundResult = this.roundEngine.roundResult;
    const winningTeam = roundResult.winningTeam;

    this.setsWon = {
      ...this.setsWon,
      [winningTeam]: this.setsWon[winningTeam] + 1,
    };

    this.roundHistory.push({
      roundNumber: this.roundNumber,
      ...roundResult,
    });

    if (this.setsWon[winningTeam] >= SETS_TO_WIN_MATCH) {
      this.matchPhase = MATCH_PHASES.MATCH_OVER;
      this.matchWinningTeam = winningTeam;
    }
  }

  /**
   * دور بعدی رو شروع می‌کنه (پخش تکی برای تعیین حاکم جدید). فقط وقتی
   * matchPhase هنوز IN_PROGRESS باشه و دور قبلی ROUND_OVER باشه مجازه.
   *
   * طبق قانون رایج حکم، حاکمِ دور جدید عضوی از تیمیه که دور قبل رو برده -
   * نه چرخشی از حاکم قبلی (که می‌تونست یعنی تیم بازنده دوباره حاکم بشه).
   * دقیق‌ترین و رایج‌ترین قرارداد: کسی که آخرین دست (تریک) اون دور رو برده
   * حاکم بعدیه؛ قبلاً اینجا اشتباهاً از nextSeat(previousHakem) استفاده
   * می‌شد که کاملاً مستقل از این‌که کدوم تیم برده بود عمل می‌کرد.
   *
   * @returns {{ hakemSeat: number, revealSequence: Array }}
   */
  startNextRound() {
    if (this.matchPhase !== MATCH_PHASES.IN_PROGRESS) {
      throw new Error('نمی‌شه بعد از تموم شدن بازی دور جدید شروع کرد');
    }
    if (this.roundEngine.phase !== PHASES.ROUND_OVER) {
      throw new Error('دور جاری هنوز تموم نشده');
    }

    const nextHakemSeat = this.roundEngine.roundResult.lastTrickWinnerSeat;
    this.roundNumber += 1;
    this.roundEngine = new HokmRoundEngine({
      rng: this.rng,
      startSeat: nextHakemSeat,
    });

    return this.roundEngine.dealForHakem();
  }

  // ==========================================================================
  // خروجی / snapshot
  // ==========================================================================

  toJSON() {
    return {
      setsWon: this.setsWon,
      roundNumber: this.roundNumber,
      matchPhase: this.matchPhase,
      matchWinningTeam: this.matchWinningTeam,
      roundHistory: this.roundHistory,
      round: this.roundEngine.toJSON(),
    };
  }

  static fromJSON(data, options = {}) {
    const engine = new HokmMatchEngine(options);
    engine.setsWon = data.setsWon;
    engine.roundNumber = data.roundNumber;
    engine.matchPhase = data.matchPhase;
    engine.matchWinningTeam = data.matchWinningTeam;
    engine.roundHistory = data.roundHistory || [];
    engine.roundEngine = HokmRoundEngine.fromJSON(data.round, options);
    return engine;
  }

  /**
   * دید بازیکن از کل بازی: دید دور جاری + اطلاعات سطح match (ست‌ها، شماره‌ی دور).
   */
  getPlayerView(viewerSeat) {
    const roundView = this.roundEngine.getPlayerView(viewerSeat);
    return {
      ...roundView,
      setsWon: this.setsWon,
      roundNumber: this.roundNumber,
      matchPhase: this.matchPhase,
      matchWinningTeam: this.matchWinningTeam,
    };
  }
}

module.exports = {
  HokmMatchEngine,
  MATCH_PHASES,
  SETS_TO_WIN_MATCH,
};