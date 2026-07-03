// منطق قوانین هر «دست» (trick): اعتبارسنجی کارت مجاز برای بازی + تشخیص برنده‌ی دست

const { RANK_POWER } = require('./constants');

class InvalidMoveError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InvalidMoveError';
  }
}

/**
 * آیا بازیکن حداقل یک کارت از خال درخواستی (led suit) داره؟
 */
function hasSuit(hand, suit) {
  return hand.some((card) => card.suit === suit);
}

/**
 * بررسی می‌کنه آیا بازی کردن این کارت توسط بازیکن مجازه یا نه.
 * قانون حکم: اگه بازیکن از خال شروع‌کننده‌ی دست کارت داره، باید همون خال رو بازی کنه (فالو کردن اجباریه).
 * اگه از اون خال نداره، آزاده هر کارتی بزنه (از جمله حکم).
 *
 * @param {Array<object>} hand - دست فعلی بازیکن (شامل کارت پیشنهادی)
 * @param {object} card - کارتی که بازیکن می‌خواد بزنه
 * @param {string|null} ledSuit - خال شروع‌کننده‌ی دست؛ null یعنی این بازیکن اولین نفره
 * @returns {true} اگه معتبر باشه
 * @throws {InvalidMoveError} اگه نامعتبر باشه
 */
function isValidPlay(hand, card, ledSuit) {
  const cardInHand = hand.some((c) => c.id === card.id);
  if (!cardInHand) {
    throw new InvalidMoveError('این کارت تو دست بازیکن نیست');
  }

  // اولین کارت دست - هر کارتی مجازه (خال بازی‌شده، led suit این دست می‌شه)
  if (!ledSuit) {
    return true;
  }

  if (card.suit === ledSuit) {
    return true;
  }

  // بازیکن باید فالو کنه اگه از خال درخواستی داره
  if (hasSuit(hand, ledSuit)) {
    throw new InvalidMoveError(
      `باید از خال درخواستی (${ledSuit}) بازی کنی چون تو دستت داری`
    );
  }

  // از خال درخواستی نداره - آزاده هر کارتی بزنه
  return true;
}

/**
 * تشخیص برنده‌ی یک دست کامل (۴ کارت بازی‌شده توسط ۴ بازیکن)
 *
 * قوانین قدرت:
 * - اگه یک یا چند کارت از خال حکم بازی شده باشه، بالاترین کارت حکم برنده‌ست.
 * - در غیر این صورت، بالاترین کارت از خال شروع‌کننده (ledSuit) برنده‌ست.
 * - کارت‌هایی که نه از خال حکم‌اند و نه از خال شروع‌کننده، هیچ‌وقت نمی‌تونن برنده بشن.
 *
 * @param {Array<{seat: number, card: object}>} plays - دقیقاً ۴ آیتم به ترتیب بازی شدن
 * @param {string} hokmSuit - خال حکم این دور
 * @returns {{ winningSeat: number, winningCard: object }}
 */
function determineTrickWinner(plays, hokmSuit) {
  if (!Array.isArray(plays) || plays.length === 0) {
    throw new Error('لیست کارت‌های بازی‌شده نمی‌تونه خالی باشه');
  }

  const ledSuit = plays[0].card.suit;

  const trumpPlays = plays.filter((p) => p.card.suit === hokmSuit);
  const relevantPlays = trumpPlays.length > 0
    ? trumpPlays
    : plays.filter((p) => p.card.suit === ledSuit);

  let winner = relevantPlays[0];
  for (const play of relevantPlays) {
    if (RANK_POWER[play.card.rank] > RANK_POWER[winner.card.rank]) {
      winner = play;
    }
  }

  return { winningSeat: winner.seat, winningCard: winner.card };
}

module.exports = {
  hasSuit,
  isValidPlay,
  determineTrickWinner,
  InvalidMoveError,
};