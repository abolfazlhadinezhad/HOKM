// منطق پخش کارت:
// ۱) پخش تکی برای پیدا کردن حاکم (اولین کسی که آس بیاره)
// ۲) پخش ۵ کارت اول به هر بازیکن - همه می‌بینن، حاکم با همین ۵ تا خال حکم رو انتخاب می‌کنه
// ۳) بعد از انتخاب خال، ۸ کارت باقیمونده (از همون دسته‌ی شافل‌شده‌ی مرحله‌ی ۲) پخش می‌شه تا هرکس ۱۳ کارت داشته باشه

const { createShuffledDeck } = require('./deck');
const { PLAYERS_COUNT, CARDS_PER_PLAYER } = require('./constants');

const INITIAL_HAND_SIZE = 5;

/**
 * پخش تکی کارت‌ها به ترتیب چرخشی بین ۴ بازیکن تا وقتی یکی «آس» بیاره.
 * همون بازیکن حاکم دور می‌شه.
 *
 * @param {number} startSeat - از کدوم seat پخش شروع بشه (چرخشی)
 * @param {Function} [rng]
 * @returns {{ hakemSeat: number, revealSequence: Array<{seat: number, card: object}> }}
 */
function dealToFindHakem(startSeat = 0, rng = Math.random) {
  const deck = createShuffledDeck(rng);
  const revealSequence = [];
  let hakemSeat = null;

  for (let i = 0; i < deck.length; i += 1) {
    const seat = (startSeat + i) % PLAYERS_COUNT;
    const card = deck[i];
    revealSequence.push({ seat, card });

    if (card.rank === 'A') {
      hakemSeat = seat;
      break;
    }
  }

  // در تئوری همیشه قبل از تموم شدن دسته یه آس میاد (۴ آس تو ۵۲ کارت هست)
  if (hakemSeat === null) {
    throw new Error('پخش کارت برای تعیین حاکم ناموفق بود - هیچ آسی پیدا نشد');
  }

  return { hakemSeat, revealSequence };
}

/**
 * مرحله‌ی اول پخشِ یک دور: یک دسته‌ی کامل ۵۲تایی شافل می‌شه و فقط ۵ کارت اول
 * (۲۰ کارت) به هر بازیکن (۵ تا هرکس) داده می‌شه - این همون ۵ کارتیه که همه‌ی
 * بازیکن‌ها (نه فقط حاکم) می‌بینن، و حاکم با دیدنشون خال حکم رو انتخاب می‌کنه.
 * ۳۲ کارت باقیمونده‌ی همین دسته هم برگردونده می‌شه تا مرحله‌ی دوم (dealRemaining)
 * دقیقاً از ادامه‌ی همین شافل - نه یک دک کاملاً جدید - کارت بده؛ وگرنه کل ۱۳
 * کارت هر نفر از یک شافل واحد نبود که با قانون واقعی حکم مغایر بود.
 *
 * @param {number} startSeat
 * @param {Function} [rng]
 * @returns {{ hands: Record<number, Array<object>>, remainingDeck: Array<object> }}
 */
function dealInitialFive(startSeat = 0, rng = Math.random) {
  const deck = createShuffledDeck(rng);
  const hands = { 0: [], 1: [], 2: [], 3: [] };

  const initialCount = INITIAL_HAND_SIZE * PLAYERS_COUNT;
  for (let i = 0; i < initialCount; i += 1) {
    const seat = (startSeat + i) % PLAYERS_COUNT;
    hands[seat].push(deck[i]);
  }

  const remainingDeck = deck.slice(initialCount);

  return { hands, remainingDeck };
}

/**
 * مرحله‌ی دوم پخش: بعد از انتخاب خال حکم، ۸ کارت باقیمونده رو از همون
 * remainingDeck (خروجی dealInitialFive) روی دست‌های فعلی (که هرکدوم ۵ کارت
 * دارن) اضافه می‌کنه تا هرکس دقیقاً ۱۳ کارت داشته باشه. پخش دوباره از همون
 * ترتیب چرخشی seat به seat ادامه پیدا می‌کنه (نه از صفر).
 *
 * @param {Record<number, Array<object>>} existingHands - دست‌های ۵تاییِ فعلی (تغییر داده نمی‌شن، یک کپی جدید برگردونده می‌شه)
 * @param {Array<object>} remainingDeck - خروجی dealInitialFive
 * @param {number} startSeat - باید همون startSeat ای باشه که به dealInitialFive داده شده
 * @returns {{ hands: Record<number, Array<object>> }}
 */
function dealRemaining(existingHands, remainingDeck, startSeat = 0) {
  const hands = {
    0: [...(existingHands[0] || [])],
    1: [...(existingHands[1] || [])],
    2: [...(existingHands[2] || [])],
    3: [...(existingHands[3] || [])],
  };

  const initialCount = INITIAL_HAND_SIZE * PLAYERS_COUNT;
  for (let i = 0; i < remainingDeck.length; i += 1) {
    const seat = (startSeat + initialCount + i) % PLAYERS_COUNT;
    hands[seat].push(remainingDeck[i]);
  }

  for (let seat = 0; seat < PLAYERS_COUNT; seat += 1) {
    if (hands[seat].length !== CARDS_PER_PLAYER) {
      throw new Error(`تعداد کارت‌های seat ${seat} برابر ${CARDS_PER_PLAYER} نیست`);
    }
  }

  return { hands };
}

/**
 * پخش کامل ۱۳ کارت به هر یک از ۴ بازیکن (به‌صورت دور-به-دور، مثل پخش واقعی)
 * ترتیب پخش از seat شروع‌کننده (معمولاً بازیکن سمت چپ حاکم) شروع می‌شه.
 *
 * توجه: این تابع دیگه در جریان اصلی بازی استفاده نمی‌شه (جایگزینش شده با
 * dealInitialFive + dealRemaining دوتکه‌ای)، ولی برای سازگاری با کدهای دیگه
 * (و تست‌های موجود) نگه داشته شده.
 *
 * @param {number} startSeat
 * @param {Function} [rng]
 * @returns {{ hands: Record<number, Array<object>> }}
 */
function dealFullHands(startSeat = 0, rng = Math.random) {
  const deck = createShuffledDeck(rng);
  const hands = { 0: [], 1: [], 2: [], 3: [] };

  for (let i = 0; i < deck.length; i += 1) {
    const seat = (startSeat + i) % PLAYERS_COUNT;
    hands[seat].push(deck[i]);
  }

  // اطمینان از این‌که هرکس دقیقاً ۱۳ کارت داره
  for (let seat = 0; seat < PLAYERS_COUNT; seat += 1) {
    if (hands[seat].length !== CARDS_PER_PLAYER) {
      throw new Error(`تعداد کارت‌های seat ${seat} برابر ${CARDS_PER_PLAYER} نیست`);
    }
  }

  return { hands };
}

module.exports = {
  dealToFindHakem,
  dealInitialFive,
  dealRemaining,
  dealFullHands,
  INITIAL_HAND_SIZE,
};