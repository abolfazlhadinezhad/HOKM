// سرویس جایزه‌ی روزانه‌ی لاگین - فاز ۱۰
// هر کاربر یک‌بار در روز (به‌وقت UTC) می‌تونه جایزه‌ی سکه بگیره. جایزه‌ها بر
// اساس streak (تعداد روزهای متوالی claim کردن) افزایش پیدا می‌کنن؛ اگه یک روز
// رو از دست بده، streak از نو از روز ۱ شروع می‌شه.

const prisma = require('../config/prisma');
const walletService = require('./wallet.service');

class DailyRewardError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'DailyRewardError';
    this.statusCode = statusCode;
  }
}

// جایزه‌ی سکه به‌ازای هر روز streak (index صفر = روز ۱). بعد از روز ۷ (index ۶)،
// چرخه دوباره از روز ۱ تکرار می‌شه (streak ماژول ۷ می‌گیره) - یعنی هفته‌ی بعد
// دوباره از پاداش کوچیک شروع می‌شه، نه این‌که برای همیشه در بالاترین سطح بمونه.
const STREAK_REWARDS_COIN = [50, 75, 100, 125, 150, 200, 300];

function rewardForStreakDay(streakDay) {
  const index = (streakDay - 1) % STREAK_REWARDS_COIN.length;
  return STREAK_REWARDS_COIN[index];
}

/**
 * تاریخ رو به نیمه‌شب UTC همون روز گرد می‌کنه - برای مقایسه‌ی "همون روزه یا نه"
 * مستقل از ساعت دقیق درخواست.
 */
function toUtcMidnight(date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function isConsecutiveDay(previousUtcMidnight, currentUtcMidnight) {
  const oneDayMs = 24 * 60 * 60 * 1000;
  return currentUtcMidnight.getTime() - previousUtcMidnight.getTime() === oneDayMs;
}

/**
 * وضعیت جایزه‌ی روزانه‌ی کاربر رو برمی‌گردونه: آیا امروز claim کرده، streak
 * فعلیش، و جایزه‌ی روز بعدی (برای نمایش پیش‌نمایش در UI بدون claim کردن).
 */
async function getDailyRewardStatus({ userId }) {
  const todayUtc = toUtcMidnight(new Date());

  const [todayClaim, lastClaim] = await Promise.all([
    prisma.dailyLoginClaim.findUnique({
      where: { userId_claimDate: { userId, claimDate: todayUtc } },
    }),
    prisma.dailyLoginClaim.findFirst({
      where: { userId },
      orderBy: { claimDate: 'desc' },
    }),
  ]);

  const currentStreak = todayClaim
    ? todayClaim.streakDay
    : lastClaim && isConsecutiveDay(new Date(lastClaim.claimDate), todayUtc)
      ? lastClaim.streakDay // امروز هنوز claim نشده، ولی اگه claim کنه streak ادامه پیدا می‌کنه
      : 0;

  const nextStreakDay = todayClaim ? todayClaim.streakDay : currentStreak + 1;

  return {
    claimedToday: !!todayClaim,
    currentStreak: todayClaim ? todayClaim.streakDay : currentStreak,
    nextRewardCoin: rewardForStreakDay(nextStreakDay),
    nextStreakDay,
    todayRewardCoin: todayClaim ? todayClaim.rewardCoin : null,
  };
}

/**
 * جایزه‌ی امروز رو برای کاربر claim می‌کنه. اگه امروز از قبل claim شده باشه،
 * خطا می‌ده (409 Conflict) - هر کاربر فقط یک‌بار در روز می‌تونه جایزه بگیره.
 *
 * @returns {Promise<{rewardCoin:number, streakDay:number, wallet:object}>}
 */
async function claimDailyReward({ userId }) {
  const todayUtc = toUtcMidnight(new Date());

  const existingClaim = await prisma.dailyLoginClaim.findUnique({
    where: { userId_claimDate: { userId, claimDate: todayUtc } },
  });
  if (existingClaim) {
    throw new DailyRewardError('جایزه‌ی امروز قبلاً دریافت شده', 409);
  }

  const lastClaim = await prisma.dailyLoginClaim.findFirst({
    where: { userId },
    orderBy: { claimDate: 'desc' },
  });

  const streakDay = lastClaim && isConsecutiveDay(new Date(lastClaim.claimDate), todayUtc)
    ? lastClaim.streakDay + 1
    : 1; // streak قطع شده (یا اولین بارشه) - از روز ۱ شروع می‌شه

  const rewardCoin = rewardForStreakDay(streakDay);

  // ثبت claim و واریز سکه باید با هم اتمی باشن - یا هر دو انجام بشن یا هیچ‌کدوم،
  // وگرنه ممکنه کاربر claim ثبت‌شده داشته باشه ولی سکه نگرفته باشه (یا برعکس).
  const result = await prisma.$transaction(async (tx) => {
    const claim = await tx.dailyLoginClaim.create({
      data: { userId, claimDate: todayUtc, streakDay, rewardCoin },
    });

    const { wallet } = await walletService.credit(
      {
        userId,
        currencyType: 'COIN',
        amount: rewardCoin,
        type: 'EARN_DAILY_LOGIN',
        metadata: { streakDay, claimDate: todayUtc.toISOString() },
      },
      tx,
    );

    return { claim, wallet };
  });

  return {
    rewardCoin,
    streakDay,
    coinBalance: result.wallet.coinBalance,
    gemBalance: result.wallet.gemBalance,
  };
}

module.exports = {
  DailyRewardError,
  STREAK_REWARDS_COIN,
  rewardForStreakDay,
  toUtcMidnight,
  isConsecutiveDay,
  getDailyRewardStatus,
  claimDailyReward,
};
