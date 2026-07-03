// سرویس مدیریت توکن: صدور access/refresh JWT و مدیریت چرخه‌ی refresh token در Redis
//
// چرا refresh token تو Redis؟
// - نیاز به revoke سریع داریم (logout، تشخیص سرقت توکن)
// - عمر طولانی (۳۰ روز) یعنی نباید فقط به امضای JWT اعتماد کرد؛ باید بشه لغوش کرد
// - هر refresh token یه شناسه‌ی یکتا (jti) داره که در Redis map به userId می‌شه

const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const redis = require('../config/redis');

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET;
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET;
const ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN || '15m';
const REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '30d';

if (!ACCESS_SECRET || !REFRESH_SECRET) {
  throw new Error('JWT_ACCESS_SECRET و JWT_REFRESH_SECRET باید تو .env تنظیم بشن');
}

// تبدیل رشته‌ی مدت‌زمان مثل "30d" یا "15m" به ثانیه، برای TTL ردیس
function durationToSeconds(duration) {
  const match = /^(\d+)([smhd])$/.exec(duration);
  if (!match) return 60 * 60 * 24 * 30; // fallback: ۳۰ روز
  const value = parseInt(match[1], 10);
  const unit = match[2];
  const multipliers = { s: 1, m: 60, h: 3600, d: 86400 };
  return value * multipliers[unit];
}

function refreshTokenKey(jti) {
  return `refresh_token:${jti}`;
}

/**
 * صدور access token - شامل userId و username، عمر کوتاه
 */
function signAccessToken(user) {
  return jwt.sign(
    { sub: user.id, username: user.username, type: 'access' },
    ACCESS_SECRET,
    { expiresIn: ACCESS_EXPIRES_IN }
  );
}

/**
 * صدور refresh token جدید و ذخیره‌ی jti اون در Redis (map به userId)
 */
async function signRefreshToken(user) {
  const jti = uuidv4();
  const token = jwt.sign(
    { sub: user.id, jti, type: 'refresh' },
    REFRESH_SECRET,
    { expiresIn: REFRESH_EXPIRES_IN }
  );

  const ttlSeconds = durationToSeconds(REFRESH_EXPIRES_IN);
  await redis.set(refreshTokenKey(jti), user.id, 'EX', ttlSeconds);

  return token;
}

/**
 * صدور یک جفت access + refresh token برای کاربر
 */
async function issueTokenPair(user) {
  const accessToken = signAccessToken(user);
  const refreshToken = await signRefreshToken(user);
  return { accessToken, refreshToken };
}

/**
 * اعتبارسنجی access token - فقط امضا و انقضا رو چک می‌کنه (بدون رفت‌وبرگشت به Redis، برای سرعت)
 */
function verifyAccessToken(token) {
  const payload = jwt.verify(token, ACCESS_SECRET);
  if (payload.type !== 'access') {
    throw new Error('نوع توکن نامعتبره');
  }
  return payload;
}

/**
 * اعتبارسنجی refresh token - امضا + انقضا + وجود jti در Redis (یعنی revoke نشده)
 */
async function verifyRefreshToken(token) {
  const payload = jwt.verify(token, REFRESH_SECRET);
  if (payload.type !== 'refresh') {
    throw new Error('نوع توکن نامعتبره');
  }

  const storedUserId = await redis.get(refreshTokenKey(payload.jti));
  if (!storedUserId || storedUserId !== payload.sub) {
    throw new Error('توکن نامعتبر یا باطل‌شده');
  }

  return payload;
}

/**
 * ابطال یک refresh token مشخص (استفاده در rotation و logout معمولی)
 */
async function revokeRefreshToken(jti) {
  await redis.del(refreshTokenKey(jti));
}

module.exports = {
  issueTokenPair,
  signAccessToken,
  verifyAccessToken,
  verifyRefreshToken,
  revokeRefreshToken,
};