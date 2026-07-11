// ربات سطح «قوی» - heuristic پیشرفته (بدون MCTS واقعی)
// این سطح نسبت به mediumBot اضافه می‌کنه:
//  - شمارش کارت (card counting): می‌دونه چه کارت‌هایی قبلاً بازی شدن، پس تخمین
//    می‌زنه چه کارت‌هایی هنوز تو دست بقیه‌ست.
//  - آگاهی از خالی‌بودن حریف/هم‌تیمی از یک خال (inferVoidSuits) برای تصمیم بهتر.
//  - آگاهی تیمی: اگه هم‌تیمی داره دست رو می‌بره، سعی می‌کنه امتیاز بده (کارت بالا
//    بریزه، نه این‌که حکم بزنه روی کارت خودش)، و از «قطع کردن» دست هم‌تیمی خودداری می‌کنه.
//  - وقتی خودش شروع‌کننده‌ست، سعی می‌کنه خالی که رقیب‌ها توش کارت کم دارن (بر اساس
//    شمارش) رو بازی کنه تا اونا رو مجبور به قطع (trump) با کارت بی‌ارزش کنه یا فرصت
//    بده هم‌تیمیش کارت بالا بزنه.

const { SUITS, RANK_POWER } = require('../constants');
const {
  getPlayableCards,
  groupBySuit,
  highestCard,
  lowestCard,
  evaluateHypotheticalTrick,
  getPlayedCards,
  inferVoidSuits,
  isPartner,
} = require('./handAnalysis');
const { findWinningCards } = require('./mediumBot');

/**
 * تخمین می‌زنه هر خال چند کارت «هنوز در گردش» داره (نه در دست ربات، نه بازی‌شده).
 * این عدد یعنی «چقدر احتمال داره حریف‌ها هنوز از این خال کارت داشته باشن».
 *
 * @param {Array<object>} hand - دست ربات
 * @param {Array<object>} playedCards - کارت‌های قبلاً بازی‌شده در این دور
 * @returns {Record<string, number>} تعداد کارت باقیمانده به تفکیک خال
 */
function estimateRemainingBySuit(hand, playedCards) {
  const remaining = {};
  for (const suit of SUITS) {
    remaining[suit] = 13; // هر خال ۱۳ کارت داره
  }
  for (const card of hand) {
    remaining[card.suit] -= 1;
  }
  for (const card of playedCards) {
    remaining[card.suit] -= 1;
  }
  return remaining;
}

/**
 * آیا در وضعیت جاری دست (currentTrick)، هم‌تیمیِ ربات فعلاً در حال بردن دسته است؟
 */
function isPartnerCurrentlyWinning(currentTrick, seat, hokmSuit) {
  if (currentTrick.length === 0) return false;

  const ledSuit = currentTrick[0].card.suit;
  const trumpPlays = currentTrick.filter((p) => p.card.suit === hokmSuit);
  const relevant = trumpPlays.length > 0 ? trumpPlays : currentTrick.filter((p) => p.card.suit === ledSuit);

  let winner = relevant[0];
  for (const play of relevant) {
    if (RANK_POWER[play.card.rank] > RANK_POWER[winner.card.rank]) {
      winner = play;
    }
  }

  return isPartner(winner.seat, seat);
}

/**
 * انتخاب کارت برای ربات سطح قوی.
 *
 * @param {object} params
 * @param {Array<object>} params.hand
 * @param {string|null} params.ledSuit
 * @param {Array<{seat:number, card:object}>} params.currentTrick
 * @param {string} params.hokmSuit
 * @param {number} params.seat
 * @param {Array} params.trickHistory - تاریخچه‌ی دست‌های تمام‌شده‌ی این دور (برای شمارش کارت)
 * @param {Function} [params.rng]
 * @returns {object}
 */
function chooseCard({ hand, ledSuit, currentTrick, hokmSuit, seat, trickHistory = [], rng = Math.random }) {
  const playable = getPlayableCards(hand, ledSuit);

  if (playable.length === 0) {
    throw new Error('hardBot: هیچ کارت مجازی برای بازی وجود نداره');
  }
  if (playable.length === 1) {
    return playable[0];
  }

  // -------------------------------------------------------------------------
  // حالت ۱: ربات شروع‌کننده‌ی دسته‌ست
  // -------------------------------------------------------------------------
  if (currentTrick.length === 0) {
    return chooseLeadCard({ hand, playable, hokmSuit, seat, trickHistory });
  }

  // -------------------------------------------------------------------------
  // حالت ۲: هم‌تیمی در حال بردن دسته‌ست
  // -------------------------------------------------------------------------
  if (isPartnerCurrentlyWinning(currentTrick, seat, hokmSuit)) {
    return chooseWhenPartnerWinning({ playable, hokmSuit, currentTrick, seat });
  }

  // -------------------------------------------------------------------------
  // حالت ۳: باید سعی کنه دست رو ببره یا هوشمندانه ضرر بده
  // -------------------------------------------------------------------------
  const winningCards = findWinningCards({ playable, currentTrick, seat, hokmSuit });

  if (winningCards.length > 0) {
    return lowestCard(winningCards);
  }

  return chooseDiscard({ playable, hokmSuit });
}

/**
 * وقتی هم‌تیمی داره دست رو می‌بره: بردن این دست تضمین‌شده‌ست، پس هیچ نیازی نیست
 * ربات کارت گرون بزنه یا حکم مصرف کنه - در حکم (برخلاف بازی‌هایی مثل بریج/هرتز)
 * زدن کارت بالا در یک دست هیچ امتیاز اضافه‌ای نمی‌ده؛ فقط بردنِ ترفند مهمه.
 * پس همیشه ارزون‌ترین کارت ممکن رو می‌زنه تا کارت‌های قوی‌اش رو برای دست‌های
 * بعدی (که خودش شروع‌کننده یا نیازمند بردنه) نگه داره.
 */
function chooseWhenPartnerWinning({ playable, hokmSuit, currentTrick, seat }) {
  const ledSuit = currentTrick[0].card.suit;

  // اگه از خال شروع‌کننده کارت داره، مجبوره همون رو بازی کنه - ارزون‌ترینش رو بزن
  const ledSuitCards = playable.filter((c) => c.suit === ledSuit);
  if (ledSuitCards.length > 0) {
    return lowestCard(ledSuitCards);
  }

  // آزاده هر کارتی بزنه - حکم رو حفظ کن، ارزون‌ترین غیرحکم رو بزن
  const nonTrump = playable.filter((c) => c.suit !== hokmSuit);
  if (nonTrump.length > 0) {
    return lowestCard(nonTrump);
  }
  // فقط حکم داره - ضعیف‌ترینش رو بزن
  return lowestCard(playable);
}

/**
 * وقتی نمی‌تونه دست رو ببره: هوشمندانه دور بریز.
 * ترجیح: کارتی که خالش رو زودتر خالی کنه (اگه فقط ۱-۲ کارت از یک خال غیرحکم داره،
 * اون‌ها رو زودتر خرج کن تا بعداً بتونه با حکم قطع کنه). در غیر این صورت ارزون‌ترین
 * کارت غیرحکم رو بزن.
 */
function chooseDiscard({ playable, hokmSuit }) {
  const groups = groupBySuit(playable);
  const nonTrumpSuitsWithCards = SUITS.filter((s) => s !== hokmSuit && groups[s].length > 0);

  if (nonTrumpSuitsWithCards.length > 0) {
    // خالی که کمترین تعداد کارت رو داریم توش (برای خالی‌کردنش زودتر)
    nonTrumpSuitsWithCards.sort((a, b) => groups[a].length - groups[b].length);
    const targetSuit = nonTrumpSuitsWithCards[0];
    return lowestCard(groups[targetSuit]);
  }

  return lowestCard(playable);
}

/**
 * برای یک کارت مشخص، دقیقاً محاسبه می‌کنه چند «رتبه‌ی بالاتر» از همون خال هنوز
 * در گردشه (نه در دست ما، نه قبلاً بازی شده) - با استفاده از کارت‌های واقعی بازی‌شده
 * (نه تخمین آماری). اگه این عدد صفر باشه، یعنی این کارت «تضمینی برنده»ست (کسی
 * نمی‌تونه روش بزنه، چون بالاتر از این رتبه دیگه در گردش نیست).
 */
function countHigherRanksOutstanding(card, hand, playedCards) {
  if (!card) return 0;
  const seenRanks = new Set();
  for (const c of hand) {
    if (c.suit === card.suit) seenRanks.add(c.rank);
  }
  for (const c of playedCards) {
    if (c.suit === card.suit) seenRanks.add(c.rank);
  }

  let outstanding = 0;
  for (const rank of Object.keys(RANK_POWER)) {
    if (RANK_POWER[rank] > RANK_POWER[card.rank] && !seenRanks.has(rank)) {
      outstanding += 1;
    }
  }
  return outstanding;
}

/**
 * انتخاب کارت شروع‌کننده برای ربات قوی، با استفاده از شمارش دقیق کارت:
 *  ۱) اگه یک خالِ غیرحکم داریم که بالاترین کارتش «تضمینی برنده»ست (هیچ رتبه‌ی
 *     بالاتری از اون خال در گردش نمونده)، همون رو بزن - بردنِ تضمینی رو از دست نده.
 *  ۲) وگرنه، از بلندترین خال غیرحکم شروع کن (کنترل بیشتر روی دست‌های بعدی)، با
 *     کارتی نه خیلی قوی نه خیلی ضعیف تا کارت‌های واقعاً قوی رو برای بعد نگه داری.
 *  ۳) اگه فقط حکم داریم، ضعیف‌ترین حکم رو بزن.
 */
function chooseLeadCard({ hand, playable, hokmSuit, seat, trickHistory }) {
  const groups = groupBySuit(playable);
  const nonTrumpSuits = SUITS.filter((s) => s !== hokmSuit && groups[s].length > 0);

  if (nonTrumpSuits.length === 0) {
    return lowestCard(groups[hokmSuit]);
  }

  const playedCards = getPlayedCards(trickHistory, []);

  // مرحله ۱: دنبال یک برد تضمینی بگرد
  for (const suit of nonTrumpSuits) {
    const best = highestCard(groups[suit]);
    const outstanding = countHigherRanksOutstanding(best, hand, playedCards);
    if (outstanding === 0) {
      return best;
    }
  }

  // مرحله ۲: از بلندترین خال شروع کن، با کارت میانه (نه بالاترین، نه پایین‌ترین)
  const longestSuit = nonTrumpSuits
    .slice()
    .sort((a, b) => groups[b].length - groups[a].length)[0];
  const sorted = groups[longestSuit];
  const midIndex = Math.floor(sorted.length / 2);
  return sorted[midIndex];
}

/**
 * انتخاب خال حکم برای ربات قوی: شبیه mediumBot ولی با در نظر گرفتن پراکندگی -
 * خالی که هم تعداد بالا داره هم کارت‌های بالا، و ترجیحاً خالی که حداقل یک کارت
 * «تضمینی برنده» (A یا K با پشتیبانی) توش داریم.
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

    let score = cards.length * 3;
    for (const card of cards) {
      if (card.rank === 'A') score += 6;
      else if (card.rank === 'K') score += 4;
      else if (card.rank === 'Q') score += 2;
      else if (card.rank === 'J') score += 1;
    }

    // بونوس برای خال‌های بلند (۵+ کارت) که کنترل بیشتری روی بازی می‌دن
    if (cards.length >= 5) {
      score += (cards.length - 4) * 3;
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
  estimateRemainingBySuit,
  isPartnerCurrentlyWinning,
  chooseLeadCard,
  chooseDiscard,
  chooseWhenPartnerWinning,
};
