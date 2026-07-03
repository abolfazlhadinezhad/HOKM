// ساخت دسته‌ی کارت و بُرزدن (shuffle)

const { SUITS, RANKS } = require('./constants');

/**
 * ساخت یک کارت با شناسه‌ی یکتا و رشته‌ای مثل "A_SPADES"
 */
function makeCard(rank, suit) {
  return { rank, suit, id: `${rank}_${suit}` };
}

/**
 * ساخت یک دسته‌ی کامل ۵۲ کارتی، مرتب (بدون shuffle)
 */
function createOrderedDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push(makeCard(rank, suit));
    }
  }
  return deck;
}

/**
 * الگوریتم Fisher-Yates برای بُرزدن یکنواخت و بدون بایاس
 * یک آرایه‌ی جدید برمی‌گردونه (immutable - ورودی رو تغییر نمی‌ده)
 * @param {Array} array
 * @param {Function} [rng] - تابع تصادفی جایگزین (برای تست قابل تزریقه)، پیش‌فرض Math.random
 */
function shuffle(array, rng = Math.random) {
  const result = array.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * ساخت یک دسته‌ی کامل ۵۲ کارتی و بُرزده
 */
function createShuffledDeck(rng = Math.random) {
  return shuffle(createOrderedDeck(), rng);
}

module.exports = {
  makeCard,
  createOrderedDeck,
  shuffle,
  createShuffledDeck,
};