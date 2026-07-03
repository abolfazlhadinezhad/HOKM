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

module.exports = { requireAuth };