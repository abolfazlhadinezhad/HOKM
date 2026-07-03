// سرویس OTP: تولید کد، ذخیره در دیتابیس (مدل OtpCode)، اعتبارسنجی، و rate-limit با Redis

const prisma = require('../config/prisma');
const redis = require('../config/redis');
const { sendOtpSms } = require('./sms.service');

const OTP_LENGTH = parseInt(process.env.OTP_LENGTH || '5', 10);
const OTP_EXPIRES_IN_SECONDS = parseInt(process.env.OTP_EXPIRES_IN_SECONDS || '120', 10);
const OTP_MAX_ATTEMPTS = parseInt(process.env.OTP_MAX_ATTEMPTS || '5', 10);
const OTP_RESEND_COOLDOWN_SECONDS = parseInt(process.env.OTP_RESEND_COOLDOWN_SECONDS || '60', 10);

class OtpError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

function generateCode(length) {
  const min = 10 ** (length - 1);
  const max = 10 ** length - 1;
  return String(Math.floor(min + Math.random() * (max - min + 1)));
}

function cooldownKey(phoneNumber) {
  return `otp:cooldown:${phoneNumber}`;
}

function attemptsKey(phoneNumber) {
  return `otp:attempts:${phoneNumber}`;
}

/**
 * تولید و ارسال کد OTP جدید برای یک شماره
 * قبلش cooldown رو چک می‌کنه تا جلوی spam گرفته بشه
 */
async function requestOtp(phoneNumber) {
  const isOnCooldown = await redis.exists(cooldownKey(phoneNumber));
  if (isOnCooldown) {
    const ttl = await redis.ttl(cooldownKey(phoneNumber));
    throw new OtpError(`لطفاً ${ttl} ثانیه‌ی دیگه دوباره تلاش کن`, 429);
  }

  const code = generateCode(OTP_LENGTH);
  const expiresAt = new Date(Date.now() + OTP_EXPIRES_IN_SECONDS * 1000);

  // کدهای قبلی و استفاده‌نشده‌ی همین شماره رو باطل کن
  await prisma.otpCode.updateMany({
    where: { phoneNumber, isUsed: false },
    data: { isUsed: true },
  });

  await prisma.otpCode.create({
    data: { phoneNumber, code, expiresAt },
  });

  // ریست شمارنده‌ی تلاش‌های ناموفق برای این شماره
  await redis.del(attemptsKey(phoneNumber));

  // فعال‌سازی cooldown ارسال مجدد
  await redis.set(cooldownKey(phoneNumber), '1', 'EX', OTP_RESEND_COOLDOWN_SECONDS);

  await sendOtpSms(phoneNumber, code);

  return { expiresInSeconds: OTP_EXPIRES_IN_SECONDS };
}

/**
 * اعتبارسنجی کد OTP وارد‌شده
 * در صورت درست بودن، رکورد رو isUsed=true می‌کنه و true برمی‌گردونه
 */
async function verifyOtp(phoneNumber, code) {
  const attempts = await redis.incr(attemptsKey(phoneNumber));
  if (attempts === 1) {
    // اولین تلاش - یه انقضا براش بذار (هم‌راستا با انقضای خود کد + کمی حاشیه)
    await redis.expire(attemptsKey(phoneNumber), OTP_EXPIRES_IN_SECONDS + 30);
  }

  if (attempts > OTP_MAX_ATTEMPTS) {
    throw new OtpError('تعداد تلاش‌های مجاز تمام شد. یه کد جدید درخواست کن', 429);
  }

  const otpRecord = await prisma.otpCode.findFirst({
    where: { phoneNumber, isUsed: false },
    orderBy: { createdAt: 'desc' },
  });

  if (!otpRecord) {
    throw new OtpError('کدی برای این شماره یافت نشد. اول درخواست کد بده', 400);
  }

  if (otpRecord.expiresAt < new Date()) {
    throw new OtpError('کد منقضی شده. یه کد جدید درخواست کن', 400);
  }

  if (otpRecord.code !== code) {
    throw new OtpError('کد وارد‌شده اشتباهه', 400);
  }

  await prisma.otpCode.update({
    where: { id: otpRecord.id },
    data: { isUsed: true },
  });

  // بعد از تایید موفق، شمارنده‌ی تلاش و cooldown رو پاک کن
  await redis.del(attemptsKey(phoneNumber));
  await redis.del(cooldownKey(phoneNumber));

  return true;
}

module.exports = { requestOtp, verifyOtp, OtpError };