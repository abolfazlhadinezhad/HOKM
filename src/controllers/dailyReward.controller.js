// کنترلر endpoint های جایزه‌ی روزانه‌ی لاگین - فاز ۱۰

const dailyRewardService = require('../services/dailyReward.service');

/**
 * GET /api/daily-reward/status
 * وضعیت جایزه‌ی امروز کاربر (claim شده یا نه، streak فعلی، جایزه‌ی بعدی)
 */
async function getStatusHandler(req, res, next) {
  try {
    const status = await dailyRewardService.getDailyRewardStatus({ userId: req.user.id });
    return res.status(200).json(status);
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/daily-reward/claim
 * جایزه‌ی امروز رو claim می‌کنه (هر کاربر فقط یک‌بار در روز)
 */
async function claimHandler(req, res, next) {
  try {
    const result = await dailyRewardService.claimDailyReward({ userId: req.user.id });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getStatusHandler,
  claimHandler,
};
