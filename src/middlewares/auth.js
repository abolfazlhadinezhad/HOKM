// میان‌افزار احراز هویت - access token رو از هدر Authorization می‌خونه و اعتبارسنجی می‌کنه

const { verifyAccessToken } = require('../services/token.service');

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const [scheme, token] = authHeader.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'توکن احراز هویت ارسال نشده' });
  }

  try {
    const payload = verifyAccessToken(token);
    req.user = { id: payload.sub, username: payload.username };
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'توکن نامعتبر یا منقضی‌شده' });
  }
}

/**
 * مثل requireAuth ولی هرگز رد نمی‌کنه - اگه توکن معتبر داده بشه req.user رو
 * پر می‌کنه، وگرنه (بدون توکن یا توکن نامعتبر) بی‌سروصدا req.user رو
 * undefined می‌ذاره و به بقیه اجازه می‌ده کار خودش رو ادامه بده. برای
 * endpoint هایی مثل لیست شاپ که عمومی‌ان ولی وقتی کاربر لاگین باشه می‌خوان
 * وضعیت شخصی‌سازی‌شده (مثلاً "این آیتم رو داری یا نه") هم برگردونن.
 */
function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const [scheme, token] = authHeader.split(' ');

  if (scheme === 'Bearer' && token) {
    try {
      const payload = verifyAccessToken(token);
      req.user = { id: payload.sub, username: payload.username };
    } catch (err) {
      // توکن نامعتبر - نادیده می‌گیریم، درخواست به‌عنوان مهمان (بدون req.user) ادامه پیدا می‌کنه
    }
  }

  return next();
}

module.exports = { requireAuth, optionalAuth };