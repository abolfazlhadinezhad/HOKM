// توابع کمکی تحلیل دست - مورد استفاده‌ی مشترک هر سه سطح ربات (ساده/متوسط/قوی)
// هیچ‌کدوم از این توابع state رو تغییر نمی‌دن (pure) و فقط بر اساس اطلاعاتی که
// از دید یک بازیکن/ربات قابل مشاهده‌ست (دست خودش + تاریخچه‌ی بازی) کار می‌کنن.

const { SUITS, RANK_POWER, TEAM_OF_SEAT } = require('../constants');
const { hasSuit } = require('../trickRules');

/**
 * کارت‌های قابل‌بازی از یک دست، با توجه به قانون فالو کردن خال.
 * @param {Array<object>} hand
 * @param {string|null} ledSuit
 * @returns {Array<object>}
 */
function getPlayableCards(hand, ledSuit) {
  if (!ledSuit) {
    return hand.slice();
  }
  if (hasSuit(hand, ledSuit)) {
    return hand.filter((c) => c.suit === ledSuit);
  }
  return hand.slice();
}

/**
 * دست رو بر اساس خال گروه‌بندی می‌کنه: { SPADES: [...], HEARTS: [...], ... }
 * هر گروه به ترتیب صعودی قدرت مرتب می‌شه.
 */
function groupBySuit(hand) {
  const groups = {};
  for (const suit of SUITS) {
    groups[suit] = [];
  }
  for (const card of hand) {
    groups[card.suit].push(card);
  }
  for (const suit of SUITS) {
    groups[suit].sort((a, b) => RANK_POWER[a.rank] - RANK_POWER[b.rank]);
  }
  return groups;
}

/**
 * بالاترین کارت یک گروه از کارت‌ها (بر اساس قدرت رتبه)
 */
function highestCard(cards) {
  if (!cards || cards.length === 0) return null;
  return cards.reduce((best, c) => (RANK_POWER[c.rank] > RANK_POWER[best.rank] ? c : best));
}

/**
 * پایین‌ترین کارت یک گروه از کارت‌ها
 */
function lowestCard(cards) {
  if (!cards || cards.length === 0) return null;
  return cards.reduce((worst, c) => (RANK_POWER[c.rank] < RANK_POWER[worst.rank] ? c : worst));
}

/**
 * آیا این کارت روی دست جاری (currentTrick) برنده می‌شه، با فرض این‌که آخرین کارت باشه؟
 * (شبیه‌سازی سبک determineTrickWinner ولی برای «اگه این کارت رو اضافه کنیم چی می‌شه»)
 *
 * @param {Array<{seat:number, card:object}>} currentTrick - کارت‌های بازی‌شده تا الان در این دست
 * @param {object} candidateCard - کارتی که می‌خوایم فرض کنیم بازی شده
 * @param {number} candidateSeat
 * @param {string} hokmSuit
 * @returns {{ wins: boolean, winningSeat: number }}
 */
function evaluateHypotheticalTrick(currentTrick, candidateCard, candidateSeat, hokmSuit) {
  const plays = [...currentTrick, { seat: candidateSeat, card: candidateCard }];
  const ledSuit = plays[0].card.suit;

  const trumpPlays = plays.filter((p) => p.card.suit === hokmSuit);
  const relevant = trumpPlays.length > 0 ? trumpPlays : plays.filter((p) => p.card.suit === ledSuit);

  let winner = relevant[0];
  for (const play of relevant) {
    if (RANK_POWER[play.card.rank] > RANK_POWER[winner.card.rank]) {
      winner = play;
    }
  }

  return { wins: winner.seat === candidateSeat, winningSeat: winner.seat };
}

/**
 * کارت‌های بازی‌شده در این دور تا این لحظه (از trickHistory + currentTrick) رو flatten می‌کنه.
 * برای شمارش کارت (card counting) در ربات قوی استفاده می‌شه.
 * @returns {Array<object>} لیست کارت‌ها
 */
function getPlayedCards(trickHistory, currentTrick) {
  const played = [];
  for (const trick of trickHistory) {
    for (const play of trick.plays) {
      played.push(play.card);
    }
  }
  for (const play of currentTrick) {
    played.push(play.card);
  }
  return played;
}

/**
 * تخمین می‌زنه که آیا سیت مشخصی از یک خال «خالی» شده (یعنی حداقل یک‌بار قبلاً
 * روی اون خال فالو نکرده - نشونه‌ی نداشتنش). بر اساس trickHistory قابل مشاهده.
 * @returns {Set<number>} مجموعه‌ی خال‌هایی که این seat احتمالاً نداره
 */
function inferVoidSuits(trickHistory, seat) {
  const voidSuits = new Set();
  for (const trick of trickHistory) {
    const ledSuit = trick.ledSuit;
    const play = trick.plays.find((p) => p.seat === seat);
    if (play && play.card.suit !== ledSuit) {
      voidSuits.add(ledSuit);
    }
  }
  return voidSuits;
}

/**
 * آیا seat مشخص‌شده هم‌تیمی seat دیگریه؟
 */
function isPartner(seatA, seatB) {
  return seatA !== seatB && TEAM_OF_SEAT[seatA] === TEAM_OF_SEAT[seatB];
}

/**
 * seat هم‌تیمی یک بازیکن (تیم ۲نفره‌ی روبه‌رو)
 */
function partnerSeat(seat) {
  const table = { 0: 2, 1: 3, 2: 0, 3: 1 };
  return table[seat];
}

module.exports = {
  getPlayableCards,
  groupBySuit,
  highestCard,
  lowestCard,
  evaluateHypotheticalTrick,
  getPlayedCards,
  inferVoidSuits,
  isPartner,
  partnerSeat,
};
