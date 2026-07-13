// کنترلر endpoint های شاپ - فاز ۱۰

const shopService = require('../services/shop.service');

/**
 * GET /api/shop/items?category=
 * لیست آیتم‌های قابل‌خرید شاپ (به‌همراه وضعیت مالکیت اگه کاربر لاگین باشه)
 */
async function listItemsHandler(req, res, next) {
  try {
    const category = req.query.category || undefined;
    const items = await shopService.listShopItems({ userId: req.user?.id, category });
    return res.status(200).json({ items });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/shop/inventory
 * آیتم‌های مالکیت‌شده‌ی کاربر جاری
 */
async function getMyInventoryHandler(req, res, next) {
  try {
    const items = await shopService.getUserInventory({ userId: req.user.id });
    return res.status(200).json({ items });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/shop/purchase
 * body: { shopItemId, currencyType? }
 */
async function purchaseHandler(req, res, next) {
  try {
    const { shopItemId, currencyType } = req.body || {};
    if (!shopItemId) {
      return res.status(400).json({ error: 'shopItemId الزامیه' });
    }
    const result = await shopService.purchaseItem({ userId: req.user.id, shopItemId, currencyType });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/shop/activate
 * body: { shopItemId }
 * آیتم مالکیت‌شده رو در پروفایل کاربر فعال می‌کنه (مثلاً طرح پشت کارت جاری)
 */
async function activateHandler(req, res, next) {
  try {
    const { shopItemId } = req.body || {};
    if (!shopItemId) {
      return res.status(400).json({ error: 'shopItemId الزامیه' });
    }
    const profile = await shopService.activateItem({ userId: req.user.id, shopItemId });
    return res.status(200).json({ profile });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listItemsHandler,
  getMyInventoryHandler,
  purchaseHandler,
  activateHandler,
};
