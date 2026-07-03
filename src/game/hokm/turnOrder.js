// کمک‌تابع‌های نوبت‌بندی چرخشی بین ۴ بازیکن

const { PLAYERS_COUNT } = require('./constants');

/**
 * seat نفر بعدی به ترتیب چرخشی (خلاف‌جهت عقربه‌ساعت طبق قرارداد رایج بازی‌های کارتی)
 */
function nextSeat(seat) {
  return (seat + 1) % PLAYERS_COUNT;
}

module.exports = { nextSeat };