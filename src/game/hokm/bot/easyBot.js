// ربات سطح «ساده» - heuristic پایه
// استراتژی: کارت‌های مجاز رو در نظر می‌گیره و یکی رو تصادفی (با کمی سوگیری ساده) انتخاب می‌کنه.
// هیچ محاسبه‌ی پیچیده‌ای (شمارش کارت، پیش‌بینی حریف) انجام نمی‌ده - این عمداً «ضعیف» طراحی شده.

const { getPlayableCards, lowestCard } = require('./handAnalysis');

/**
 * انتخاب کارت برای ربات سطح ساده.
 * قانون: از بین کارت‌های مجاز، ۷۰٪ مواقع کمترین کارت رو می‌زنه (محافظه‌کارانه)
 * و ۳۰٪ مواقع کاملاً تصادفی انتخاب می‌کنه - تا رفتارش قابل‌پیش‌بینی و شکست‌پذیر بمونه.
 *
 * @param {object} params
 * @param {Array<object>} params.hand - دست کامل ربات
 * @param {string|null} params.ledSuit - خال شروع‌کننده‌ی دست جاری
 * @param {Function} [params.rng] - تابع تصادفی قابل‌تزریق برای تست
 * @returns {object} کارت انتخاب‌شده
 */
function chooseCard({ hand, ledSuit, rng = Math.random }) {
  const playable = getPlayableCards(hand, ledSuit);

  if (playable.length === 0) {
    throw new Error('easyBot: هیچ کارت مجازی برای بازی وجود نداره');
  }

  if (playable.length === 1) {
    return playable[0];
  }

  if (rng() < 0.7) {
    return lowestCard(playable);
  }

  const randomIndex = Math.floor(rng() * playable.length);
  return playable[randomIndex];
}

/**
 * انتخاب خال حکم برای ربات سطح ساده: ساده‌ترین معیار ممکن -
 * خالی که ربات از اون بیشترین تعداد کارت رو داره (بدون توجه به قدرت کارت‌ها).
 * در صورت تساوی، اولین خال با بیشترین تعداد رو انتخاب می‌کنه.
 *
 * @param {object} params
 * @param {Array<object>} params.hand - دست کامل حاکم (۱۳ کارت، قبل از پخش کامل معمولاً فقط
 *   کارت‌های آشکارشده در دسترسه، ولی این تابع هر آرایه‌ای از کارت که بدیم رو می‌پذیره)
 * @returns {string} یکی از SUITS
 */
function chooseHokmSuit({ hand }) {
  const counts = {};
  for (const card of hand) {
    counts[card.suit] = (counts[card.suit] || 0) + 1;
  }

  let bestSuit = null;
  let bestCount = -1;
  for (const [suit, count] of Object.entries(counts)) {
    if (count > bestCount) {
      bestCount = count;
      bestSuit = suit;
    }
  }

  return bestSuit;
}

module.exports = {
  chooseCard,
  chooseHokmSuit,
};
