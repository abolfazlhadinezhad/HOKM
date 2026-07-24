const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');
const { normalizeIranianPhoneNumber } = require('../utils/phoneNumber');
const { generateUniqueUsername } = require('../utils/generateUsername');
const { requestOtp, verifyOtp, OtpError } = require('../services/otp.service');
const {
  issueTokenPair,
  verifyRefreshToken,
  revokeRefreshToken,
} = require('../services/token.service');

/**
 * POST /api/auth/guest
 * body: { deviceId }
 * ورود مهمان بدون شماره موبایل - اولین چیزیه که اپ موقع باز شدن صداش می‌زنه.
 * اگه قبلاً با همین deviceId یوزر مهمانی ساخته شده، همون رو برمی‌گردونه (نه
 * یوزر تازه) تا با نصب مجدد اپ پیشرفت کاربر از دست نره.
 */
async function guestLoginHandler(req, res, next) {
  try {
    const { deviceId } = req.body;
    if (!deviceId || typeof deviceId !== 'string') {
      return res.status(400).json({ error: 'deviceId الزامیه' });
    }

    let user = await prisma.user.findUnique({ where: { deviceId } });

    if (!user) {
      const username = await generateUniqueUsername();
      user = await prisma.user.create({
        data: {
          deviceId,
          username,
          isGuest: true,
          profile: { create: {} },
          currencyWallet: { create: { coinBalance: 500, gemBalance: 0 } },
        },
      });
    }

    if (user.isBanned) {
      return res.status(403).json({ error: 'این حساب مسدود شده', reason: user.banReason });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const { accessToken, refreshToken } = await issueTokenPair(user);

    return res.status(200).json({
      user: {
        id: user.id,
        username: user.username,
        phoneNumber: user.phoneNumber,
        isGuest: user.isGuest,
      },
      accessToken,
      refreshToken,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/auth/link-phone
 * body: { phoneNumber, code }
 * نیازمند احراز هویت (کاربر مهمان جاری). برخلاف verify-otp، یوزر جدید
 * نمی‌سازه - همون حساب مهمان فعلی رو با شماره‌ی تایید‌شده «ارتقا» می‌ده تا
 * سکه/رتبه/دوستان قبلی از دست نره. اگه اون شماره از قبل به یک حساب دیگه
 * وصل باشه، خطا می‌ده (برای جلوگیری از تصاحب حساب کس دیگه).
 */
async function linkPhoneHandler(req, res, next) {
  try {
    const { phoneNumber, code } = req.body;
    const normalized = normalizeIranianPhoneNumber(phoneNumber);

    if (!normalized || !code) {
      return res.status(400).json({ error: 'شماره موبایل و کد الزامیه' });
    }

    await verifyOtp(normalized, code);

    const existing = await prisma.user.findUnique({ where: { phoneNumber: normalized } });
    if (existing && existing.id !== req.user.id) {
      return res.status(409).json({ error: 'این شماره قبلاً به حساب دیگه‌ای وصل شده' });
    }

    const user = await prisma.user.update({
      where: { id: req.user.id },
      data: { phoneNumber: normalized, isGuest: false },
    });

    return res.status(200).json({
      user: {
        id: user.id,
        username: user.username,
        phoneNumber: user.phoneNumber,
        isGuest: user.isGuest,
      },
    });
  } catch (err) {
    if (err instanceof OtpError) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    return next(err);
  }
}

/**
 * POST /api/auth/request-otp
 * body: { phoneNumber }
 * برای هر دو حالت ثبت‌نام و ورود استفاده می‌شه - فرقی نمی‌کنه کاربر از قبل هست یا نه
 */
async function requestOtpHandler(req, res, next) {
  try {
    const { phoneNumber } = req.body;
    const normalized = normalizeIranianPhoneNumber(phoneNumber);

    if (!normalized) {
      return res.status(400).json({ error: 'شماره موبایل نامعتبره' });
    }

    const result = await requestOtp(normalized);
    return res.status(200).json({
      message: 'کد تایید ارسال شد',
      expiresInSeconds: result.expiresInSeconds,
    });
  } catch (err) {
    if (err instanceof OtpError) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    return next(err);
  }
}

/**
 * POST /api/auth/verify-otp
 * body: { phoneNumber, code }
 * اگه کاربر با این شماره وجود نداشته باشه، خودکار ثبت‌نام می‌شه (یوزرنیم موقت می‌گیره)
 */
async function verifyOtpHandler(req, res, next) {
  try {
    const { phoneNumber, code } = req.body;
    const normalized = normalizeIranianPhoneNumber(phoneNumber);

    if (!normalized || !code) {
      return res.status(400).json({ error: 'شماره موبایل و کد الزامیه' });
    }

    await verifyOtp(normalized, code);

    let user = await prisma.user.findUnique({ where: { phoneNumber: normalized } });
    let isNewUser = false;

    if (!user) {
      const username = await generateUniqueUsername();
      user = await prisma.user.create({
        data: {
          phoneNumber: normalized,
          username,
          profile: { create: {} },
          currencyWallet: { create: { coinBalance: 500, gemBalance: 0 } },
        },
      });
      isNewUser = true;
    }

    if (user.isBanned) {
      return res.status(403).json({ error: 'این حساب مسدود شده', reason: user.banReason });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const { accessToken, refreshToken } = await issueTokenPair(user);

    return res.status(200).json({
      isNewUser,
      user: {
        id: user.id,
        username: user.username,
        phoneNumber: user.phoneNumber,
      },
      accessToken,
      refreshToken,
    });
  } catch (err) {
    if (err instanceof OtpError) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    return next(err);
  }
}

/**
 * POST /api/auth/refresh
 * body: { refreshToken }
 * توکن قدیمی رو باطل می‌کنه و یه جفت جدید صادر می‌کنه (rotation)
 */
async function refreshHandler(req, res, next) {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return res.status(400).json({ error: 'refreshToken الزامیه' });
    }

    let payload;
    try {
      payload = await verifyRefreshToken(refreshToken);
    } catch (err) {
      return res.status(401).json({ error: 'refresh token نامعتبر یا منقضی‌شده' });
    }

    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || user.isBanned) {
      return res.status(401).json({ error: 'کاربر یافت نشد یا مسدود شده' });
    }

    // rotation: توکن قبلی رو باطل کن، جفت جدید صادر کن
    await revokeRefreshToken(payload.jti);
    const tokens = await issueTokenPair(user);

    return res.status(200).json(tokens);
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/auth/logout
 * body: { refreshToken }
 * فقط refresh token رو باطل می‌کنه؛ access token تا انقضای طبیعی خودش (کوتاه) معتبر می‌مونه
 */
async function logoutHandler(req, res, next) {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return res.status(400).json({ error: 'refreshToken الزامیه' });
    }

    try {
      const decoded = jwt.decode(refreshToken);
      if (decoded && decoded.jti) {
        await revokeRefreshToken(decoded.jti);
      }
    } catch (err) {
      // اگه توکن قابل decode نبود هم مشکلی نیست، logout رو موفق برمی‌گردونیم
    }

    return res.status(200).json({ message: 'خروج با موفقیت انجام شد' });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/auth/me
 * نیازمند احراز هویت - برای تست توکن و گرفتن اطلاعات کاربر جاری
 */
async function meHandler(req, res, next) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        username: true,
        phoneNumber: true,
        isGuest: true,
        createdAt: true,
        lastLoginAt: true,
        profile: true,
        currencyWallet: true,
      },
    });

    if (!user) {
      return res.status(404).json({ error: 'کاربر یافت نشد' });
    }

    return res.status(200).json({ user });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  guestLoginHandler,
  linkPhoneHandler,
  requestOtpHandler,
  verifyOtpHandler,
  refreshHandler,
  logoutHandler,
  meHandler,
};