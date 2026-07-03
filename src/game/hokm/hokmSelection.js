// منطق انتخاب خال حکم توسط حاکم

const { SUITS } = require('./constants');

class HokmSelectionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'HokmSelectionError';
  }
}

/**
 * اعتبارسنجی و ثبت خال حکم انتخاب‌شده توسط حاکم
 * @param {string} suit - یکی از مقادیر SUITS
 * @returns {string} خال معتبر
 */
function selectHokmSuit(suit) {
  if (!SUITS.includes(suit)) {
    throw new HokmSelectionError(`خال «${suit}» معتبر نیست. باید یکی از ${SUITS.join(', ')} باشه`);
  }
  return suit;
}

module.exports = {
  selectHokmSuit,
  HokmSelectionError,
};