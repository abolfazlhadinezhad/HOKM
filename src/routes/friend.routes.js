const express = require('express');
const {
  searchUsersHandler,
  sendFriendRequestHandler,
  acceptFriendRequestHandler,
  declineFriendRequestHandler,
  cancelFriendRequestHandler,
  listIncomingRequestsHandler,
  listOutgoingRequestsHandler,
  listFriendsHandler,
  removeFriendHandler,
  blockUserHandler,
} = require('../controllers/friend.controller');
const { requireAuth } = require('../middlewares/auth');

const router = express.Router();

// همه‌ی route های دوستی نیازمند لاگین هستن
router.use(requireAuth);

// GET /api/friends/search?q=&limit= - جست‌وجوی کاربر بر اساس username (برای پیدا کردن userId واقعی)
router.get('/search', searchUsersHandler);

// GET /api/friends - لیست دوستان کاربر جاری
router.get('/', listFriendsHandler);

// GET /api/friends/requests/incoming - درخواست‌های دریافتی در انتظار پاسخ
router.get('/requests/incoming', listIncomingRequestsHandler);

// GET /api/friends/requests/outgoing - درخواست‌های ارسالی در انتظار پاسخ
router.get('/requests/outgoing', listOutgoingRequestsHandler);

// POST /api/friends/requests - ارسال درخواست دوستی جدید
router.post('/requests', sendFriendRequestHandler);

// POST /api/friends/requests/:requestId/accept - قبول یک درخواست دریافتی
router.post('/requests/:requestId/accept', acceptFriendRequestHandler);

// POST /api/friends/requests/:requestId/decline - رد یک درخواست دریافتی
router.post('/requests/:requestId/decline', declineFriendRequestHandler);

// DELETE /api/friends/requests/:requestId - لغو یک درخواست ارسالی
router.delete('/requests/:requestId', cancelFriendRequestHandler);

// POST /api/friends/block - بلاک کردن یک کاربر
router.post('/block', blockUserHandler);

// DELETE /api/friends/:friendUserId - حذف یک دوست
router.delete('/:friendUserId', removeFriendHandler);

module.exports = router;
