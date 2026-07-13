const express = require('express');
const {
  listItemsHandler,
  getMyInventoryHandler,
  purchaseHandler,
  activateHandler,
} = require('../controllers/shop.controller');
const { requireAuth, optionalAuth } = require('../middlewares/auth');

const router = express.Router();

// GET /api/shop/items - لیست آیتم‌های شاپ (عمومی؛ اگه لاگین باشه وضعیت مالکیت هم برمی‌گرده)
router.get('/items', optionalAuth, listItemsHandler);

// GET /api/shop/inventory - آیتم‌های مالکیت‌شده‌ی کاربر جاری (نیازمند لاگین)
router.get('/inventory', requireAuth, getMyInventoryHandler);

// POST /api/shop/purchase - خرید یک آیتم (نیازمند لاگین)
router.post('/purchase', requireAuth, purchaseHandler);

// POST /api/shop/activate - فعال‌سازی یک آیتم مالکیت‌شده در پروفایل (نیازمند لاگین)
router.post('/activate', requireAuth, activateHandler);

module.exports = router;
