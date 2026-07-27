// تست‌های رگرسیون برای race condition هایی که بین چند عملیات هم‌زمان روی
// همون room پیش می‌اومدن (پیوستن هم‌زمان به یک room با کد دعوت، رها شدن
// هم‌زمان دو بازیکن از دو تیم مختلف تو یک بازی RANKED، شروع دوباره‌ی یک
// بازی از قبل شروع‌شده، و - جدیدترین مورد - حرکت خودکار ربات هم‌زمان با
// جایگزینی یک بازیکن غایب). برخلاف room.service.test.js که gameState.repository
// رو کامل mock می‌کنه، اینجا از یک FakeRedis واقع‌گرایانه استفاده می‌کنیم و
// gameState.repository/room.service واقعی اجرا می‌شن - چون خودِ باگ فقط با
// شبیه‌سازی واقعیِ «دو تا read-modify-write هم‌زمان روی یک کلید Redis» قابل
// دیدنه، نه با mock کردن getRoom/saveRoom.

const FakeRedis = require('./helpers/fakeRedis');

const mockFakeRedisInstance = new FakeRedis();
jest.mock('../config/redis', () => mockFakeRedisInstance);

// سرویس‌های اجتماعی/پرداخت که socketHandler.js (غیرمستقیم، برای رویدادهای
// دیگه‌اش) بهشون وابسته‌ست ولی هیچ‌ربطی به سناریوی ربات/غیبت این فایل ندارن -
// mock می‌شن تا این تست بدون نیاز به Prisma واقعی اجرا بشه (دقیقاً همون
// الگوی socketHandler.playerAbsence.test.js).
jest.mock('../services/friend.service', () => ({
  sendFriendRequest: jest.fn(),
  respondToFriendRequest: jest.fn(),
  areFriends: jest.fn(),
}));
jest.mock('../services/clan.service', () => ({
  getClanDetails: jest.fn(),
  getMyClan: jest.fn(),
}));
jest.mock('../services/clanWar.service', () => ({
  awardWinToClans: jest.fn().mockResolvedValue([]),
}));
jest.mock('../services/chat.service', () => ({
  sendDirectMessage: jest.fn(),
  sendClanMessage: jest.fn(),
  sendGameMessage: jest.fn(),
}));
jest.mock('../services/invite.service', () => ({
  inviteFriendToRoom: jest.fn(),
}));
jest.mock('../services/rank.service', () => ({
  applyRankedMatchResult: jest.fn(),
}));
jest.mock('../services/matchReward.service', () => ({
  awardMatchRewards: jest.fn().mockResolvedValue([]),
}));
jest.mock('../services/matchmaking.service', () => ({
  tryFormCasualMatch: jest.fn().mockResolvedValue(null),
  tryFormRankedMatch: jest.fn().mockResolvedValue(null),
  joinCasualQueue: jest.fn().mockResolvedValue({}),
  joinRankedQueue: jest.fn().mockResolvedValue({}),
  leaveCasualQueue: jest.fn().mockResolvedValue(undefined),
  leaveRankedQueue: jest.fn().mockResolvedValue(undefined),
  leaveAllQueues: jest.fn().mockResolvedValue(undefined),
  getQueueStatus: jest.fn().mockResolvedValue({}),
}));

const roomService = require('../services/room.service');
const { getRoom } = require('../services/gameState.repository');
const { HokmMatchEngine } = require('../game/hokm');
const { scheduleBotTurnsIfNeeded } = require('../sockets/botRunner');
const roomManager = require('../sockets/roomManager');
const handleSocket = require('../sockets/socketHandler');

beforeEach(() => {
  mockFakeRedisInstance.__reset();
});

describe('room.service — race condition های concurrency روی یک room', () => {
  test('سه نفر هم‌زمان با یک کد دعوت به یک room PRIVATE می‌پیوندن: هیچ‌کس گم نمی‌شه', async () => {
    const room = await roomService.createRoom({
      creatorUserId: 'host',
      creatorDisplayName: 'میزبان',
      mode: 'PRIVATE',
    });

    const results = await Promise.all([
      roomService.joinRoomByInviteCode({ inviteCode: room.inviteCode, userId: 'u2', displayName: 'دو' }),
      roomService.joinRoomByInviteCode({ inviteCode: room.inviteCode, userId: 'u3', displayName: 'سه' }),
      roomService.joinRoomByInviteCode({ inviteCode: room.inviteCode, userId: 'u4', displayName: 'چهار' }),
    ]);

    // آخرین room برگشتی رو در نظر می‌گیریم (همه باید نهایتاً یک truth واحد رو ببینن)
    const finalRoom = results[results.length - 1];
    const seatedUserIds = finalRoom.seats.map((s) => s.userId);

    // هر ۴ نفر (میزبان + ۳ نفر) باید دقیقاً یک صندلی داشته باشن - نه کمتر
    // (کسی بی‌سروصدا گم نشده باشه)، نه بیشتر (صندلی تکراری نباشه).
    expect(new Set(seatedUserIds)).toEqual(new Set(['host', 'u2', 'u3', 'u4']));
    expect(seatedUserIds.filter((id) => id !== null).length).toBe(4);
  });

  test('وقتی فقط یک صندلی خالیه، دو نفر هم‌زمان تلاش می‌کنن بپیوندن - فقط یکی موفق می‌شه', async () => {
    const room = await roomService.createRoom({ creatorUserId: 'host', mode: 'PRIVATE' });
    await roomService.joinRoom({ roomId: room.id, userId: 'u2' });
    await roomService.joinRoom({ roomId: room.id, userId: 'u3' }); // فقط ۱ صندلی خالی می‌مونه

    const settled = await Promise.allSettled([
      roomService.joinRoom({ roomId: room.id, userId: 'u4' }),
      roomService.joinRoom({ roomId: room.id, userId: 'u5' }),
    ]);

    const fulfilled = settled.filter((r) => r.status === 'fulfilled');
    const rejected = settled.filter((r) => r.status === 'rejected');

    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
    expect(rejected[0].reason.message).toMatch(/پره/);
  });

  test('رها شدن هم‌زمان دو بازیکنِ دو تیمِ مختلف در یک بازی RANKED: matchOver فقط یک‌بار پردازش می‌شه', async () => {
    const room = await roomService.createRoomInternal({
      mode: 'RANKED',
      seatAssignments: [{ userId: 'u1' }, { userId: 'u2' }, { userId: 'u3' }, { userId: 'u4' }],
    });
    await roomService.startGame({ roomId: room.id });

    // seat 0 (تیم ۰) و seat 1 (تیم ۱) تقریباً هم‌زمان غایب می‌شن
    const [resultA, resultB] = await Promise.all([
      roomService.abandonRankedRoom({ roomId: room.id, absentSeat: 0 }),
      roomService.abandonRankedRoom({ roomId: room.id, absentSeat: 1 }),
    ]);

    const nonNullResults = [resultA, resultB].filter((r) => r !== null);
    // فقط یکی از این دو فراخوانی باید واقعاً برد/باخت رو پردازش کنه؛ اون یکی
    // چون room رو از قبل FINISHED می‌بینه باید null برگردونه (caller در
    // socketHandler هم دقیقاً با همین null چک می‌کنه که کاری انجام نده).
    expect(nonNullResults.length).toBe(1);
  });

  test('شروع دوباره‌ی یک بازی که از قبل IN_PROGRESS شده رد می‌شه (نه دوباره‌پخش کارت)', async () => {
    const room = await roomService.createRoomInternal({
      mode: 'CASUAL',
      seatAssignments: [{ userId: 'u1' }, { userId: 'u2' }, { userId: 'u3' }, { userId: 'u4' }],
    });
    const first = await roomService.startGame({ roomId: room.id });
    expect(first.room.status).toBe('IN_PROGRESS');

    await expect(roomService.startGame({ roomId: room.id })).rejects.toThrow(/قبل/);
  });

  test('دو تا استارت هم‌زمان روی یک room تازه‌پرشده: فقط یکی واقعاً بازی رو شروع می‌کنه', async () => {
    const room = await roomService.createRoomInternal({
      mode: 'CASUAL',
      seatAssignments: [{ userId: 'u1' }, { userId: 'u2' }, { userId: 'u3' }, { userId: 'u4' }],
    });

    const settled = await Promise.allSettled([
      roomService.startGame({ roomId: room.id }),
      roomService.startGame({ roomId: room.id }),
    ]);

    expect(settled.filter((r) => r.status === 'fulfilled').length).toBe(1);
  });
});

// ----------------------------------------------------------------------------
// سناریوی integration واقعی: حرکت خودکار ربات هم‌زمان با جایگزینی یک بازیکن
// غایب - دقیقاً همون race که در کامنت‌های ابتدای botRunner.js توضیح داده شده:
//
//   «اگه ربات درست وسط «فکرکردن» (تاخیر مصنوعی) بود و هم‌زمان یک بازیکن دیگه
//    قطع/جایگزین ربات می‌شد ... saveRoom ربات (که روی یک snapshot قدیمی کار
//    می‌کرد) می‌تونست بی‌سروصدا اون تغییر رو از بین ببره.»
//
// برخلاف botRunner.test.js و socketHandler.playerAbsence.test.js که هر دو
// gameState.repository رو کامل mock می‌کنن (و withRoomLock رو به‌صورت no-op
// (roomId, fn) => fn() درمیارن)، اینجا از همون FakeRedis واقعیِ بالا استفاده
// می‌کنیم تا قفل واقعی روی Redis (SET NX PX + retry loop) واقعاً درگیر بشه.
// این تنها راهیه که این باگ خاص - که فقط با دو read-modify-write واقعاً
// هم‌زمان روی یک کلید Redis قابل بازتولیده - واقعاً امتحان بشه؛ با mock کردن
// getRoom/saveRoom این race اصلاً امکان رخ‌دادن نداره (چون توابع mock شده
// همیشه sync/فوری resolve می‌شن و به هم برخورد نمی‌کنن).
describe('botRunner + handlePlayerAbsence — race واقعی روی قفل Redis', () => {
  let originalSetTimeout;

  beforeAll(() => {
    // botRunner.js بین peek کردن نوبت ربات و گرفتن قفل واقعی، یک تاخیر مصنوعی
    // ۶۰۰-۱۴۰۰ میلی‌ثانیه‌ای (randomDelay) می‌ذاره - دقیقاً همون بازه‌ی خطرناکی
    // که این تست می‌خواد پرش کنه. به‌جای صبر واقعی ثانیه‌ها، هر تاخیر ≥۵۰۰ms
    // (یعنی تاخیر «فکرکردن» ربات) رو به ۴۰ms واقعی کوتاه می‌کنیم - آن‌قدر که
    // در طول همون بازه بشه یک room:leave کامل (که خودش فقط چند تا تاخیر ۲۵ms
    // قفل رو رد می‌کنه) رو await کرد. تاخیرهای کوچک‌تر (خودِ retry loop قفل،
    // و فاصله‌های نمایشی بین رویدادهای socketHandler) دست‌نخورده می‌مونن تا
    // ترتیب واقعی/نسبی رویدادها حفظ بشه - فقط سرعت کل تست بالا می‌ره.
    originalSetTimeout = global.setTimeout;
    global.setTimeout = (fn, ms, ...args) => {
      const effectiveMs = ms >= 500 ? 40 : ms;
      return originalSetTimeout(fn, effectiveMs, ...args);
    };
  });

  afterAll(() => {
    global.setTimeout = originalSetTimeout;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    console.log.mockRestore();
    console.error.mockRestore();
    for (const seat of [0, 1, 2, 3]) {
      roomManager.removeSession(`socket-${seat}`);
    }
  });

  function sequenceRng(values) {
    let i = 0;
    return () => {
      const v = values[i % values.length];
      i += 1;
      return v;
    };
  }

  function makeFakeSocket(id, userId, username) {
    const handlers = {};
    const emitted = [];
    return {
      id,
      userId,
      username,
      handlers,
      emitted,
      on(event, handler) {
        handlers[event] = handler;
      },
      emit(event, payload) {
        emitted.push({ event, payload });
      },
      join() {},
      leave() {},
    };
  }

  function makeFakeIo(sockets) {
    const map = new Map(sockets.map((s) => [s.id, s]));
    return { sockets: { sockets: map } };
  }

  function makeBroadcastFns(io) {
    return {
      broadcastGameState: jest.fn(),
      broadcastRoomState: jest.fn(),
      emitToRoom: (roomId, event, payload) => {
        const sockets = roomManager.getRoomSockets(roomId);
        for (const sid of sockets) {
          const sio = io.sockets.sockets.get(sid);
          if (sio) sio.emit(event, payload);
        }
      },
    };
  }

  test('حرکت خودکار ربات (seat 0) هم‌زمان با جایگزینی بازیکن غایب (seat 1) - هیچ تغییری از بین نمی‌ره', async () => {
    // فاز PLAYING؛ نوبت seat 0 که رباته - دقیقاً وقتی scheduleBotTurnsIfNeeded
    // نوبتش رو peek می‌کنه، وارد تاخیر مصنوعی «فکرکردن» می‌شه.
    const engine = new HokmMatchEngine({ rng: sequenceRng([0.05, 0.15, 0.25, 0.35, 0.45]) });
    const { hakemSeat } = engine.dealForHakem();
    engine.chooseHokm(hakemSeat, 'SPADES');

    const botSeat = engine.roundEngine.turnSeat; // نوبت فعلی رو رباتش می‌کنیم
    const absentSeat = [0, 1, 2, 3].find((s) => s !== botSeat); // یک seat انسانی دیگه که غایب می‌شه

    const room = {
      id: 'room-race-bot-vs-absence',
      mode: 'CASUAL', // CASUAL → غیبت باید با جایگزینی ربات هندل بشه، نه پایان فوری بازی
      status: 'IN_PROGRESS',
      inviteCode: 'RACE01',
      seats: [0, 1, 2, 3].map((seat) => ({
        seat,
        userId: seat === botSeat ? `bot:seat-${seat}` : `human:seat-${seat}`,
        displayName: seat === botSeat ? null : `بازیکن ${seat}`,
        isBot: seat === botSeat,
        botDifficulty: seat === botSeat ? 'MEDIUM' : null,
      })),
      game: { ...engine.toJSON(), startedAt: new Date(Date.now() - 30_000).toISOString() },
    };

    // room رو مستقیم تو همون FakeRedis که botRunner/room.service واقعاً ازش
    // می‌خونن ذخیره می‌کنیم (معادل saveRoom، ولی بدون وابستگی به قفل).
    await mockFakeRedisInstance.set(`hokm:room:${room.id}`, JSON.stringify(room));
    await mockFakeRedisInstance.set(`hokm:room:by-code:${room.inviteCode}`, room.id);

    const io = makeFakeIo([]);
    const sockets = [0, 1, 2, 3]
      .filter((s) => s !== botSeat)
      .map((seat) => {
        const s = makeFakeSocket(`socket-${seat}`, `human:seat-${seat}`, `بازیکن ${seat}`);
        handleSocket(s, io);
        return s;
      });
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));
    sockets.forEach((s) => {
      const seat = Number(s.id.split('-')[1]);
      roomManager.trackSession(s.id, room.id, seat, s.userId);
    });

    const absentSocket = sockets.find((s) => s.id === `socket-${absentSeat}`);

    // دو چیز رو دقیقاً هم‌زمان راه می‌ندازیم:
    //  ۱) scheduleBotTurnsIfNeeded برای seat رباتی که همین الان نوبتشه - این
    //     اول room رو peek می‌کنه (می‌بینه نوبت رباته)، بعد ۴۰ms صبر می‌کنه
    //     (تاخیر «فکرکردن» کوتاه‌شده)، و فقط بعد از اون قفل واقعی رو می‌گیره.
    //  ۲) room:leave برای یک seat انسانیِ دیگه - که از همون لحظه‌ی شروع تلاش
    //     می‌کنه قفل رو بگیره و replaceAbsentPlayerWithBot رو اجرا کنه؛ چون
    //     قفل رو زودتر (قبل از پایان تاخیر ۴۰ms ربات) آزادانه می‌گیره، باید
    //     زودتر از ربات کامل بشه.
    const botCyclePromise = scheduleBotTurnsIfNeeded(io, room.id, makeBroadcastFns(io));
    const absencePromise = absentSocket.handlers['room:leave']();

    await Promise.all([botCyclePromise, absencePromise]);

    const finalRoomRaw = await getRoom(room.id);
    expect(finalRoomRaw).not.toBeNull();

    // ادعای ۱: seat غایب واقعاً با ربات جایگزین شده - جایگزینی‌ای که وسط
    // «فکرکردن» ربات انجام شد نباید توسط saveRoom بعدیِ ربات از بین رفته باشه.
    const absentSeatInfo = finalRoomRaw.seats.find((s) => s.seat === absentSeat);
    expect(absentSeatInfo.isBot).toBe(true);
    expect(absentSeatInfo.userId).not.toBe(`human:seat-${absentSeat}`);

    // ادعای ۲: حرکت ربات هم واقعاً روی همون room اعمال شده - یعنی خودِ ربات
    // هم قربانیِ overwrite شدن توسط replaceAbsentPlayerWithBot نشده. یا نوبت
    // جلو رفته (کارتی بازی شده) یا لااقل state بازی هنوز معتبر/قابل‌خوندنه.
    expect(finalRoomRaw.game).toBeTruthy();
    const finalEngine = HokmMatchEngine.fromJSON(finalRoomRaw.game);
    const totalPlayed = finalEngine.roundEngine.trickHistory.reduce((sum, t) => sum + t.plays.length, 0)
      + finalEngine.roundEngine.currentTrick.length;
    expect(totalPlayed).toBeGreaterThan(0);

    // ادعای ۳ (سلامت کلی): seat هایی که نه رباتِ اصلی بودن نه غایب، دست‌نخورده
    // انسان مونده باشن - یعنی جایگزینی/حرکت ربات فقط seat خودشون رو تغییر داده.
    const untouchedSeats = [0, 1, 2, 3].filter((s) => s !== botSeat && s !== absentSeat);
    untouchedSeats.forEach((seat) => {
      const seatInfo = finalRoomRaw.seats.find((s) => s.seat === seat);
      expect(seatInfo.isBot).toBe(false);
      expect(seatInfo.userId).toBe(`human:seat-${seat}`);
    });
  });
});