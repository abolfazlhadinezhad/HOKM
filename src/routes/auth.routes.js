const express = require('express');
const {
  requestOtpHandler,
  verifyOtpHandler,
  refreshHandler,
  logoutHandler,
  meHandler,
} = require('../controllers/auth.controller');
const { requireAuth } = require('../middlewares/auth');

const router = express.Router();

// POST /api/auth/request-otp - ارسال کد تایید (هم برای ثبت‌نام هم ورود)
router.post('/request-otp', requestOtpHandler);

// POST /api/auth/verify-otp - تایید کد؛ اگه کاربر نبود می‌سازتش، JWT برمی‌گردونه
router.post('/verify-otp', verifyOtpHandler);

// POST /api/auth/refresh - گرفتن access token جدید با refresh token
router.post('/refresh', refreshHandler);

// POST /api/auth/logout - باطل کردن refresh token
router.post('/logout', logoutHandler);

// GET /api/auth/me - اطلاعات کاربر جاری (نیازمند access token)
router.get('/me', requireAuth, meHandler);

module.exports = router;