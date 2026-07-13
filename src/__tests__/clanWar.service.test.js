// تست‌های unit برای clanWar.service.js (فاز ۱۱ - نسخه‌ی ساده‌ی Clan Wars)

jest.mock('../config/prisma', () => ({
  clanMember: {
    findMany: jest.fn(),
  },
  clanWeeklyScore: {
    upsert: jest.fn(),
    findMany: jest.fn(),
    findUnique: jest.fn(),
  },
}));

const prisma = require('../config/prisma');
const clanWarService = require('../services/clanWar.service');

beforeEach(() => {
  jest.clearAllMocks();
});

describe('clanWar.service — getCurrentWeekStart', () => {
  test('یک چهارشنبه UTC رو به شنبه‌ی همون هفته (قبل‌تر) گرد می‌کنه', () => {
    // ۲۰۲۶-۰۷-۱۵ چهارشنبه‌ست؛ شنبه‌ی ماقبلش ۲۰۲۶-۰۷-۱۱ هست
    const wednesday = new Date('2026-07-15T10:30:00.000Z');
    const weekStart = clanWarService.getCurrentWeekStart(wednesday);

    expect(weekStart.toISOString()).toBe('2026-07-11T00:00:00.000Z');
  });

  test('خودِ شنبه (نیمه‌شب یا هر ساعتی از همون روز) به همون شنبه گرد می‌شه', () => {
    const saturdayNoon = new Date('2026-07-11T14:00:00.000Z');
    const weekStart = clanWarService.getCurrentWeekStart(saturdayNoon);
    expect(weekStart.toISOString()).toBe('2026-07-11T00:00:00.000Z');
  });

  test('یکشنبه به شنبه‌ی یک روز قبلش گرد می‌شه', () => {
    const sunday = new Date('2026-07-12T05:00:00.000Z');
    const weekStart = clanWarService.getCurrentWeekStart(sunday);
    expect(weekStart.toISOString()).toBe('2026-07-11T00:00:00.000Z');
  });
});

describe('clanWar.service — awardWinToClans', () => {
  const seats = [
    { seat: 0, userId: 'u0', isBot: false },
    { seat: 1, userId: 'u1', isBot: false },
    { seat: 2, userId: 'u2', isBot: false },
    { seat: 3, userId: 'u3', isBot: false },
  ];

  test('mode=AI هیچ امتیازی نمی‌ده و اصلاً کوئری نمی‌زنه', async () => {
    const result = await clanWarService.awardWinToClans({ seats, winningTeam: 0, mode: 'AI' });
    expect(result).toEqual([]);
    expect(prisma.clanMember.findMany).not.toHaveBeenCalled();
  });

  test('هیچ‌کدوم از برنده‌ها عضو کلن نیستن: آرایه‌ی خالی', async () => {
    prisma.clanMember.findMany.mockResolvedValue([]);
    const result = await clanWarService.awardWinToClans({ seats, winningTeam: 0, mode: 'CASUAL' });
    expect(result).toEqual([]);
  });

  test('bot ها از محاسبه‌ی برنده‌ها حذف می‌شن', async () => {
    const seatsWithBot = [
      { seat: 0, userId: 'bot:1', isBot: true },
      { seat: 1, userId: 'u1', isBot: false },
      { seat: 2, userId: 'u2', isBot: false },
      { seat: 3, userId: 'u3', isBot: false },
    ];
    prisma.clanMember.findMany.mockResolvedValue([]);

    await clanWarService.awardWinToClans({ seats: seatsWithBot, winningTeam: 0, mode: 'CASUAL' });

    // تیم برنده = 0 یعنی seat های زوج (0 و 2)؛ seat 0 بات هست و حذف می‌شه،
    // فقط seat 2 (u2) باقی می‌مونه.
    expect(prisma.clanMember.findMany).toHaveBeenCalledWith({
      where: { userId: { in: ['u2'] } },
      include: { clan: { select: { id: true, name: true } } },
    });
  });

  test('یک برنده عضو کلن: امتیاز RANKED (۱۵) به کلنش اضافه می‌شه', async () => {
    // تیم برنده = 0 -> seat 0 و seat 2 (seat % 2 === 0)
    prisma.clanMember.findMany.mockResolvedValue([
      { userId: 'u0', clanId: 'clanA', clan: { id: 'clanA', name: 'کلن آ' } },
    ]);
    prisma.clanWeeklyScore.upsert.mockResolvedValue({ id: 'cw1', clanId: 'clanA', score: 15 });

    const result = await clanWarService.awardWinToClans({ seats, winningTeam: 0, mode: 'RANKED' });

    expect(prisma.clanWeeklyScore.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { clanId_weekStart: { clanId: 'clanA', weekStart: expect.any(Date) } },
        update: { score: { increment: 15 } },
        create: expect.objectContaining({ clanId: 'clanA', score: 15 }),
      }),
    );
    expect(result).toEqual([{ clanId: 'clanA', clanName: 'کلن آ', scoreAdded: 15, newScore: 15 }]);
  });

  test('دو برنده از یک کلن مشترک: امتیاز کلن دوبار (جمع) اضافه می‌شه', async () => {
    // تیم برنده = 0 -> seat 0 و seat 2
    prisma.clanMember.findMany.mockResolvedValue([
      { userId: 'u0', clanId: 'clanA', clan: { id: 'clanA', name: 'کلن آ' } },
      { userId: 'u2', clanId: 'clanA', clan: { id: 'clanA', name: 'کلن آ' } },
    ]);
    prisma.clanWeeklyScore.upsert.mockResolvedValue({ id: 'cw1', clanId: 'clanA', score: 20 });

    const result = await clanWarService.awardWinToClans({ seats, winningTeam: 0, mode: 'CASUAL' });

    // یک upsert واحد با مجموع امتیاز (10+10=20) - نه دو upsert جدا
    expect(prisma.clanWeeklyScore.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.clanWeeklyScore.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { score: { increment: 20 } } }),
    );
    expect(result[0].scoreAdded).toBe(20);
  });

  test('برندگان از دو کلن متفاوت: دو upsert جدا انجام می‌شه', async () => {
    prisma.clanMember.findMany.mockResolvedValue([
      { userId: 'u0', clanId: 'clanA', clan: { id: 'clanA', name: 'کلن آ' } },
      { userId: 'u2', clanId: 'clanB', clan: { id: 'clanB', name: 'کلن ب' } },
    ]);
    prisma.clanWeeklyScore.upsert
      .mockResolvedValueOnce({ clanId: 'clanA', score: 10 })
      .mockResolvedValueOnce({ clanId: 'clanB', score: 10 });

    const result = await clanWarService.awardWinToClans({ seats, winningTeam: 0, mode: 'CASUAL' });

    expect(prisma.clanWeeklyScore.upsert).toHaveBeenCalledTimes(2);
    expect(result).toHaveLength(2);
  });

  test('تیم بازنده (userId های عضو کلن ولی تو تیم بازنده) امتیاز نمی‌گیرن', async () => {
    // برنده تیم 0 (seat 0, 2) - اعضای کلن مربوط به seat 1 و 3 (تیم بازنده) هستن
    prisma.clanMember.findMany.mockResolvedValue([]); // چون winningSeats فیلترشده فقط seat 0/2 رو شامل می‌شه

    await clanWarService.awardWinToClans({ seats, winningTeam: 0, mode: 'CASUAL' });

    expect(prisma.clanMember.findMany).toHaveBeenCalledWith({
      where: { userId: { in: ['u0', 'u2'] } },
      include: { clan: { select: { id: true, name: true } } },
    });
  });
});

describe('clanWar.service — getWeeklyLeaderboard', () => {
  test('لیست کلن‌ها با rank ترتیبی (بر اساس امتیاز نزولی از دیتابیس) برمی‌گرده', async () => {
    prisma.clanWeeklyScore.findMany.mockResolvedValue([
      { clanId: 'clanA', score: 100, clan: { id: 'clanA', name: 'کلن آ', tag: 'A', avatarUrl: null } },
      { clanId: 'clanB', score: 80, clan: { id: 'clanB', name: 'کلن ب', tag: 'B', avatarUrl: null } },
    ]);

    const result = await clanWarService.getWeeklyLeaderboard();

    expect(result.entries[0]).toMatchObject({ rank: 1, clanId: 'clanA', score: 100 });
    expect(result.entries[1]).toMatchObject({ rank: 2, clanId: 'clanB', score: 80 });
  });
});

describe('clanWar.service — getClanWeeklyScore', () => {
  test('رکورد ناموجود: امتیاز صفر برمی‌گرده', async () => {
    prisma.clanWeeklyScore.findUnique.mockResolvedValue(null);
    const result = await clanWarService.getClanWeeklyScore({ clanId: 'clanA' });
    expect(result.score).toBe(0);
  });

  test('رکورد موجود: همون امتیاز برمی‌گرده', async () => {
    prisma.clanWeeklyScore.findUnique.mockResolvedValue({ score: 55 });
    const result = await clanWarService.getClanWeeklyScore({ clanId: 'clanA' });
    expect(result.score).toBe(55);
  });
});
