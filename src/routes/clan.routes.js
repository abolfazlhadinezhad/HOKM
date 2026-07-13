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

// نکته‌ی ترتیب: route های ثابت (search, me, leave, leaderboard/weekly) باید
// قبل از route های پارامتری (/:clanId) تعریف بشن، وگرنه اکسپرس مثلاً
// "search" رو به‌عنوان مقدار :clanId تفسیر می‌کنه.

// GET /api/clans/search?q=&limit= - جست‌وجوی کلن‌ها
router.get('/search', searchClansHandler);

// GET /api/clans/me - کلن فعلی کاربر جاری
router.get('/me', getMyClanHandler);

// POST /api/clans/leave - خروج از کلن فعلی
router.post('/leave', leaveClanHandler);

// GET /api/clans/leaderboard/weekly - لیدربرد هفتگی کلن‌ها
router.get('/leaderboard/weekly', getWeeklyLeaderboardHandler);

// POST /api/clans/members/:targetUserId/kick - اخراج یک عضو (فقط رهبر)
router.post('/members/:targetUserId/kick', kickMemberHandler);

// POST /api/clans/members/:targetUserId/role - تغییر نقش یک عضو (فقط رهبر)
router.post('/members/:targetUserId/role', setMemberRoleHandler);

// POST /api/clans/members/:targetUserId/transfer-leadership - انتقال رهبری
router.post('/members/:targetUserId/transfer-leadership', transferLeadershipHandler);

// POST /api/clans - ساخت کلن جدید
router.post('/', createClanHandler);

// GET /api/clans/:clanId - جزئیات یک کلن
router.get('/:clanId', getClanDetailsHandler);

// GET /api/clans/:clanId/weekly-score - امتیاز هفتگی یک کلن خاص
router.get('/:clanId/weekly-score', getClanWeeklyScoreHandler);

// POST /api/clans/:clanId/join - پیوستن به یک کلن
router.post('/:clanId/join', joinClanHandler);

module.exports = router;
