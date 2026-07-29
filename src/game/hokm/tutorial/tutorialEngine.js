// موتور آموزش داخل‌برنامه‌ای حکم ۴ نفره (فاز ۱۵).
//
// این کلاس یک HokmRoundEngine واقعی رو دور خودش می‌گیره (نه یک کپی/شبیه‌سازی
// جدا) و روی همون کامپوننت‌های واقعی میز بازی اجرا می‌شه - دقیقاً طبق
// project-charter.md (بخش آموزش داخل‌برنامه‌ای): «آموزش هر بازی باید تعاملی
// و با اکشن‌های واقعی همون بازی باشه، نه ویدیویی».
//
// enforcement (قفل‌کردن اکشن‌های غیرمرتبط با مرحله‌ی جاری) اینجا، سمت
// بک‌اند، انجام می‌شه: در هر لحظه فقط دقیقاً همون اکشنی که TRICK_PLAN برای
// مرحله‌ی جاری تعریف کرده قبول می‌شه. هر تلاش دیگه (کارت اشتباه، ترتیب
// اشتباه) با یک خطای مشخص رد می‌شه - این یعنی آموزش «زنده»ست: کاربر واقعاً
// داره با موتور بازی حرف می‌زنه، نه یک overlay ظاهری روی UI.
//
// حریف‌های آموزش («ربات‌های ساکت») هیچ تصمیمی نمی‌گیرن؛ فقط دقیقاً همون
// کارتی که TRICK_PLAN مشخص کرده رو، به‌محض این‌که نوبتشون بشه، می‌زنن -
// همیشه یکسان و قابل‌پیش‌بینی (طبق تصمیم محصول: سناریوی آموزشی هیچ‌وقت
// نباید بین اجراهای مختلف فرق کنه).

const { HokmRoundEngine, PHASES, GameStateError } = require('../gameEngine');
const { TUTORIAL_HOKM_SUIT, USER_SEAT, TRICK_PLAN, STEP_MESSAGES } = require('./script');
const { buildTutorialRng } = require('./dealPlan');

const TUTORIAL_STEPS = {
  HAKEM_INTRO: 'HAKEM_INTRO',
  CHOOSE_HOKM: 'CHOOSE_HOKM',
  PLAYING_TRICK: 'PLAYING_TRICK', // یک مرحله‌ی کلی برای هر دستِ TRICK_PLAN؛ jsIndex واقعی مرحله رو مشخص می‌کنه
  FINISHED: 'FINISHED',
};

class TutorialActionError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'TutorialActionError';
    this.code = code;
  }
}

class TutorialEngine {
  constructor() {
    this.roundEngine = new HokmRoundEngine({ rng: buildTutorialRng(), startSeat: 0 });
    this.trickIndex = 0; // اندیس دستِ جاری در TRICK_PLAN
    this.playIndex = 0; // اندیس بازیِ جاری داخل همون دست (۰ تا ۳)
    this.stepName = TUTORIAL_STEPS.HAKEM_INTRO;
    this.finished = false;

    const { hakemSeat } = this.roundEngine.dealForHakem();
    if (hakemSeat !== USER_SEAT) {
      // نباید هیچ‌وقت پیش بیاد - یعنی طرح آموزش با منطق دیل ناهم‌خوانی داره
      throw new Error(`دیل آموزش انتظار داشت حاکم seat ${USER_SEAT} باشه، ولی شد ${hakemSeat}`);
    }
  }

  /**
   * پیام آموزشیِ مرحله‌ی جاری - چیزی که باید *قبل* از اکشن بعدیِ کاربر نشون داده بشه.
   */
  currentMessage() {
    if (this.finished) return STEP_MESSAGES.FINISHED;
    if (this.stepName === TUTORIAL_STEPS.HAKEM_INTRO) return STEP_MESSAGES.HAKEM_INTRO;
    if (this.stepName === TUTORIAL_STEPS.CHOOSE_HOKM) return STEP_MESSAGES.CHOOSE_HOKM;
    if (this.stepName === TUTORIAL_STEPS.PLAYING_TRICK) {
      const trick = TRICK_PLAN[this.trickIndex];
      return STEP_MESSAGES[trick.teachKey];
    }
    return STEP_MESSAGES.FINISHED;
  }

  /**
   * آیا مرحله‌ی جاری منتظر اکشنِ خودِ کاربره (نه ربات)؟
   */
  isWaitingForUser() {
    if (this.finished) return false;
    if (this.stepName === TUTORIAL_STEPS.HAKEM_INTRO) return true; // فقط دکمه‌ی «مرحله‌ی بعد» - کاربر باید تأییدش کنه
    if (this.stepName === TUTORIAL_STEPS.CHOOSE_HOKM) return true;
    if (this.stepName === TUTORIAL_STEPS.PLAYING_TRICK) {
      const trick = TRICK_PLAN[this.trickIndex];
      const play = trick.plays[this.playIndex];
      return play.seat === USER_SEAT;
    }
    return false;
  }

  /**
   * وقتی کاربر روی «مرحله‌ی بعد» می‌زنه (مثلاً بعد از معرفی حاکم، قبل از
   * انتخاب حکم). این مرحله هیچ اکشن واقعی روی موتور بازی انجام نمی‌ده - فقط
   * راهنمای مرحله رو جلو می‌بره.
   */
  acknowledgeIntro() {
    if (this.stepName !== TUTORIAL_STEPS.HAKEM_INTRO) {
      throw new TutorialActionError('این مرحله الان معرفیِ حاکم نیست', 'WRONG_STEP');
    }
    this.stepName = TUTORIAL_STEPS.CHOOSE_HOKM;
    return this._snapshotStep();
  }

  /**
   * انتخاب خال حکم توسط کاربر. فقط پیک (طبق طرح آموزش) قبول می‌شه.
   */
  chooseHokm(seat, suit) {
    if (this.stepName !== TUTORIAL_STEPS.CHOOSE_HOKM) {
      throw new TutorialActionError('الان مرحله‌ی انتخاب حکم نیست', 'WRONG_STEP');
    }
    if (seat !== USER_SEAT) {
      throw new TutorialActionError('فقط حاکم (تو) می‌تونه تو این مرحله خال حکم رو انتخاب کنه', 'NOT_HAKEM');
    }
    if (suit !== TUTORIAL_HOKM_SUIT) {
      throw new TutorialActionError(`تو این آموزش باید خال ${TUTORIAL_HOKM_SUIT} رو انتخاب کنی`, 'WRONG_SUIT');
    }

    this.roundEngine.chooseHokm(seat, suit);
    this.stepName = TUTORIAL_STEPS.PLAYING_TRICK;
    this.trickIndex = 0;
    this.playIndex = 0;
    return this._snapshotStep();
  }

  /**
   * کاربر یک کارت بازی می‌کنه. فقط دقیقاً همون کارتی که TRICK_PLAN برای این
   * لحظه مشخص کرده قبول می‌شه - نه هر کارت «قانونیِ» دیگه‌ای که طبق قوانین
   * معمول بازی هم مجاز بود. این خودِ enforcement آموزشیه: مسیر همیشه یکسانه.
   */
  playCard(seat, cardId) {
    if (this.finished || this.stepName !== TUTORIAL_STEPS.PLAYING_TRICK) {
      throw new TutorialActionError('الان نوبت بازی‌کردن کارت نیست', 'WRONG_STEP');
    }

    const trick = TRICK_PLAN[this.trickIndex];
    const expectedPlay = trick.plays[this.playIndex];

    if (seat !== expectedPlay.seat) {
      throw new TutorialActionError(`الان نوبت seat ${expectedPlay.seat}ه، نه ${seat}`, 'NOT_YOUR_TURN');
    }
    if (seat !== USER_SEAT) {
      throw new TutorialActionError('این کارت باید خودکار (توسط ربات آموزش) زده بشه', 'NOT_USER_TURN');
    }
    if (cardId !== expectedPlay.cardId) {
      throw new TutorialActionError('تو این مرحله‌ی آموزش، باید همون کارتی که راهنما گفت رو بزنی', 'WRONG_CARD');
    }

    return this._applyExpectedPlay();
  }

  /**
   * وقتی نوبت یکی از ربات‌های ساکته، این تابع اون کارت مشخص‌شده رو خودکار
   * می‌زنه. لایه‌ی بالاتر (socket handler) این رو بعد از هر اکشن کاربر صدا
   * می‌زنه تا نوبت‌های ربات رو یکی‌یکی جلو ببره.
   */
  playScriptedBotTurnIfAny() {
    if (this.finished || this.stepName !== TUTORIAL_STEPS.PLAYING_TRICK) return null;

    const trick = TRICK_PLAN[this.trickIndex];
    const expectedPlay = trick.plays[this.playIndex];
    if (expectedPlay.seat === USER_SEAT) return null; // نوبت کاربره، نه ربات

    return this._applyExpectedPlay();
  }

  /**
   * منطق مشترک زدن کارتِ مورد انتظارِ مرحله‌ی جاری (چه کاربر چه ربات)،
   * جلوبردن playIndex/trickIndex، و برگردوندن یک خلاصه از نتیجه (برای
   * broadcast سمت سوکت).
   */
  _applyExpectedPlay() {
    const trick = TRICK_PLAN[this.trickIndex];
    const expectedPlay = trick.plays[this.playIndex];
    const { seat, cardId } = expectedPlay;

    const hand = this.roundEngine.hands[seat];
    const card = hand.find((c) => c.id === cardId);
    if (!card) {
      // نباید هیچ‌وقت پیش بیاد اگه SCRIPTED_HANDS/TRICK_PLAN با هم سازگار باشن
      throw new Error(`کارت اسکریپت‌شده‌ی ${cardId} تو دست seat ${seat} پیدا نشد`);
    }

    const playResult = this.roundEngine.playCard(seat, card);

    this.playIndex += 1;

    let trickJustCompleted = null;
    if (playResult.trickComplete) {
      trickJustCompleted = {
        winningSeat: playResult.trickWinnerSeat,
        teachKeyOfCompletedTrick: trick.teachKey,
      };
      this.trickIndex += 1;
      this.playIndex = 0;
    }

    if (playResult.roundOver) {
      this.finished = true;
      this.stepName = TUTORIAL_STEPS.FINISHED;
    }

    return {
      seat,
      card,
      trickComplete: Boolean(playResult.trickComplete),
      trickJustCompleted,
      roundOver: Boolean(playResult.roundOver),
      nextMessage: this.currentMessage(),
      isWaitingForUser: this.isWaitingForUser(),
    };
  }

  _snapshotStep() {
    return {
      stepName: this.stepName,
      message: this.currentMessage(),
      isWaitingForUser: this.isWaitingForUser(),
    };
  }

  /**
   * دید کاربر از بازی، شبیه HokmRoundEngine.getPlayerView ولی همیشه از دید
   * USER_SEAT (چون تو آموزش، فقط یک بازیکن واقعی وجود داره) + اطلاعات مرحله‌ی
   * آموزشی روش سوار می‌شه.
   */
  getPlayerView() {
    const baseView = this.roundEngine.getPlayerView(USER_SEAT);
    return {
      ...baseView,
      tutorial: {
        stepName: this.stepName,
        message: this.currentMessage(),
        isWaitingForUser: this.isWaitingForUser(),
        finished: this.finished,
      },
    };
  }

  toJSON() {
    return {
      round: this.roundEngine.toJSON(),
      trickIndex: this.trickIndex,
      playIndex: this.playIndex,
      stepName: this.stepName,
      finished: this.finished,
    };
  }

  static fromJSON(data) {
    const engine = Object.create(TutorialEngine.prototype);
    engine.roundEngine = HokmRoundEngine.fromJSON(data.round);
    engine.trickIndex = data.trickIndex;
    engine.playIndex = data.playIndex;
    engine.stepName = data.stepName;
    engine.finished = data.finished;
    return engine;
  }
}

module.exports = {
  TutorialEngine,
  TutorialActionError,
  TUTORIAL_STEPS,
};
