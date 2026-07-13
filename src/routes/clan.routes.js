const express = require('express');
const {
  createClanHandler,
  searchClansHandler,
  getMyClanHandler,
  getClanDetailsHandler,
  joinClanHandler,
  leaveClanHandler,
  kickMemberHandler,
  setMemberRoleHandler,
  transferLeadershipHandler,
  getWeeklyLeaderboardHandler,
  getClanWeeklyScoreHandler,
} = require('../controllers/clan.controller');
const { requireAuth } = require('../middlewares/auth');

const router = express.Router();

// همه‌ی route های کلن نیازمند لاگین هستن
router.use(requireAuth);

// نکته‌ی مهم: مسیرهای ثابت (مثل /me، /leaderboard/weekly، /leadership/transfer)
// باید قبل از مسیرهای پارامتری (/:clanId) ثبت بشن، وگرنه Express این کلمات رو
// به‌اشتباه به‌عنوان مقدار :clanId تفسیر می‌کنه.

// GET /api/clans/me - کلن فعلی کاربر جاری
router.get('/me', getMyClanHandler);

// GET /api/clans/leaderboard/weekly - لیدربرد هفتگی کلن‌ها (نسخه‌ی ساده‌ی Clan Wars)
router.get('/leaderboard/weekly', getWeeklyLeaderboardHandler);

// POST /api/clans/leave - خروج از کلن فعلی
router.post('/leave', leaveClanHandler);

// POST /api/clans/leadership/transfer - انتقال رهبری
router.post('/leadership/transfer', transferLeadershipHandler);

// POST /api/clans/members/:targetUserId/kick - اخراج عضو (فقط رهبر)
router.post('/members/:targetUserId/kick', kickMemberHandler);

// POST /api/clans/members/:targetUserId/role - تغییر نقش عضو (فقط رهبر)
router.post('/members/:targetUserId/role', setMemberRoleHandler);

// GET /api/clans - جست‌وجوی کلن‌ها
router.get('/', searchClansHandler);

// POST /api/clans - ساخت کلن جدید
router.post('/', createClanHandler);

// GET /api/clans/:clanId - جزئیات یک کلن
router.get('/:clanId', getClanDetailsHandler);

// GET /api/clans/:clanId/weekly-score - امتیاز هفتگی جاری یک کلن مشخص
router.get('/:clanId/weekly-score', getClanWeeklyScoreHandler);

// POST /api/clans/:clanId/join - پیوستن به یک کلن
router.post('/:clanId/join', joinClanHandler);

module.exports = router;