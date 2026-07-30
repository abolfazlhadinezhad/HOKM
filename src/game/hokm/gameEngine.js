// موتور اصلی بازی حکم - یک state machine خالص (pure)
// بدون هیچ وابستگی به Redis/DB/Socket - فقط منطق و state درون‌حافظه‌ای
// این کلاس مسئول یک «دور» کامل بازی (۱۳ دست) هست.
//
// فازهای دور:
// HAKEM_SELECTION  -> پخش تکی تا اولین آس، تعیین حاکم
// HOKM_SELECTION   -> پخش ۵ کارت اول (همه می‌بینن)، حاکم با همین ۵ تا خال حکم رو انتخاب می‌کنه
// PLAYING          -> بعد از انتخاب خال، ۸ کارت باقی‌مونده پخش می‌شه؛ بازی دست‌به‌دست تا وقتی یک تیم ۷ دست ببره
// ROUND_OVER       -> دور تموم شده، برنده مشخصه

const { dealToFindHakem, dealInitialFive, dealRemaining } = require('./dealer');
const { selectHokmSuit, HokmSelectionError } = require('./hokmSelection');
const { isValidPlay, determineTrickWinner, InvalidMoveError } = require('./trickRules');
const { createInitialScoreState, recordTrickWin, checkRoundOver } = require('./scoring');
const { nextSeat } = require('./turnOrder');
const { PLAYERS_COUNT, TEAM_OF_SEAT } = require('./constants');

const PHASES = {
  HAKEM_SELECTION: 'HAKEM_SELECTION',
  HOKM_SELECTION: 'HOKM_SELECTION',
  PLAYING: 'PLAYING',
  ROUND_OVER: 'ROUND_OVER',
};

class GameStateError extends Error {
  constructor(message) {
    super(message);
    this.name = 'GameStateError';
  }
}

class HokmRoundEngine {
  /**
   * @param {object} [options]
   * @param {Function} [options.rng] - تابع تصادفی قابل تزریق (برای تست deterministic)
   * @param {number} [options.startSeat] - seat شروع پخش اولیه‌ی تعیین حاکم
   * @param {number} [options.forcedHakemSeat] - اگه ست بشه، حاکم این دور از قبل
   *   مشخصه (طبق قانون «حاکمِ تیم برنده‌ی دور قبل») و dealForHakem به‌جای پخش
   *   تکی/رندوم برای پیدا کردن آس، فقط همین seat رو به‌عنوان حاکم ثبت می‌کنه -
   *   بدون این‌که pull از rng نیازی باشه (برای rng های تست هم پایدار می‌مونه).
   */
  constructor(options = {}) {
    this.rng = options.rng || Math.random;
    this.phase = PHASES.HAKEM_SELECTION;

    this.hakemSeat = null;
    this.hokmSuit = null;
    this.hands = null; // { 0: [...cards], 1: [...], 2: [...], 3: [...] } - بین HOKM_SELECTION (۵ کارت) و PLAYING (۱۳ کارت) اندازه‌ش فرق می‌کنه

    // کارت‌های باقیمونده‌ی همون دسته‌ای که مرحله‌ی ۵کارتیِ اول ازش پخش شده -
    // بین dealForHakem و chooseHokm نگه داشته می‌شه (و باید toJSON/fromJSON بشه)
    // تا مرحله‌ی دوم پخش (۸ کارت باقی) دقیقاً از ادامه‌ی همون شافل باشه، نه یک
    // دک کاملاً جدید - چون در حکم واقعی هر ۱۳ کارت هر نفر از یک شافل واحده.
    this._remainingDeck = null;
    // seat شروع پخش (چرخشی) - هم برای مرحله‌ی ۵کارتی و هم برای ادامه‌ی پخش در
    // chooseHokm لازمه که یکی باشه، وگرنه ترتیب seat به seat به‌هم می‌خوره.
    this._dealStartSeat = null;

    this.currentTrick = []; // آرایه‌ی { seat, card } برای دست جاری
    this.ledSuit = null;
    this.turnSeat = null;

    this.scoreState = createInitialScoreState();
    this.trickHistory = []; // آرشیو دست‌های تمام‌شده برای replay/آمار
    this.roundResult = null;

    this._initialStartSeat = options.startSeat ?? 0;
    this._forcedHakemSeat = options.forcedHakemSeat ?? null;
  }

  // ==========================================================================
  // فاز ۱: تعیین حاکم
  // ==========================================================================

  /**
   * اجرای پخش تکی برای تعیین حاکم، و بلافاصله پخش ۵ کارت اول به هر بازیکن
   * (که همه می‌بینن - نه فقط حاکم؛ نگاه کن به getPlayerView). باید فقط
   * یک‌بار در ابتدای دور صدا زده بشه.
   * اگه forcedHakemSeat ست شده باشه (دورهای بعد از دور اول - طبق قانون
   * «حاکمِ تیم برنده‌ی دور قبل»)، به‌جای پخش/رندوم واقعی برای تعیین حاکم،
   * فقط یک revealSequence خالی برمی‌گردونه؛ اما پخش ۵ کارت اول در این حالت
   * هم دقیقاً مثل بقیه‌ی دورها انجام می‌شه - حاکم در هر دور (نه فقط دور اول)
   * باید با دیدن ۵ کارت اول خودش، خال حکم رو انتخاب کنه.
   * @returns {{ hakemSeat: number, revealSequence: Array }}
   */
  dealForHakem() {
    if (this.phase !== PHASES.HAKEM_SELECTION) {
      throw new GameStateError(`نمی‌شه تو فاز ${this.phase} حاکم رو تعیین کرد`);
    }

    let hakemSeat;
    let revealSequence;

    if (this._forcedHakemSeat !== null) {
      hakemSeat = this._forcedHakemSeat;
      revealSequence = [];
    } else {
      ({ hakemSeat, revealSequence } = dealToFindHakem(this._initialStartSeat, this.rng));
    }

    this.hakemSeat = hakemSeat;

    // پخش ۵ کارت اول - از نفر بعد از حاکم شروع می‌شه (قرارداد رایج، همون
    // seat ای که مرحله‌ی دوم پخش هم باید از ادامه‌ش شروع بشه).
    this._dealStartSeat = nextSeat(this.hakemSeat);
    const { hands, remainingDeck } = dealInitialFive(this._dealStartSeat, this.rng);
    this.hands = hands;
    this._remainingDeck = remainingDeck;

    this.phase = PHASES.HOKM_SELECTION;

    return { hakemSeat, revealSequence };
  }

  // ==========================================================================
  // فاز ۲: انتخاب خال حکم + پخش کامل
  // ==========================================================================

  /**
   * حاکم خال حکم رو انتخاب می‌کنه (بعد از دیدن ۵ کارت اول خودش که در
   * dealForHakem پخش شده). بلافاصله بعدش ۸ کارت باقیمونده (از همون دسته‌ی
   * ۵کارتی، نه یک دک جدید) روی دست هرکس اضافه می‌شه تا به ۱۳ برسه، و بازی
   * وارد فاز PLAYING می‌شه. نفر شروع‌کننده‌ی اولین دست، خود حاکم است.
   *
   * @param {number} seat - seat کسی که داره خال رو انتخاب می‌کنه (باید حاکم باشه)
   * @param {string} suit
   */
  chooseHokm(seat, suit) {
    if (this.phase !== PHASES.HOKM_SELECTION) {
      throw new GameStateError(`نمی‌شه تو فاز ${this.phase} خال حکم رو انتخاب کرد`);
    }
    if (seat !== this.hakemSeat) {
      throw new HokmSelectionError('فقط حاکم می‌تونه خال حکم رو انتخاب کنه');
    }

    this.hokmSuit = selectHokmSuit(suit);

    // تکمیل هر دست از ۵ به ۱۳ کارت - از ادامه‌ی همون دسته‌ی شافل‌شده‌ای که
    // ۵ کارت اول ازش پخش شده بود (dealForHakem)، با همون ترتیب seat به seat.
    const { hands } = dealRemaining(this.hands, this._remainingDeck, this._dealStartSeat);
    this.hands = hands;
    this._remainingDeck = null;

    this.phase = PHASES.PLAYING;
    this.turnSeat = this.hakemSeat; // حاکم اولین دست رو شروع می‌کنه
    this.ledSuit = null;
    this.currentTrick = [];

    return { hokmSuit: this.hokmSuit, hands: this.hands, firstTurnSeat: this.turnSeat };
  }

  // ==========================================================================
  // فاز ۳: بازی دست‌ها (tricks)
  // ==========================================================================

  /**
   * یک بازیکن یک کارت بازی می‌کنه.
   * @param {number} seat
   * @param {object} card - باید دقیقاً همون object/id موجود در دست بازیکن باشه ({ id, rank, suit })
   * @returns {{ trickComplete: boolean, trickWinnerSeat?: number, roundOver?: boolean, winningTeam?: number }}
   */
  playCard(seat, card) {
    if (this.phase !== PHASES.PLAYING) {
      throw new GameStateError(`نمی‌شه تو فاز ${this.phase} کارت بازی کرد`);
    }
    if (seat !== this.turnSeat) {
      throw new InvalidMoveError(`نوبت seat ${seat} نیست - الان نوبت seat ${this.turnSeat}ه`);
    }

    const hand = this.hands[seat];
    const cardInHand = hand.find((c) => c.id === card.id);
    if (!cardInHand) {
      throw new InvalidMoveError('این کارت تو دست بازیکن نیست');
    }

    // اعتبارسنجی قانون فالو کردن خال
    isValidPlay(hand, cardInHand, this.ledSuit);

    // حذف کارت از دست بازیکن
    this.hands[seat] = hand.filter((c) => c.id !== card.id);

    // اگه اولین کارت این دسته، خال شروع‌کننده رو ثبت کن
    if (this.currentTrick.length === 0) {
      this.ledSuit = cardInHand.suit;
    }

    this.currentTrick.push({ seat, card: cardInHand });

    // دست هنوز کامل نشده - نوبت رو به نفر بعدی بده
    if (this.currentTrick.length < PLAYERS_COUNT) {
      this.turnSeat = nextSeat(seat);
      return { trickComplete: false };
    }

    // دست کامل شد - برنده رو مشخص کن
    return this._resolveTrick();
  }

  /**
   * منطق داخلی: وقتی هر ۴ نفر کارت زدن، برنده‌ی دست رو تعیین می‌کنه،
   * امتیاز رو آپدیت می‌کنه، و یا دور بعدی رو شروع می‌کنه یا دور رو تموم می‌کنه.
   * @private
   */
  _resolveTrick() {
    const { winningSeat, winningCard } = determineTrickWinner(this.currentTrick, this.hokmSuit);

    this.trickHistory.push({
      plays: this.currentTrick,
      winningSeat,
      winningCard,
      ledSuit: this.ledSuit,
    });

    this.scoreState = recordTrickWin(this.scoreState, winningSeat);

    const roundStatus = checkRoundOver(this.scoreState);

    // ریست دست جاری برای دست بعدی
    this.currentTrick = [];
    this.ledSuit = null;

    if (roundStatus.isOver) {
      this.phase = PHASES.ROUND_OVER;
      this.turnSeat = null;
      this.roundResult = {
        winningTeam: roundStatus.winningTeam,
        reason: roundStatus.reason,
        tricksWon: this.scoreState.tricksWon,
        hakemSeat: this.hakemSeat,
        hokmSuit: this.hokmSuit,
        // برنده‌ی آخرین دست (تریک) این دور - طبق قانون رایج حکم، حاکم دور بعد
        // همین بازیکنه (نه چرخشی از حاکم قبلی). نگاه کن به matchEngine.startNextRound.
        lastTrickWinnerSeat: winningSeat,
      };

      return {
        trickComplete: true,
        trickWinnerSeat: winningSeat,
        roundOver: true,
        winningTeam: roundStatus.winningTeam,
      };
    }

    // برنده‌ی دست، شروع‌کننده‌ی دست بعدیه
    this.turnSeat = winningSeat;

    return { trickComplete: true, trickWinnerSeat: winningSeat, roundOver: false };
  }

  // ==========================================================================
  // خروجی / snapshot
  // ==========================================================================

  /**
   * snapshot کامل و قابل serialize از state جاری (برای ذخیره در Redis یا ارسال به کلاینت)
   */
  toJSON() {
    return {
      phase: this.phase,
      hakemSeat: this.hakemSeat,
      hokmSuit: this.hokmSuit,
      hands: this.hands,
      // بین HOKM_SELECTION و PLAYING باید persist بشن وگرنه یک request بعدی
      // (مثلاً روی یک process/instance دیگه که room رو از Redis می‌خونه) نمی‌تونه
      // مرحله‌ی دوم پخش (۸ کارت باقی) رو کامل کنه - نگاه کن به chooseHokm.
      _remainingDeck: this._remainingDeck,
      _dealStartSeat: this._dealStartSeat,
      currentTrick: this.currentTrick,
      ledSuit: this.ledSuit,
      turnSeat: this.turnSeat,
      scoreState: this.scoreState,
      trickHistory: this.trickHistory,
      roundResult: this.roundResult,
    };
  }

  /**
   * بازسازی یک instance از یک snapshot ذخیره‌شده (مثلاً از Redis)
   */
  static fromJSON(data, options = {}) {
    const engine = new HokmRoundEngine(options);
    Object.assign(engine, {
      phase: data.phase,
      hakemSeat: data.hakemSeat,
      hokmSuit: data.hokmSuit,
      hands: data.hands,
      // اگه undefined باشه (مثلاً snapshot قدیمی از قبل این تغییر، یا دوری که
      // از fromJSON دوباره ساخته نشده)، null امنه - چون تا وقتی توی
      // HOKM_SELECTION گیر نکرده باشیم اصلاً استفاده نمی‌شه.
      _remainingDeck: data._remainingDeck ?? null,
      _dealStartSeat: data._dealStartSeat ?? null,
      currentTrick: data.currentTrick,
      ledSuit: data.ledSuit,
      turnSeat: data.turnSeat,
      scoreState: data.scoreState,
      trickHistory: data.trickHistory,
      roundResult: data.roundResult,
    });
    return engine;
  }

  /**
   * دید بازیکن از بازی: فقط دست خودش کامل، دست بقیه فقط تعداد کارت (برای جلوگیری از تقلب سمت کلاینت)
   * @param {number} viewerSeat
   */
  getPlayerView(viewerSeat) {
    const handsView = {};
    for (let seat = 0; seat < PLAYERS_COUNT; seat += 1) {
      if (seat === viewerSeat) {
        handsView[seat] = this.hands ? this.hands[seat] : [];
      } else {
        handsView[seat] = this.hands ? { cardCount: this.hands[seat].length } : { cardCount: 0 };
      }
    }

    return {
      phase: this.phase,
      hakemSeat: this.hakemSeat,
      hokmSuit: this.hokmSuit,
      hands: handsView,
      currentTrick: this.currentTrick,
      ledSuit: this.ledSuit,
      turnSeat: this.turnSeat,
      scoreState: this.scoreState,
      roundResult: this.roundResult,
      yourTeam: TEAM_OF_SEAT[viewerSeat],
    };
  }
}

module.exports = {
  HokmRoundEngine,
  PHASES,
  GameStateError,
};