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
 * توجه مهم درباره‌ی قانون این پروژه: طبق پیاده‌سازی فعلی gameEngine.js (و کلاینت
 * اندروید/تست‌های موجود)، حاکم خال حکم رو *قبل* از دیدن دست کامل ۱۳ کارتی‌اش انتخاب
 * می‌کنه - پخش کامل فقط *بعد* از chooseHokm انجام می‌شه (dealFullHands داخل chooseHokm
 * صدا زده می‌شه). این یعنی هیچ بازیکنی (انسان یا ربات) در لحظه‌ی انتخاب خال، اطلاعاتی
 * از دستش نداره؛ تنها اطلاعات موجود، خودِ revealSequence (کارت‌های آشکارشده در پخش
 * تعیین حاکم) است. پس این تابع عمداً کاری با «بهترین خال بر اساس دست» نداره -
 * چون اون دست هنوز وجود نداره - و به‌جاش یک انتخاب معقول بر اساس revealSequence
 * (کارت‌های خودِ ربات که در پخش تعیین حاکم آشکار شدن) انجام می‌ده.
 *
 * @param {object} engine - نمونه‌ی HokmRoundEngine (باید در فاز HOKM_SELECTION باشه)
 * @param {number} seat - seat ربات (باید برابر engine.hakemSeat باشه)
 * @param {'EASY'|'MEDIUM'|'HARD'} difficulty
 * @param {Array<{seat:number, card:object}>} [revealSequence] - خروجی dealForHakem
 * @returns {string} خال انتخاب‌شده
 */
function decideHokmSuit(engine, seat, difficulty, revealSequence = []) {
  const strategy = requireStrategy(difficulty);

  if (seat !== engine.hakemSeat) {
    throw new BotError(`seat ${seat} حاکم نیست - نمی‌تونه خال حکم رو انتخاب کنه`);
  }

  const ownRevealedCards = revealSequence.filter((r) => r.seat === seat).map((r) => r.card);

  if (ownRevealedCards.length > 0) {
    return strategy.chooseHokmSuit({ hand: ownRevealedCards });
  }

  // اگه هیچ کارت آشکارشده‌ای در دسترس نبود (حالت نظری نادر)، بازم باید یک خال معتبر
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
