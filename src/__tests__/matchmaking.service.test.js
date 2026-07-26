// تست‌های unit برای matchmaking.service.js (فاز تکمیلی: صف matchmaking خودکار
// برای CASUAL و RANKED). از یک FakeRedis واقع‌گرایانه به‌جای Redis واقعی استفاده
// می‌کنیم، و room.service.createRoomInternal + rank.service.getUserRankSummary mock می‌شن.

const FakeRedis = require('./helpers/fakeRedis');

const mockFakeRedisInstance = new FakeRedis();
jest.mock('../config/redis', () => mockFakeRedisInstance);

jest.mock('../services/room.service', () => ({
  createRoomInternal: jest.fn(async ({ mode, seatAssignments }) => ({
    id: `room-${Math.random().toString(36).slice(2, 8)}`,
    mode,
    inviteCode: null,
    status: 'WAITING',
    seats: seatAssignments.map((a, i) => ({ seat: i, userId: a.userId, displayName: a.displayName, isBot: false })),
    game: null,
  })),
}));

jest.mock('../services/rank.service', () => ({
  getUserRankSummary: jest.fn(),
}));

const roomService = require('../services/room.service');
const rankService = require('../services/rank.service');
const matchmakingService = require('../services/matchmaking.service');

beforeEach(() => {
  mockFakeRedisInstance.__reset();
  jest.clearAllMocks();
});

describe('matchmaking.service — صف CASUAL (FIFO)', () => {
  test('کمتر از ۴ نفر: هیچ matchی تشکیل نمی‌شه', async () => {
    await matchmakingService.joinCasualQueue({ userId: 'u1', displayName: 'یک' });
    await matchmakingService.joinCasualQueue({ userId: 'u2', displayName: 'دو' });

    const match = await matchmakingService.tryFormCasualMatch();
    expect(match).toBeNull();
    expect(roomService.createRoomInternal).not.toHaveBeenCalled();
  });

  test('دقیقاً ۴ نفر: یک room CASUAL با هر ۴ نفر ساخته می‌شه و صف خالی می‌مونه', async () => {
    for (const id of ['u1', 'u2', 'u3', 'u4']) {
      await matchmakingService.joinCasualQueue({ userId: id, displayName: id });
    }

    const match = await matchmakingService.tryFormCasualMatch();
    expect(match).not.toBeNull();
    expect(match.userIds).toEqual(['u1', 'u2', 'u3', 'u4']); // ترتیب FIFO حفظ می‌شه
    expect(roomService.createRoomInternal).toHaveBeenCalledWith({
      mode: 'CASUAL',
      seatAssignments: [
        { userId: 'u1', displayName: 'u1' },
        { userId: 'u2', displayName: 'u2' },
        { userId: 'u3', displayName: 'u3' },
        { userId: 'u4', displayName: 'u4' },
      ],
    });

    const remaining = await matchmakingService.tryFormCasualMatch();
    expect(remaining).toBeNull();
  });

  test('۵ نفر تو صف: اولین ۴ نفر match می‌شن، نفر پنجم تو صف می‌مونه', async () => {
    for (const id of ['u1', 'u2', 'u3', 'u4', 'u5']) {
      await matchmakingService.joinCasualQueue({ userId: id });
    }

    const match = await matchmakingService.tryFormCasualMatch();
    expect(match.userIds).toEqual(['u1', 'u2', 'u3', 'u4']);

    const status = await matchmakingService.getQueueStatus({ userId: 'u5', queueType: 'CASUAL' });
    expect(status).not.toBeNull();
    expect(status.position).toBe(1);
    expect(status.totalQueued).toBe(1);
  });

  test('join دوباره‌ی همون کاربر idempotent هست (دو بار تو صف قرار نمی‌گیره)', async () => {
    const first = await matchmakingService.joinCasualQueue({ userId: 'u1' });
    const second = await matchmakingService.joinCasualQueue({ userId: 'u1' });
    expect(first.alreadyQueued).toBe(false);
    expect(second.alreadyQueued).toBe(true);

    const status = await matchmakingService.getQueueStatus({ userId: 'u1', queueType: 'CASUAL' });
    expect(status.totalQueued).toBe(1);
  });

  test('leaveCasualQueue کاربر رو کامل از صف حذف می‌کنه', async () => {
    await matchmakingService.joinCasualQueue({ userId: 'u1' });
    await matchmakingService.leaveCasualQueue({ userId: 'u1' });

    const status = await matchmakingService.getQueueStatus({ userId: 'u1', queueType: 'CASUAL' });
    expect(status).toBeNull();
  });

  // رگرسیون: باگی که باعث می‌شد یک بازیکن با دو صندلی وارد همون room بشه.
  // ریشه‌ش race بین «چک صف» و «نوشتن تو صف» تو joinCasualQueue بود؛ دو
  // فراخوانی هم‌زمان (دوبار کلیک روی دکمه‌ی جست‌وجو، یا یک event تکراری از
  // کلاینت) هر دو چک رو رد می‌کردن و userId دوبار push می‌شد.
  test('دو تا join_queue هم‌زمان برای یک userId: فقط یک‌بار وارد صف می‌شه (نه دوبار)', async () => {
    const [first, second] = await Promise.all([
      matchmakingService.joinCasualQueue({ userId: 'u1', displayName: 'یک' }),
      matchmakingService.joinCasualQueue({ userId: 'u1', displayName: 'یک' }),
    ]);

    // دقیقاً یکی از این دو تا باید موفق بشه (alreadyQueued: false) و اون
    // یکی باید ببینه از قبل تو صفه.
    const results = [first.alreadyQueued, second.alreadyQueued].sort();
    expect(results).toEqual([false, true]);

    const status = await matchmakingService.getQueueStatus({ userId: 'u1', queueType: 'CASUAL' });
    expect(status.totalQueued).toBe(1); // نه ۲

    await matchmakingService.joinCasualQueue({ userId: 'u2' });
    await matchmakingService.joinCasualQueue({ userId: 'u3' });
    await matchmakingService.joinCasualQueue({ userId: 'u4' });

    const match = await matchmakingService.tryFormCasualMatch();
    // هر ۴ صندلی باید ۴ نفر متفاوت باشن - u1 نباید دو صندلی گرفته باشه.
    expect(new Set(match.userIds).size).toBe(4);
  });

  // رگرسیون محافظتی: حتی اگه (مثلاً از قبل فیکس شدن باگ بالا، یا هر دلیل
  // دیگه) یک userId به‌طور خام دوبار تو لیست Redis باشه، tryFormCasualMatch
  // نباید یک room با دو صندلی برای همون نفر بسازه.
  test('اگه یک userId به‌هر دلیلی دوبار تو لیست خام صف باشه، match هیچ‌وقت با تکراری ساخته نمی‌شه', async () => {
    const fakeRedis = require('../config/redis');
    // شبیه‌سازی یک state خراب: u1 با دستکاری مستقیم دوبار push شده (نه از
    // طریق joinCasualQueue، که الان دیگه جلوشو می‌گیره).
    await fakeRedis.rpush(matchmakingService.CASUAL_QUEUE_KEY, 'u1');
    await fakeRedis.hset(matchmakingService.CASUAL_QUEUE_META_KEY, 'u1', JSON.stringify({ displayName: 'یک', joinedAt: Date.now() }));
    await fakeRedis.rpush(matchmakingService.CASUAL_QUEUE_KEY, 'u1'); // تکراریِ خام
    await matchmakingService.joinCasualQueue({ userId: 'u2' });
    await matchmakingService.joinCasualQueue({ userId: 'u3' });
    await matchmakingService.joinCasualQueue({ userId: 'u4' });
    await matchmakingService.joinCasualQueue({ userId: 'u5' });

    const match = await matchmakingService.tryFormCasualMatch();
    expect(match).not.toBeNull();
    expect(new Set(match.userIds).size).toBe(match.userIds.length); // بدون تکراری
    expect(match.userIds).not.toContain(undefined);
  });
});

describe('matchmaking.service — صف RANKED (بر اساس ELO)', () => {
  beforeEach(() => {
    rankService.getUserRankSummary.mockImplementation(async ({ userId }) => {
      const eloMap = { u1: 1000, u2: 1050, u3: 980, u4: 1500, u5: 1020 };
      return { eloScore: eloMap[userId] ?? 1000 };
    });
  });

  test('کمتر از ۴ نفر: هیچ matchی تشکیل نمی‌شه', async () => {
    await matchmakingService.joinRankedQueue({ userId: 'u1' });
    await matchmakingService.joinRankedQueue({ userId: 'u2' });

    const match = await matchmakingService.tryFormRankedMatch();
    expect(match).toBeNull();
  });

  test('۴ نفر با ELO نزدیک به هم (تو پنجره‌ی اولیه): با موفقیت جفت می‌شن', async () => {
    // u1=1000, u2=1050, u3=980, u5=1020 - همه در بازه‌ی پنجره‌ی اولیه (۱۰۰) نسبت به هم
    for (const id of ['u1', 'u2', 'u3', 'u5']) {
      await matchmakingService.joinRankedQueue({ userId: id });
    }

    const match = await matchmakingService.tryFormRankedMatch();
    expect(match).not.toBeNull();
    expect(match.userIds.sort()).toEqual(['u1', 'u2', 'u3', 'u5'].sort());
    expect(roomService.createRoomInternal).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'RANKED' }),
    );
  });

  test('بازیکن با ELO خیلی متفاوت (پنجره‌ی اولیه) جفت نمی‌شه', async () => {
    // u4=1500 خیلی دوره از بقیه (که حدود ۱۰۰۰ هستن) - نباید بلافاصله جفت بشه
    for (const id of ['u1', 'u2', 'u3', 'u4']) {
      await matchmakingService.joinRankedQueue({ userId: id });
    }

    const match = await matchmakingService.tryFormRankedMatch();
    // u1,u2,u3 نزدیک هم هستن ولی برای تشکیل گروه ۴نفره باید یک نفر چهارم هم باشه؛
    // تنها گزینه‌ی چهارم (u4) خیلی دوره، پس هیچ matchی نباید تشکیل بشه.
    expect(match).toBeNull();
  });

  test('پنجره‌ی ELO با گذشت زمان انتظار بزرگ‌تر می‌شه', () => {
    const windowAt0s = matchmakingService.eloWindowForWaitSeconds(0);
    const windowAt30s = matchmakingService.eloWindowForWaitSeconds(30);
    const windowAt1000s = matchmakingService.eloWindowForWaitSeconds(1000);

    expect(windowAt0s).toBe(100);
    expect(windowAt30s).toBeGreaterThan(windowAt0s);
    expect(windowAt1000s).toBeLessThanOrEqual(1000); // سقف رعایت می‌شه
  });

  test('leaveRankedQueue کاربر رو از sorted set و متادیتا حذف می‌کنه', async () => {
    await matchmakingService.joinRankedQueue({ userId: 'u1' });
    await matchmakingService.leaveRankedQueue({ userId: 'u1' });

    const status = await matchmakingService.getQueueStatus({ userId: 'u1', queueType: 'RANKED' });
    expect(status).toBeNull();
  });

  test('getQueueStatus برای RANKED شامل eloScore و موقعیت صف هست', async () => {
    for (const id of ['u3', 'u1', 'u2']) {
      await matchmakingService.joinRankedQueue({ userId: id });
    }
    const status = await matchmakingService.getQueueStatus({ userId: 'u1', queueType: 'RANKED' });
    expect(status.eloScore).toBe(1000);
    expect(status.totalQueued).toBe(3);
    expect(typeof status.waitSeconds).toBe('number');
  });
});

describe('matchmaking.service — leaveAllQueues (پاکسازی موقع قطع اتصال)', () => {
  test('کاربر رو از هر دو صف (CASUAL و RANKED) خارج می‌کنه، حتی اگه فقط تو یکی بوده', async () => {
    rankService.getUserRankSummary.mockResolvedValue({ eloScore: 1000 });
    await matchmakingService.joinCasualQueue({ userId: 'u1' });

    await matchmakingService.leaveAllQueues({ userId: 'u1' });

    const casualStatus = await matchmakingService.getQueueStatus({ userId: 'u1', queueType: 'CASUAL' });
    const rankedStatus = await matchmakingService.getQueueStatus({ userId: 'u1', queueType: 'RANKED' });
    expect(casualStatus).toBeNull();
    expect(rankedStatus).toBeNull();
  });
});