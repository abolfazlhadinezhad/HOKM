// اسکریپت دستی/زمان‌بندی‌شده برای بستن فصل جاری و شروع فصل بعدی رنک (فاز ۹).
// اجرا: node scripts/rotateSeason.js [durationDays]
// مثال: node scripts/rotateSeason.js 90   → فصل جدید ۹۰ روزه می‌سازه
//
// این اسکریپت رو می‌شه به یک cron job (مثلاً هر فصل یک‌بار) وصل کرد تا خودکار
// فصل قبلی رو ببنده و یک فصل تازه با امتیاز پایه شروع کنه.

require('dotenv').config();
const rankService = require('../src/services/rank.service');
const prisma = require('../src/config/prisma');

async function main() {
  const durationDaysArg = process.argv[2];
  const durationDays = durationDaysArg ? parseInt(durationDaysArg, 10) : 90;

  if (Number.isNaN(durationDays) || durationDays <= 0) {
    console.error('❌ durationDays باید یک عدد صحیح مثبت باشه');
    process.exit(1);
  }

  console.log(`در حال بستن فصل جاری و ساخت فصل جدید (${durationDays} روزه)...`);

  const newSeason = await rankService.rotateSeason({ durationDays });

  console.log(`✅ فصل جدید ساخته شد: "${newSeason.name}" (${newSeason.id})`);
  console.log(`   شروع: ${newSeason.startDate.toISOString()}`);
  console.log(`   پایان: ${newSeason.endDate.toISOString()}`);
}

main()
  .catch((err) => {
    console.error('❌ خطا در چرخش فصل:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
