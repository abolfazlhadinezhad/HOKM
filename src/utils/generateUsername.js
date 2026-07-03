// تولید یوزرنیم موقت یکتا برای کاربر تازه‌ثبت‌نام‌شده (بعداً از پروفایل قابل تغییره)

const prisma = require('../config/prisma');

async function generateUniqueUsername() {
  // تلاش چندباره برای جلوگیری از تصادم (بسیار بعیده ولی احتیاط)
  for (let i = 0; i < 5; i += 1) {
    const suffix = Math.floor(100000 + Math.random() * 900000); // ۶ رقمی
    const candidate = `player_${suffix}`;

    // eslint-disable-next-line no-await-in-loop
    const existing = await prisma.user.findUnique({ where: { username: candidate } });
    if (!existing) return candidate;
  }

  throw new Error('ساخت یوزرنیم یکتا ناموفق بود، دوباره تلاش کن');
}

module.exports = { generateUniqueUsername };