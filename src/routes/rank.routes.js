const express = require('express');
const {
  getMyRankHandler,
  getUserRankHandler,
  getLeaderboardHandler,
  getFriendsLeaderboardHandler,
  getCurrentSeasonHandler,
} = require('../controllers/rank.controller');
const { requireAuth } = require('../middlewares/auth');

const router = express.Router();

// GET /api/rank/season - اطلاعات فصل جاری (عمومی، نیازی به لاگین نیست)
router.get('/season', getCurrentSeasonHandler);

// GET /api/rank/leaderboard - لیدربرد جهانی (عمومی)
router.get('/leaderboard', getLeaderboardHandler);

// GET /api/rank/leaderboard/friends - لیدربرد دوستان (نیازمند لاگین)
router.get('/leaderboard/friends', requireAuth, getFriendsLeaderboardHandler);

// GET /api/rank/me - رتبه‌ی کاربر جاری (نیازمند لاگین)
router.get('/me', requireAuth, getMyRankHandler);

// GET /api/rank/users/:userId - رتبه‌ی یک کاربر دلخواه (عمومی - برای دیدن پروفایل دیگران)
router.get('/users/:userId', getUserRankHandler);

module.exports = router;
