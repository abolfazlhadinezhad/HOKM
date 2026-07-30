// رابط یکپارچه‌ی ربات - نقطه‌ی اتصال بین موتور بازی (HokmRoundEngine) و منطق تصمیم‌گیری
// سه سطح (easy/medium/hard). این ماژول از HokmRoundEngine مستقیماً import نمی‌کنه تا
// وابستگی چرخشی (circular dependency) پیش نیاد؛ به‌جاش یک instance از engine بهش پاس داده می‌شه.

const easyBot = require('./easyBot');
const mediumBot = require('./mediumBot');
const hardBot = require('./hardBot');

const DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'];

const STRATEGIES = {
  EASY: easyBot,
  MEDIUM: mediumBot,
  HARD: hardBot,
};

class BotError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BotError';
  }
}

function requireStrategy(difficulty) {
  const strategy = STRATEGIES[difficulty];
  if (!strategy) {
    throw new BotError(`سطح ربات نامعتبر: ${difficulty}. باید یکی از ${DIFFICULTIES.join(', ')} باشه`);
  }
  return strategy;
}

/**
 * تصمیم‌گیری برای انتخاب خال حکم توسط ربات (وقتی ربات، حاکم دور باشه).
 *
 * از دور اول به بعد، حاکم (چه انسان چه ربات) قبل از انتخاب خال، ۵ کارت اول
 * واقعی خودش رو می‌بینه (نگاه کن به gameEngine.js::dealForHakem/dealInitialFive)
 * - این ۵ کارت در engine.hands[seat] موجوده. این تابع دقیقاً از همین دستِ
 * واقعی استفاده می‌کنه، نه revealSequence (که کارت‌های آشکارشده در پخشِ *تعیین
 * حاکم* هستن - از یک دسته‌ی کاملاً مجزا و بی‌ربط به دست واقعی بازیکن‌ها؛
 * پارامتر revealSequence فقط برای سازگاری عقب‌رو نگه داشته شده و در حالت
 * عادی دیگه استفاده نمی‌شه).
 *
 * @param {object} engine - نمونه‌ی HokmRoundEngine (باید در فاز HOKM_SELECTION باشه)
 * @param {number} seat - seat ربات (باید برابر engine.hakemSeat باشه)
 * @param {'EASY'|'MEDIUM'|'HARD'} difficulty
 * @param {Array<{seat:number, card:object}>} [revealSequence] - فقط fallback؛ در حالت عادی استفاده نمی‌شه
 * @returns {string} خال انتخاب‌شده
 */
function decideHokmSuit(engine, seat, difficulty, revealSequence = []) {
  const strategy = requireStrategy(difficulty);

  if (seat !== engine.hakemSeat) {
    throw new BotError(`seat ${seat} حاکم نیست - نمی‌تونه خال حکم رو انتخاب کنه`);
  }

  const ownHand = engine.hands ? engine.hands[seat] : null;
  if (ownHand && ownHand.length > 0) {
    return strategy.chooseHokmSuit({ hand: ownHand });
  }

  // fallback برای سازگاری عقب‌رو (مثلاً snapshot قدیمی که هنوز hands رو در
  // این فاز نداره) - از کارت‌های آشکارشده در پخش تعیین حاکم استفاده می‌کنه.
  const ownRevealedCards = revealSequence.filter((r) => r.seat === seat).map((r) => r.card);
  if (ownRevealedCards.length > 0) {
    return strategy.chooseHokmSuit({ hand: ownRevealedCards });
  }

  // اگه هیچ کدوم در دسترس نبود (حالت نظری نادر)، بازم باید یک خال معتبر
  // برگردونه؛ یک انتخاب یکنواخت معقول بین خال‌ها.
  return SUITS_FALLBACK[Math.floor(Math.random() * SUITS_FALLBACK.length)];
}

const SUITS_FALLBACK = ['SPADES', 'HEARTS', 'DIAMONDS', 'CLUBS'];

/**
 * تصمیم‌گیری برای انتخاب خال حکم بر اساس یک دست کامل مشخص (برای تست یا سناریوهایی
 * که دست از قبل در دسترسه - مثلاً بازآرایی آینده‌ی قوانین بازی).
 *
 * @param {Array<object>} hand
 * @param {'EASY'|'MEDIUM'|'HARD'} difficulty
 * @returns {string}
 */
function decideHokmSuitFromHand(hand, difficulty) {
  const strategy = requireStrategy(difficulty);
  if (!hand || hand.length === 0) {
    throw new BotError('decideHokmSuitFromHand: دست خالیه یا نامعتبره');
  }
  return strategy.chooseHokmSuit({ hand });
}

/**
 * تصمیم‌گیری برای انتخاب کارت بازی توسط ربات.
 *
 * @param {object} engine - نمونه‌ی HokmRoundEngine (باید در فاز PLAYING باشه)
 * @param {number} seat - seat ربات (باید برابر engine.turnSeat باشه)
 * @param {'EASY'|'MEDIUM'|'HARD'} difficulty
 * @returns {object} کارت انتخاب‌شده (object کامل { id, rank, suit })
 */
function decideCardPlay(engine, seat, difficulty) {
  const strategy = requireStrategy(difficulty);

  if (seat !== engine.turnSeat) {
    throw new BotError(`نوبت seat ${seat} نیست - الان نوبت seat ${engine.turnSeat}ه`);
  }

  const hand = engine.hands[seat];
  if (!hand) {
    throw new BotError(`دستی برای seat ${seat} پیدا نشد`);
  }

  const card = strategy.chooseCard({
    hand,
    ledSuit: engine.ledSuit,
    currentTrick: engine.currentTrick,
    hokmSuit: engine.hokmSuit,
    seat,
    trickHistory: engine.trickHistory,
  });

  if (!card) {
    throw new BotError(`ربات (سطح ${difficulty}) نتونست کارتی برای seat ${seat} انتخاب کنه`);
  }

  return card;
}

module.exports = {
  DIFFICULTIES,
  BotError,
  decideHokmSuit,
  decideHokmSuitFromHand,
  decideCardPlay,
};
