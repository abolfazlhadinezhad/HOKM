// کنترلر endpoint های کیف‌پول - فاز ۱۰

const walletService = require('../services/wallet.service');

/**
 * GET /api/wallet/me
 * موجودی سکه/الماس کاربر جاری
 */
async function getMyWalletHandler(req, res, next) {
  try {
    const summary = await walletService.getWalletSummary(req.user.id);
    return res.status(200).json(summary);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/wallet/transactions?limit=&offset=
 * تاریخچه‌ی تراکنش‌های کاربر جاری
 */
async function getMyTransactionsHandler(req, res, next) {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
    const result = await walletService.getTransactionHistory({ userId: req.user.id, limit, offset });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getMyWalletHandler,
  getMyTransactionsHandler,
};
