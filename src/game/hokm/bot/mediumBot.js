// ربات سطح «متوسط» - heuristic وزن‌دار
// در مقایسه با easyBot این سطح:
//  - سعی می‌کنه دست رو با کمترین کارت ممکن ببره (کارت گرون‌قیمتش رو ذخیره می‌کنه)
//  - اگه نمی‌تونه ببره، ارزون‌ترین کارت ممکن رو دور می‌ریزه (discard)
//  - وقتی خودش شروع‌کننده‌ی دسته، از خال‌های بلندش (long suit) شروع می‌کنه
//  - حکم رو فقط وقتی می‌زنه که راه دیگه‌ای برای بردن دست نداره (صرفه‌جویی در حکم)
// هنوز شمارش کامل کارت یا مدل‌سازی دست حریف انجام نمی‌ده - این کار hardBot هست.

const { SUITS, RANK_POWER } = require('../constants');
const {
  getPlayableCards,
  groupBySuit,
  highestCard,
  lowestCard,
  evaluateHypotheticalTrick,
} = require('./handAnalysis');

/**
 * از بین کارت‌های مجاز، اونایی که «برنده» می‌شن (با فرض بازی شدن به‌عنوان آخرین کارت
 * دست جاری) رو پیدا می‌کنه.
 */
function findWinningCards({ playable, currentTrick, seat, hokmSuit }) {
  if (currentTrick.length === 0) {
    // اولین نفر این دسته‌ست - هیچ رقیبی برای مقایسه نیست، پس این مفهوم بی‌معنیه
    return [];
  }

  return playable.filter((card) => {
    const { wins } = evaluateHypotheticalTrick(currentTrick, card, seat, hokmSuit);
    return wins;
  });
}

/**
 * انتخاب کارت برای ربات سطح متوسط.
 *
 * @param {object} params
 * @param {Array<object>} params.hand
 * @param {string|null} params.ledSuit
 * @param {Array<{seat:number, card:object}>} params.currentTrick - کارت‌های بازی‌شده تا الان در این دست
 * @param {string} params.hokmSuit
 * @param {number} params.seat - seat خود ربات
 * @param {Function} [params.rng]
 * @returns {object} کارت انتخاب‌شده
 */
function chooseCard({ hand, ledSuit, currentTrick, hokmSuit, seat, rng = Math.random }) {
  const playable = getPlayableCards(hand, ledSuit);

  if (playable.length === 0) {
    throw new Error('mediumBot: هیچ کارت مجازی برای بازی وجود نداره');
  }
  if (playable.length === 1) {
    return playable[0];
  }

  // -------------------------------------------------------------------------
  // حالت ۱: ربات شروع‌کننده‌ی دسته‌ست (اولین نفر)
  // -------------------------------------------------------------------------
  if (currentTrick.length === 0) {
    return chooseLeadCard({ hand, playable, hokmSuit, rng });
  }

  // -------------------------------------------------------------------------
  // حالت ۲: باید به دنبال (follow) بازی کنه
  // -------------------------------------------------------------------------
  const winningCards = findWinningCards({ playable, currentTrick, seat, hokmSuit });

  if (winningCards.length > 0) {
    // بین کارت‌های برنده، ارزون‌ترین (کمترین قدرت) رو انتخاب کن - کارت گرون رو نگه دار
    return lowestCard(winningCards);
  }

  // نمی‌تونه ببره - ارزون‌ترین کارت ممکن رو دور بریز
  // ترجیحاً کارتی که از خال حکم نیست (مگر مجبور باشه چون از ledSuit نداره و فقط حکم داره)
  const nonTrumpPlayable = playable.filter((c) => c.suit !== hokmSuit);
  if (nonTrumpPlayable.length > 0) {
    return lowestCard(nonTrumpPlayable);
  }
  return lowestCard(playable);
}

/**
 * انتخاب کارت شروع‌کننده‌ی یک دسته (وقتی ربات اولین نفره).
 * استراتژی: از بلندترین خالِ غیرحکمش شروع کن (خالی که بیشترین کارت رو توش داره)،
 * با کارتِ نسبتاً قوی (نه لزوماً بالاترین) تا هم دست رو ببره هم آس‌های بالاتر حریف رو لو نده زیادی.
 */
function chooseLeadCard({ hand, playable, hokmSuit, rng }) {
  const groups = groupBySuit(playable);

  // خال‌های غیرحکم که حداقل یک کارت توشون داریم، مرتب‌شده بر اساس تعداد کارت (نزولی)
  const nonTrumpSuits = SUITS.filter((s) => s !== hokmSuit && groups[s].length > 0).sort(
    (a, b) => groups[b].length - groups[a].length
  );

  if (nonTrumpSuits.length > 0) {
    const longestSuit = nonTrumpSuits[0];
    const cardsInSuit = groups[longestSuit];
    // بالاترین کارت این خال رو بزن اگه واقعاً قویه (Ace/King)، وگرنه یکی متوسط
    const best = highestCard(cardsInSuit);
    if (RANK_POWER[best.rank] >= RANK_POWER['K']) {
      return best;
    }
    // میانه‌ی خال رو انتخاب کن (نه خیلی ضعیف نه خیلی قوی)
    const sorted = cardsInSuit;
    const midIndex = Math.floor(sorted.length / 2);
    return sorted[midIndex];
  }

  // فقط حکم داره - ضعیف‌ترین حکم رو بزن (صرفه‌جویی در حکم‌های قوی)
  return lowestCard(groups[hokmSuit]);
}

/**
 * انتخاب خال حکم برای ربات متوسط: خالی که بیشترین «قدرت ترکیبی» رو داره -
 * ترکیبی از تعداد کارت‌ها و مجموع قدرت رتبه‌هاشون، با وزن بیشتر برای کارت‌های بالا (A,K,Q).
 *
 * @param {object} params
 * @param {Array<object>} params.hand
 * @returns {string}
 */
function chooseHokmSuit({ hand }) {
  const groups = groupBySuit(hand);

  let bestSuit = null;
  let bestScore = -Infinity;

  for (const suit of SUITS) {
    const cards = groups[suit];
    if (cards.length === 0) continue;

    let score = cards.length * 2; // وزن پایه برای هر کارت این خال
    for (const card of cards) {
      // کارت‌های بالا (J تا A) امتیاز اضافه می‌گیرن
      if (RANK_POWER[card.rank] >= RANK_POWER['J']) {
        score += RANK_POWER[card.rank] - RANK_POWER['J'] + 2;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestSuit = suit;
    }
  }

  return bestSuit;
}

module.exports = {
  chooseCard,
  chooseHokmSuit,
  findWinningCards,
  chooseLeadCard,
};
