// تست‌های unit برای matchReward.service.js (فاز ۱۰ - پاداش سکه‌ی پایان بازی)

jest.mock('../services/wallet.service', () => ({
  credit: jest.fn(),
}));

const walletService = require('../services/wallet.service');
const matchRewardService = require('../services/matchReward.service');

beforeEach(() => {
  jest.clearAllMocks();
});

describe('matchReward.service — rewardAmountFor', () => {
  test('RANKED برد بیشتر از باخته و بیشتر از CASUAL', () => {
    expect(matchRewardService.rewardAmountFor('RANKED', true)).toBe(40);
    expect(matchRewardService.rewardAmountFor('RANKED', false)).toBe(15);
    expect(matchRewardService.rewardAmountFor('RANKED', true)).toBeGreaterThan(
      matchRewardService.rewardAmountFor('CASUAL', true),
    );
  });

  test('AI کمترین پاداش رو داره (جلوگیری از farm کردن)', () => {
    expect(matchRewardService.rewardAmountFor('AI', true)).toBeLessThan(
      matchRewardService.rewardAmountFor('CASUAL', true),
    );
  });

  test('mode ناشناخته به CASUAL fallback می‌کنه', () => {
    expect(matchRewardService.rewardAmountFor('SOME_UNKNOWN_MODE', true)).toBe(
      matchRewardService.rewardAmountFor('CASUAL', true),
    );
  });
});

describe('matchReward.service — awardMatchRewards', () => {
  const seats = [
    { seat: 0, userId: 'u1', isBot: false },
    { seat: 1, userId: 'u2', isBot: false },
    { seat: 2, userId: 'u3', isBot: false },
    { seat: 3, userId: 'u4', isBot: false },
  ];

  test('تیم ۰ برنده: seat های ۰ و ۲ پاداش برد، ۱ و ۳ پاداش باخت می‌گیرن', async () => {
    walletService.credit.mockImplementation(async ({ amount }) => ({ wallet: { coinBalance: amount } }));

    const results = await matchRewardService.awardMatchRewards({
      roomId: 'room1', mode: 'CASUAL', seats, winningTeam: 0,
    });

    expect(results).toHaveLength(4);
    expect(results.find((r) => r.userId === 'u1').coinAwarded).toBe(25); // برد CASUAL
    expect(results.find((r) => r.userId === 'u2').coinAwarded).toBe(10); // باخت CASUAL
    expect(results.find((r) => r.userId === 'u3').coinAwarded).toBe(25);
    expect(results.find((r) => r.userId === 'u4').coinAwarded).toBe(10);
  });

  test('صندلی ربات (isBot=true) پاداش نمی‌گیره', async () => {
    const seatsWithBot = [
      { seat: 0, userId: 'u1', isBot: false },
      { seat: 1, userId: 'bot:xyz', isBot: true },
      { seat: 2, userId: 'u3', isBot: false },
      { seat: 3, userId: 'bot:abc', isBot: true },
    ];
    walletService.credit.mockResolvedValue({ wallet: { coinBalance: 100 } });

    const results = await matchRewardService.awardMatchRewards({
      roomId: 'room1', mode: 'AI', seats: seatsWithBot, winningTeam: 0,
    });

    expect(results).toHaveLength(2);
    expect(results.map((r) => r.userId)).toEqual(['u1', 'u3']);
    expect(walletService.credit).toHaveBeenCalledTimes(2);
  });

  test('abandonedSeat مستثنا می‌شه (حتی اگه تیمش برنده حساب بشه)', async () => {
    walletService.credit.mockResolvedValue({ wallet: { coinBalance: 100 } });

    const results = await matchRewardService.awardMatchRewards({
      roomId: 'room1', mode: 'RANKED', seats, winningTeam: 0, abandonedSeat: 0,
    });

    expect(results.map((r) => r.userId)).not.toContain('u1');
    expect(results).toHaveLength(3);
  });

  test('خطای credit برای یک بازیکن مانع پردازش بقیه نمی‌شه', async () => {
    walletService.credit
      .mockRejectedValueOnce(new Error('DB down'))
      .mockResolvedValue({ wallet: { coinBalance: 50 } });

    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const results = await matchRewardService.awardMatchRewards({
      roomId: 'room1', mode: 'CASUAL', seats, winningTeam: 0,
    });

    expect(results).toHaveLength(3); // فقط ۳ تا موفق شدن، یکی خطا داد و رد شد
    consoleSpy.mockRestore();
  });
});
