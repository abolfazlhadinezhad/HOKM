// کنترلر endpoint های رنک و لیدربرد - فاز ۹

const rankService = require('../services/rank.service');

/**
 * GET /api/rank/me
 * رتبه/آمار کاربر جاری در فصل فعال
 */
async function getMyRankHandler(req, res, next) {
  try {
    const gameType = req.query.gameType || 'HOKM';
    const summary = await rankService.getUserRankSummary({ userId: req.user.id, gameType });
    return res.status(200).json(summary);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/rank/users/:userId
 * رتبه/آمار یک کاربر دلخواه (برای دیدن پروفایل بازیکنان دیگه)
 */
async function getUserRankHandler(req, res, next) {
  try {
    const gameType = req.query.gameType || 'HOKM';
    const summary = await rankService.getUserRankSummary({ userId: req.params.userId, gameType });
    return res.status(200).json(summary);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/rank/leaderboard?limit=&offset=&gameType=
 * لیدربرد جهانی فصل جاری
 */
async function getLeaderboardHandler(req, res, next) {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
    const gameType = req.query.gameType || 'HOKM';

    const result = await rankService.getGlobalLeaderboard({ limit, offset, gameType });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/rank/leaderboard/friends
 * لیدربرد محدود به دوستان کاربر جاری
 */
async function getFriendsLeaderboardHandler(req, res, next) {
  try {
    const gameType = req.query.gameType || 'HOKM';
    const result = await rankService.getFriendsLeaderboard({ userId: req.user.id, gameType });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/rank/season
 * اطلاعات فصل جاری (تاریخ شروع/پایان، نام)
 */
async function getCurrentSeasonHandler(req, res, next) {
  try {
    const season = await rankService.getActiveSeason();
    return res.status(200).json({ season });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getMyRankHandler,
  getUserRankHandler,
  getLeaderboardHandler,
  getFriendsLeaderboardHandler,
  getCurrentSeasonHandler,
};
