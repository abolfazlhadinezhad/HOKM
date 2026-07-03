// سرویس ارسال پیامک - انتزاع شده تا بشه provider واقعی (ملی‌پیامک) رو
// بدون تغییر بقیه‌ی کد جایگزین کرد. فعلاً فقط provider "console" پیاده شده.

const PROVIDER = process.env.OTP_SMS_PROVIDER || 'console';

/**
 * ارسال کد OTP به شماره موبایل
 * @param {string} phoneNumber
 * @param {string} code
 */
async function sendOtpSms(phoneNumber, code) {
  switch (PROVIDER) {
    case 'console':
      return sendViaConsole(phoneNumber, code);

    case 'melipayamak':
      // TODO: اتصال واقعی به ملی‌پیامک - وقتی MELIPAYAMAK_USERNAME/PASSWORD ست شد پیاده می‌شه
      throw new Error('اتصال ملی‌پیامک هنوز پیاده‌سازی نشده - از OTP_SMS_PROVIDER=console استفاده کن');

    default:
      throw new Error(`SMS provider ناشناخته: ${PROVIDER}`);
  }
}

function sendViaConsole(phoneNumber, code) {
  console.log('📱 [SMS MOCK] ---------------------------------');
  console.log(`   به: ${phoneNumber}`);
  console.log(`   کد تایید: ${code}`);
  console.log('   ------------------------------------------');
  return Promise.resolve({ success: true, provider: 'console' });
}

module.exports = { sendOtpSms };