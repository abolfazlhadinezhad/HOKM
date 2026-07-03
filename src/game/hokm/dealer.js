// منطق پخش کارت:
// ۱) پخش تکی برای پیدا کردن حاکم (اولین کسی که آس بیاره)
// ۲) پخش کامل ۱۳ کارت به هر بازیکن برای شروع یک دور

const { createShuffledDeck } = require('./deck');
const { PLAYERS_COUNT, CARDS_PER_PLAYER } = require('./constants');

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
 * پخش کامل ۱۳ کارت به هر یک از ۴ بازیکن (به‌صورت دور-به-دور، مثل پخش واقعی)
 * ترتیب پخش از seat شروع‌کننده (معمولاً بازیکن سمت چپ حاکم) شروع می‌شه.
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
  dealFullHands,
};