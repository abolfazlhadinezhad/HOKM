const express = require('express');
const { getMyWalletHandler, getMyTransactionsHandler } = require('../controllers/wallet.controller');
const { requireAuth } = require('../middlewares/auth');

const router = express.Router();

// GET /api/wallet/me - موجودی کاربر جاری (نیازمند لاگین)
router.get('/me', requireAuth, getMyWalletHandler);

// GET /api/wallet/transactions - تاریخچه‌ی تراکنش‌های کاربر جاری (نیازمند لاگین)
router.get('/transactions', requireAuth, getMyTransactionsHandler);

module.exports = router;
