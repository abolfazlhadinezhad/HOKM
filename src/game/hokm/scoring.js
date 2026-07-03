// شمارش امتیاز یک دور (round) حکم: ردیابی تعداد دست‌های برده‌شده توسط هر تیم
// و تشخیص پایان دور (اولین تیمی که ۷ دست از ۱۳ دست رو ببره)

const { TEAM_OF_SEAT, TRICKS_TO_WIN_ROUND, TRICKS_PER_ROUND } = require('./constants');

/**
 * ساخت state اولیه‌ی شمارش امتیاز یک دور
 */
function createInitialScoreState() {
  return {
    tricksWon: { 0: 0, 1: 0 }, // تعداد دست‌های برده‌شده به تفکیک تیم
    tricksPlayed: 0,
  };
}

/**
 * ثبت نتیجه‌ی یک دست (trick) در state امتیاز
 * @param {object} scoreState - خروجی createInitialScoreState یا state قبلی
 * @param {number} winningSeat - seat برنده‌ی این دست (۰ تا ۳)
 * @returns {object} state جدید (immutable)
 */
function recordTrickWin(scoreState, winningSeat) {
  const winningTeam = TEAM_OF_SEAT[winningSeat];
  if (winningTeam === undefined) {
    throw new Error(`seat نامعتبر: ${winningSeat}`);
  }

  return {
    tricksWon: {
      ...scoreState.tricksWon,
      [winningTeam]: scoreState.tricksWon[winningTeam] + 1,
    },
    tricksPlayed: scoreState.tricksPlayed + 1,
  };
}

/**
 * آیا دور با این state تموم شده؟ (یک تیم به ۷ دست رسیده یا کل ۱۳ دست بازی شده)
 * @returns {{ isOver: boolean, winningTeam: number|null, reason: string|null }}
 */
function checkRoundOver(scoreState) {
  for (const team of [0, 1]) {
    if (scoreState.tricksWon[team] >= TRICKS_TO_WIN_ROUND) {
      return { isOver: true, winningTeam: team, reason: 'TEAM_REACHED_SEVEN_TRICKS' };
    }
  }

  if (scoreState.tricksPlayed >= TRICKS_PER_ROUND) {
    // احتیاطی - در عمل همیشه یک تیم قبل از دست ۱۳ به ۷ می‌رسه، ولی برای اطمینان چک می‌کنیم
    const winningTeam = scoreState.tricksWon[0] > scoreState.tricksWon[1] ? 0 : 1;
    return { isOver: true, winningTeam, reason: 'ALL_TRICKS_PLAYED' };
  }

  return { isOver: false, winningTeam: null, reason: null };
}

module.exports = {
  createInitialScoreState,
  recordTrickWin,
  checkRoundOver,
};