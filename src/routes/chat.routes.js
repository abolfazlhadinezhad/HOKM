const express = require('express');
const {
  getDirectHistoryHandler,
  listRecentConversationsHandler,
  getClanHistoryHandler,
} = require('../controllers/chat.controller');
const { requireAuth } = require('../middlewares/auth');

const router = express.Router();

router.use(requireAuth);

// GET /api/chat/direct - لیست مکالمات خصوصی اخیر کاربر جاری
router.get('/direct', listRecentConversationsHandler);

// GET /api/chat/direct/:otherUserId - تاریخچه‌ی مکالمه با یک کاربر خاص
router.get('/direct/:otherUserId', getDirectHistoryHandler);

// GET /api/chat/clan/:clanId - تاریخچه‌ی چت یک کلن
router.get('/clan/:clanId', getClanHistoryHandler);

module.exports = router;
