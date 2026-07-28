// تست‌های unit برای rank.service.js (فاز ۹ - سیستم رنک و امتیازدهی)
// prisma به‌طور کامل mock می‌شه؛ فرمول ELO/tier به‌صورت خالص هم جدا تست می‌شن.

jest.mock('../config/prisma', () => ({
  season: {
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    count: jest.fn(),
  },
  userRank: {
    upsert: jest.fn(),
    update: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
  },
  gameSession: {
    create: jest.fn(),
  },
  gameResult: {
    create: jest.fn(),
  },
  gameResultPlayer: {
    create: jest.fn(),
  },
  friendship: {
    findMany: jest.fn(),
  },
  $transaction: jest.fn(),
}));

const prisma = require('../config/prisma');
const rankService = require('../services/rank.service');

describe('rank.service — فرمول‌های خالص (بدون دیتابیس)', () => {
  describe('tierForElo', () => {
    test('امتیاز زیر ۱۱۰۰ برنزه', () => {
      expect(rankService.tierForElo(0)).toBe('BRONZE');
      expect(rankService.tierForElo(1099)).toBe('BRONZE');
    });

    test('مرزهای دقیق هر لیگ', () => {
      expect(rankService.tierForElo(1100)).toBe('SILVER');
      expect(rankService.tierForElo(1249)).toBe('SILVER');
      expect(rankService.tierForElo(1250)).toBe('GOLD');
      expect(rankService.tierForElo(1499)).toBe('GOLD');
      expect(rankService.tierForElo(1500)).toBe('DIAMOND');
      expect(rankService.tierForElo(1799)).toBe('DIAMOND');
      expect(rankService.tierForElo(1800)).toBe('MASTER');
      expect(rankService.tierForElo(3000)).toBe('MASTER');
    });
  });

  describe('expectedScore', () => {
    test('دو طرف با امتیاز مساوی، احتمال برد ۵۰٪ دارن', () => {
      expect(rankService.expectedScore(1000, 1000)).toBeCloseTo(0.5, 5);
    });

    test('طرف قوی‌تر احتمال برد بیشتر از ۵۰٪ داره', () => {
      expect(rankService.expectedScore(1200, 1000)).toBeGreaterThan(0.5);
      expect(rankService.expectedScore(1000, 1200)).toBeLessThan(0.5);
    });
  });

  describe('calculateEloChange', () => {
    test('برد در برابر حریف هم‌سطح، تقریباً +K/2 امتیاز می‌ده', () => {
      const change = rankService.calculateEloChange(1000, 1000, true);
      expect(change).toBe(16); // K=32, expected=0.5 → round(32*(1-0.5))=16
    });

    test('باخت در برابر حریف هم‌سطح، تقریباً -K/2 امتیاز می‌ده', () => {
      const change = rankService.calculateEloChange(1000, 1000, false);
      expect(change).toBe(-16);
    });

    test('برد در برابر حریف خیلی قوی‌تر، امتیاز بیشتری می‌ده (upset)', () => {
      const weakWinsStrong = rankService.calculateEloChange(900, 1300, true);
      const evenWin = rankService.calculateEloChange(1000, 1000, true);
      expect(weakWinsStrong).toBeGreaterThan(evenWin);
    });

    test('باخت در برابر حریف ضعیف‌تر، امتیاز بیشتری کم می‌کنه', () => {
      const strongLosesToWeak = rankService.calculateEloChange(1300, 900, false);
      expect(strongLosesToWeak).toBeLessThan(-16);
    });
  });
});

describe('rank.service — عملیات دیتابیسی (prisma mock)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    rankService.invalidateActiveSeasonCache();
  });

  describe('getActiveSeason', () => {
    test('اگه فصل فعال وجود داشته باشه همونو برمی‌گردونه', async () => {
      const existing = { id: 's1', name: 'فصل ۱', isActive: true };
      prisma.season.findFirst.mockResolvedValue(existing);

      const result = await rankService.getActiveSeason();

      expect(result).toBe(existing);
      expect(prisma.season.create).not.toHaveBeenCalled();
    });

    test('اگه هیچ فصل فعالی نبود، یکی می‌سازه', async () => {
      prisma.season.findFirst.mockResolvedValue(null);
      prisma.season.count.mockResolvedValue(0);
      const created = { id: 's-new', name: 'فصل ۱', isActive: true };
      prisma.season.create.mockResolvedValue(created);

      const result = await rankService.getActiveSeason();

      expect(prisma.season.create).toHaveBeenCalledTimes(1);
      expect(result).toBe(created);
    });
  });

  describe('getOrCreateUserRank', () => {
    test('upsert رو با کلید مرکب درست صدا می‌زنه', async () => {
      const rankRow = { id: 'r1', eloScore: 1000, tier: 'BRONZE' };
      prisma.userRank.upsert.mockResolvedValue(rankRow);

      const result = await rankService.getOrCreateUserRank({ userId: 'u1', seasonId: 's1' });

      expect(prisma.userRank.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_seasonId_gameType: { userId: 'u1', seasonId: 's1', gameType: 'HOKM' } },
        })
      );
      expect(result).toBe(rankRow);
    });
  });

  describe('applyRankedMatchResult', () => {
    function makeSeats() {
      return [
        { seat: 0, userId: 'u0', isBot: false },
        { seat: 1, userId: 'u1', isBot: false },
        { seat: 2, userId: 'u2', isBot: false },
        { seat: 3, userId: 'u3', isBot: false },
      ];
    }

    beforeEach(() => {
      prisma.season.findFirst.mockResolvedValue({ id: 'season-1', name: 'فصل ۱', isActive: true });

      // هر ۴ بازیکن با امتیاز پایه‌ی یکسان ۱۰۰۰ شروع می‌کنن
      prisma.userRank.upsert.mockImplementation(({ where }) =>
        Promise.resolve({
          id: `rank-${where.userId_seasonId_gameType.userId}`,
          userId: where.userId_seasonId_gameType.userId,
          eloScore: 1000,
          tier: 'BRONZE',
          gamesPlayed: 0,
          gamesWon: 0,
        })
      );

      prisma.userRank.update.mockImplementation(({ where, data }) =>
        Promise.resolve({
          id: where.id,
          eloScore: data.eloScore,
          tier: data.tier,
          gamesPlayed: 1,
          gamesWon: data.gamesWon?.increment ?? 0,
        })
      );

      prisma.gameSession.create.mockResolvedValue({ id: 'gs-1' });
      prisma.gameResult.create.mockResolvedValue({ id: 'gr-1' });
      prisma.gameResultPlayer.create.mockResolvedValue({ id: 'grp-1' });
    });

    test('برنده‌ها امتیاز مثبت می‌گیرن، بازنده‌ها منفی', async () => {
      const { playerResults } = await rankService.applyRankedMatchResult({
        roomId: 'room-1',
        seats: makeSeats(),
        winningTeam: 0, // seat 0 و 2
        setsWon: { 0: 7, 1: 3 },
        durationSeconds: 900,
      });

      expect(playerResults).toHaveLength(4);

      const winners = playerResults.filter((p) => p.team === 0);
      const losers = playerResults.filter((p) => p.team === 1);

      expect(winners.every((p) => p.didWin === true)).toBe(true);
      expect(winners.every((p) => p.eloChange > 0)).toBe(true);
      expect(losers.every((p) => p.didWin === false)).toBe(true);
      expect(losers.every((p) => p.eloChange < 0)).toBe(true);
    });

    test('رکورد GameSession با mode=RANKED و ۴ شرکت‌کننده ساخته می‌شه', async () => {
      await rankService.applyRankedMatchResult({
        roomId: 'room-1',
        seats: makeSeats(),
        winningTeam: 0,
        setsWon: { 0: 7, 1: 5 },
      });

      expect(prisma.gameSession.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            mode: 'RANKED',
            status: 'FINISHED',
            gameType: 'HOKM',
          }),
        })
      );
    });

    test('بازیکن ربات (isBot=true) نه امتیاز می‌گیره نه در نتیجه ثبت می‌شه', async () => {
      const seats = makeSeats();
      seats[3] = { seat: 3, userId: 'bot:xyz', isBot: true, botDifficulty: 'MEDIUM' };

      const { playerResults } = await rankService.applyRankedMatchResult({
        roomId: 'room-1',
        seats,
        winningTeam: 1,
        setsWon: { 0: 4, 1: 7 },
      });

      expect(playerResults.find((p) => p.userId === 'bot:xyz')).toBeUndefined();
      expect(playerResults).toHaveLength(3);
    });

    test('اگه هیچ بازیکن انسانی نباشه، کاری انجام نمی‌ده', async () => {
      const allBots = [
        { seat: 0, userId: 'bot:a', isBot: true },
        { seat: 1, userId: 'bot:b', isBot: true },
        { seat: 2, userId: 'bot:c', isBot: true },
        { seat: 3, userId: 'bot:d', isBot: true },
      ];

      const result = await rankService.applyRankedMatchResult({
        roomId: 'room-1',
        seats: allBots,
        winningTeam: 0,
        setsWon: { 0: 7, 1: 2 },
      });

      expect(result.playerResults).toEqual([]);
      expect(prisma.gameSession.create).not.toHaveBeenCalled();
    });

    test('gamesPlayed/gamesWon هر بازیکن افزایش پیدا می‌کنه', async () => {
      await rankService.applyRankedMatchResult({
        roomId: 'room-1',
        seats: makeSeats(),
        winningTeam: 0,
        setsWon: { 0: 7, 1: 1 },
      });

      // برای هر ۴ بازیکن update صدا زده شده با increment gamesPlayed
      expect(prisma.userRank.update).toHaveBeenCalledTimes(4);
      for (const call of prisma.userRank.update.mock.calls) {
        expect(call[0].data.gamesPlayed).toEqual({ increment: 1 });
      }
    });
  });

  describe('getGlobalLeaderboard', () => {
    test('نتایج رو مرتب و صفحه‌بندی‌شده با رتبه‌ی صحیح برمی‌گردونه', async () => {
      prisma.season.findFirst.mockResolvedValue({ id: 'season-1', name: 'فصل ۱' });
      prisma.userRank.findMany.mockResolvedValue([
        {
          userId: 'u1',
          eloScore: 1500,
          tier: 'DIAMOND',
          gamesPlayed: 10,
          gamesWon: 7,
          user: { id: 'u1', username: 'ali', profile: { displayName: 'علی', avatarUrl: null } },
        },
        {
          userId: 'u2',
          eloScore: 1400,
          tier: 'GOLD',
          gamesPlayed: 8,
          gamesWon: 3,
          user: { id: 'u2', username: 'sara', profile: null },
        },
      ]);

      const result = await rankService.getGlobalLeaderboard({ limit: 10, offset: 0 });

      expect(result.entries).toHaveLength(2);
      expect(result.entries[0]).toMatchObject({ rank: 1, userId: 'u1', eloScore: 1500 });
      expect(result.entries[1]).toMatchObject({ rank: 2, userId: 'u2', eloScore: 1400, displayName: 'sara' });
    });

    test('offset باعث می‌شه شماره‌ی رتبه از همون نقطه ادامه پیدا کنه', async () => {
      prisma.season.findFirst.mockResolvedValue({ id: 'season-1', name: 'فصل ۱' });
      prisma.userRank.findMany.mockResolvedValue([
        {
          userId: 'u51',
          eloScore: 1000,
          tier: 'BRONZE',
          gamesPlayed: 1,
          gamesWon: 0,
          user: { id: 'u51', username: 'p51', profile: null },
        },
      ]);

      const result = await rankService.getGlobalLeaderboard({ limit: 50, offset: 50 });

      expect(result.entries[0].rank).toBe(51);
    });
  });

  describe('getUserRankSummary', () => {
    test('winRate رو درست محاسبه می‌کنه', async () => {
      prisma.season.findFirst.mockResolvedValue({ id: 'season-1', name: 'فصل ۱', startDate: new Date(), endDate: new Date() });
      prisma.userRank.upsert.mockResolvedValue({
        id: 'rank-1',
        eloScore: 1200,
        tier: 'SILVER',
        gamesPlayed: 20,
        gamesWon: 15,
      });
      prisma.userRank.findUnique.mockResolvedValue({ id: 'rank-1', eloScore: 1200 });
      prisma.userRank.count.mockResolvedValue(4); // ۴ نفر امتیاز بالاتر دارن

      const summary = await rankService.getUserRankSummary({ userId: 'u1' });

      expect(summary.winRate).toBe(75);
      expect(summary.globalRank).toBe(5);
    });

    test('بازیکن بدون بازی، winRate صفر داره (بدون تقسیم بر صفر)', async () => {
      prisma.season.findFirst.mockResolvedValue({ id: 'season-1', name: 'فصل ۱', startDate: new Date(), endDate: new Date() });
      prisma.userRank.upsert.mockResolvedValue({
        id: 'rank-2',
        eloScore: 1000,
        tier: 'BRONZE',
        gamesPlayed: 0,
        gamesWon: 0,
      });
      prisma.userRank.findUnique.mockResolvedValue({ id: 'rank-2', eloScore: 1000 });
      prisma.userRank.count.mockResolvedValue(0);

      const summary = await rankService.getUserRankSummary({ userId: 'u2' });

      expect(summary.winRate).toBe(0);
    });
  });

  describe('rotateSeason', () => {
    test('فصل قبلی رو غیرفعال و فصل جدید فعال می‌سازه', async () => {
      const current = { id: 'season-old', isActive: true };
      prisma.season.findFirst.mockResolvedValue(current);

      prisma.$transaction.mockImplementation(async (fn) => {
        const tx = {
          season: {
            update: jest.fn().mockResolvedValue({ ...current, isActive: false }),
            count: jest.fn().mockResolvedValue(1),
            create: jest.fn().mockResolvedValue({ id: 'season-new', name: 'فصل ۲', isActive: true }),
          },
        };
        return fn(tx);
      });

      const result = await rankService.rotateSeason({ durationDays: 30 });

      expect(result).toMatchObject({ id: 'season-new', isActive: true });
    });
  });
});
