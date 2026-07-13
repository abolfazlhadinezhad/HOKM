const express = require('express');
const {
  listGemPackagesHandler,
  createPaymentRequestHandler,
  paymentCallbackHandler,
} = require('../controllers/payment.controller');
const { requireAuth } = require('../middlewares/auth');

const router = express.Router();

// GET /api/payment/gem-packages - لیست بسته‌های الماس (عمومی)
router.get('/gem-packages', listGemPackagesHandler);

// POST /api/payment/request - ساخت درخواست پرداخت جدید (نیازمند لاگین)
router.post('/request', requireAuth, createPaymentRequestHandler);

// GET /api/payment/callback - آدرس بازگشت از درگاه زرین‌پال (بدون auth - orderId
// خودش کاربر رو مشخص می‌کنه؛ این مسیر رو مرورگر/WebView صدا می‌زنه، نه اپ با JWT)
router.get('/callback', paymentCallbackHandler);

module.exports = router;
