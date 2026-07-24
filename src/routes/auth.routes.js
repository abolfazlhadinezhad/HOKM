const express = require('express');
const {
  guestLoginHandler,
  linkPhoneHandler,
  requestOtpHandler,
  verifyOtpHandler,
  refreshHandler,
  logoutHandler,
  meHandler,
} = require('../controllers/auth.controller');
const { requireAuth } = require('../middlewares/auth');
const { signAccessToken } = require('../services/token.service');

const router = express.Router();

// POST /api/auth/guest - ورود مهمان بدون شماره؛ اولین درخواستیه که اپ موقع لانچ می‌زنه
router.post('/guest', guestLoginHandler);

// POST /api/auth/link-phone - ارتقای حساب مهمان جاری با شماره‌ی تایید‌شده (نیازمند توکن مهمان)
router.post('/link-phone', requireAuth, linkPhoneHandler);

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

// DEV ONLY: تولید سریع توکن برای تست (بدون نیاز به OTP)
// این route فقط وقتی فعاله که هم NODE_ENV production نباشه، هم صراحتاً ALLOW_TEST_TOKEN=true ست شده باشه
// (دو شرط عمداً - برای جلوگیری از باز موندن تصادفی این route روی سرور واقعی)
if (process.env.NODE_ENV !== 'production' && process.env.ALLOW_TEST_TOKEN === 'true') {
  const prisma = require('../config/prisma');

  router.post('/test-token', async (req, res) => {
    try {
      const { userId, displayName } = req.body;
      if (!userId) {
        return res.status(400).json({ error: 'userId is required' });
      }

      // Find or create user
      let user = await prisma.user.findUnique({ where: { id: userId } });

      if (!user) {
        // اگه یوزرنیم درخواستی از قبل برای یک userId دیگه ثبت شده (مثلاً چون
        // ابزار تست هر بار userId تصادفی جدید می‌سازه ولی displayName رو ثابت
        // نگه می‌داره)، همون یوزر قبلی رو برگردون به‌جای تلاش برای ساخت یوزر
        // تکراری که باعث خطای P2002 می‌شه.
        const desiredUsername = displayName || `test_${userId.slice(0, 8)}`;
        const existingByUsername = await prisma.user.findUnique({
          where: { username: desiredUsername },
        });

        if (existingByUsername) {
          user = existingByUsername;
        } else {
          user = await prisma.user.create({
            data: {
              id: userId,
              phoneNumber: `0900${Date.now().toString().slice(-7)}`,
              username: desiredUsername,
            },
          });
        }
      }

      const token = signAccessToken(user);
      res.json({ token, user: { id: user.id, username: user.username } });
    } catch (err) {
      console.error('test-token error:', err);
      res.status(500).json({ error: err.message });
    }
  });
}

module.exports = router;