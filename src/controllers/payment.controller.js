// کنترلر endpoint های درگاه پرداخت زرین‌پال - فاز ۱۰

const paymentService = require('../services/payment.service');

/**
 * GET /api/payment/gem-packages
 * لیست بسته‌های الماس قابل‌خرید با پول واقعی
 */
async function listGemPackagesHandler(req, res, next) {
  try {
    const packages = await paymentService.listGemPackages();
    return res.status(200).json({ packages });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/payment/request
 * body: { gemPackageId }
 * یک درخواست پرداخت جدید می‌سازه و آدرس ریدایرکت به درگاه زرین‌پال رو برمی‌گردونه
 */
async function createPaymentRequestHandler(req, res, next) {
  try {
    const { gemPackageId } = req.body || {};
    if (!gemPackageId) {
      return res.status(400).json({ error: 'gemPackageId الزامیه' });
    }
    const result = await paymentService.createPaymentRequest({ userId: req.user.id, gemPackageId });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/payment/callback?orderId=&Authority=&Status=
 * آدرسی که زرین‌پال بعد از پرداخت کاربر رو بهش ریدایرکت می‌کنه. Authority و
 * Status توسط خودِ زرین‌پال به‌عنوان query param اضافه می‌شن (نه توسط ما).
 * چون این مسیر از مرورگر/WebView کاربر (نه از اپ با JWT) باز می‌شه، از
 * requireAuth استفاده نمی‌کنه - orderId خودش کاربر مربوطه رو مشخص می‌کنه.
 * در نهایت یک صفحه‌ی HTML ساده‌ی نتیجه (موفق/ناموفق) نمایش می‌ده که اپ
 * می‌تونه رصدش کنه (deep link) یا کاربر دستی برمی‌گرده به اپ.
 */
async function paymentCallbackHandler(req, res) {
  const orderId = req.query.orderId;
  const authority = req.query.Authority;
  const status = req.query.Status;

  try {
    const result = await paymentService.verifyPayment({ orderId, authority, status });
    return res.status(200).send(renderResultPage({
      success: true,
      title: 'پرداخت موفق',
      message: `${result.gemAmount} الماس به کیف‌پول شما اضافه شد.`,
    }));
  } catch (err) {
    return res.status(200).send(renderResultPage({
      success: false,
      title: 'پرداخت ناموفق',
      message: err.message || 'پرداخت با خطا مواجه شد.',
    }));
  }
}

/**
 * یک صفحه‌ی HTML بسیار ساده برای نمایش نتیجه‌ی پرداخت به کاربر (وقتی از
 * درگاه به callback_url برمی‌گرده). طراحی نهایی این صفحه بعداً می‌تونه در
 * اپ اندروید با WebView سفارشی جایگزین بشه؛ فعلاً فقط یک fallback قابل‌فهمه.
 */
function renderResultPage({ success, title, message }) {
  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head><meta charset="UTF-8"><title>${title}</title></head>
<body style="font-family: sans-serif; text-align: center; padding-top: 60px; background: ${success ? '#eafbea' : '#fdeaea'};">
  <h1>${success ? '✅' : '❌'} ${title}</h1>
  <p>${message}</p>
  <p>این پنجره رو ببندید و به اپ برگردید.</p>
</body>
</html>`;
}

module.exports = {
  listGemPackagesHandler,
  createPaymentRequestHandler,
  paymentCallbackHandler,
};
