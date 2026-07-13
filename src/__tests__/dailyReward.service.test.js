// تست‌های unit برای dailyReward.service.js (فاز ۱۰)

jest.mock('../config/prisma', () => ({
  dailyLoginClaim: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
  },
  $transaction: jest.fn(),
}));

jest.mock('../services/wallet.service', () => ({
  credit: jest.fn(),
}));

const prisma = require('../config/prisma');
const walletService = require('../services/wallet.service');
const dailyRewardService = require('../services/dailyReward.service');

beforeEach(() => {
  jest.clearAllMocks();
});

describe('dailyReward.service — توابع خالص', () => {
  test('rewardForStreakDay مقادیر جدول رو برمی‌گردونه و بعد از روز ۷ می‌چرخه', () => {
    expect(dailyRewardService.rewardForStreakDay(1)).toBe(50);
    expect(dailyRewardService.rewardForStreakDay(7)).toBe(300);
    expect(dailyRewardService.rewardForStreakDay(8)).toBe(50); // چرخه‌ی جدید از روز ۱
    expect(dailyRewardService.rewardForStreakDay(15)).toBe(50); // روز ۱۵ = (۱۵-۱)%۷=۰ یعنی روز اول چرخه‌ی سوم
  });

  test('isConsecutiveDay فقط برای دقیقاً یک روز بعد true برمی‌گردونه', () => {
    const day1 = new Date(Date.UTC(2026, 0, 1));
    const day2 = new Date(Date.UTC(2026, 0, 2));
    const day3 = new Date(Date.UTC(2026, 0, 3));

    expect(dailyRewardService.isConsecutiveDay(day1, day2)).toBe(true);
    expect(dailyRewardService.isConsecutiveDay(day1, day3)).toBe(false); // یک روز رد شده
    expect(dailyRewardService.isConsecutiveDay(day1, day1)).toBe(false); // همون روز
  });

  test('toUtcMidnight ساعت رو صفر می‌کنه', () => {
    const withTime = new Date(Date.UTC(2026, 5, 15, 14, 30, 0));
    const midnight = dailyRewardService.toUtcMidnight(withTime);
    expect(midnight.getUTCHours()).toBe(0);
    expect(midnight.getUTCDate()).toBe(15);
  });
});

describe('dailyReward.service — claimDailyReward', () => {
  test('اولین claim کاربر: streakDay=1، جایزه‌ی روز اول', async () => {
    prisma.dailyLoginClaim.findUnique.mockResolvedValue(null); // امروز claim نشده
    prisma.dailyLoginClaim.findFirst.mockResolvedValue(null); // هیچ‌وقت claim نکرده

    prisma.$transaction.mockImplementation(async (fn) => {
      const tx = {
        dailyLoginClaim: { create: jest.fn().mockResolvedValue({ id: 'claim1' }) },
      };
      walletService.credit.mockResolvedValue({ wallet: { coinBalance: 50, gemBalance: 0 } });
      return fn(tx);
    });

    const result = await dailyRewardService.claimDailyReward({ userId: 'u1' });

    expect(result.streakDay).toBe(1);
    expect(result.rewardCoin).toBe(50);
    expect(walletService.credit).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1', currencyType: 'COIN', amount: 50, type: 'EARN_DAILY_LOGIN' }),
      expect.anything(),
    );
  });

  test('claim روز متوالی: streak رو ادامه می‌ده', async () => {
    const yesterday = dailyRewardService.toUtcMidnight(new Date(Date.now() - 24 * 60 * 60 * 1000));
    prisma.dailyLoginClaim.findUnique.mockResolvedValue(null);
    prisma.dailyLoginClaim.findFirst.mockResolvedValue({ claimDate: yesterday, streakDay: 3 });

    prisma.$transaction.mockImplementation(async (fn) => {
      const tx = { dailyLoginClaim: { create: jest.fn().mockResolvedValue({ id: 'claim2' }) } };
      walletService.credit.mockResolvedValue({ wallet: { coinBalance: 275, gemBalance: 0 } });
      return fn(tx);
    });

    const result = await dailyRewardService.claimDailyReward({ userId: 'u1' });

    expect(result.streakDay).toBe(4);
    expect(result.rewardCoin).toBe(dailyRewardService.rewardForStreakDay(4));
  });

  test('claim بعد از قطع‌شدن streak: از روز ۱ شروع می‌شه', async () => {
    const threeDaysAgo = dailyRewardService.toUtcMidnight(new Date(Date.now() - 3 * 24 * 60 * 60 * 1000));
    prisma.dailyLoginClaim.findUnique.mockResolvedValue(null);
    prisma.dailyLoginClaim.findFirst.mockResolvedValue({ claimDate: threeDaysAgo, streakDay: 5 });

    prisma.$transaction.mockImplementation(async (fn) => {
      const tx = { dailyLoginClaim: { create: jest.fn().mockResolvedValue({ id: 'claim3' }) } };
      walletService.credit.mockResolvedValue({ wallet: { coinBalance: 50, gemBalance: 0 } });
      return fn(tx);
    });

    const result = await dailyRewardService.claimDailyReward({ userId: 'u1' });
    expect(result.streakDay).toBe(1);
  });

  test('claim دوباره در همون روز: DailyRewardError با statusCode 409', async () => {
    prisma.dailyLoginClaim.findUnique.mockResolvedValue({ id: 'existing-claim' });

    await expect(dailyRewardService.claimDailyReward({ userId: 'u1' })).rejects.toMatchObject({ statusCode: 409 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('dailyReward.service — getDailyRewardStatus', () => {
  test('کاربری که امروز claim کرده: claimedToday=true', async () => {
    prisma.dailyLoginClaim.findUnique.mockResolvedValue({ streakDay: 3, rewardCoin: 100 });
    prisma.dailyLoginClaim.findFirst.mockResolvedValue({ streakDay: 3, rewardCoin: 100 });

    const status = await dailyRewardService.getDailyRewardStatus({ userId: 'u1' });
    expect(status.claimedToday).toBe(true);
    expect(status.currentStreak).toBe(3);
    expect(status.todayRewardCoin).toBe(100);
  });

  test('کاربر جدید که هیچ‌وقت claim نکرده: streak صفر، پیش‌نمایش روز ۱', async () => {
    prisma.dailyLoginClaim.findUnique.mockResolvedValue(null);
    prisma.dailyLoginClaim.findFirst.mockResolvedValue(null);

    const status = await dailyRewardService.getDailyRewardStatus({ userId: 'u1' });
    expect(status.claimedToday).toBe(false);
    expect(status.currentStreak).toBe(0);
    expect(status.nextStreakDay).toBe(1);
    expect(status.nextRewardCoin).toBe(50);
  });
});
