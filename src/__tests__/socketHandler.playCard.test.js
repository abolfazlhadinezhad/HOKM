// تست‌های integration برای socketHandler.js - مسیر بازی‌کردن کارت توسط بازیکن
// انسانی (game:play_card) و رفتار بعد از پایان دور/بازی.
//
// gameState.repository (وابسته به Redis) mock می‌شه. roomManager واقعیه
// (in-memory، بدون وابستگی خارجی) و با trackSession واقعاً socket ها رجیستر می‌شن.
// یک fake io/socket ساخته می‌شه که فقط emit های ارسالی رو ضبط می‌کنه.

// فاز ۱۱ (اجتماعی و کلن) - این سرویس‌ها هم (به‌صورت غیرمستقیم، از طریق
// socketHandler.js) به Prisma/Redis واقعی وصل می‌شن؛ mock می‌شن تا این فایل
// integration بدون نیاز به دیتابیس/Redis واقعی اجرا بشه. تست‌های اختصاصی این
// سرویس‌ها در friend.service.test.js / clan.service.test.js /
// clanWar.service.test.js / chat.service.test.js / invite.service.test.js هستن.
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

jest.mock('../services/gameState.repository', () => ({
  getRoom: jest.fn(),
  saveRoom: jest.fn(),
  deleteRoom: jest.fn(),
  withRoomLock: jest.fn((roomId, fn) => fn()),
}));

// botRunner رو mock می‌کنیم تا این تست فقط مسیر بازیکن انسانی رو بسنجه، بدون
// این‌که با اکشن‌های خودکار ربات (که در botRunner.test.js جدا تست شده) تداخل کنه.
jest.mock('../sockets/botRunner', () => ({
  scheduleBotTurnsIfNeeded: jest.fn().mockResolvedValue(undefined),
}));

// rank.service (فاز ۹) به دیتابیس Postgres وصل می‌شه - اینجا mock می‌شه چون این
// فایل فقط مسیر بازیکن انسانی/موتور بازی رو تست می‌کنه، نه ثبت رتبه. تست‌های
// اختصاصی هوک رنک در socketHandler.rankedMatch.test.js هستن.
jest.mock('../services/rank.service', () => ({
  applyRankedMatchResult: jest.fn().mockResolvedValue({ seasonId: null, playerResults: [] }),
}));

// matchReward.service (فاز ۱۰) از طریق wallet.service به یک PrismaClient واقعی
// وصل می‌شه - باید mock بشه تا این فایل تست بدون نیاز به دیتابیس واقعی اجرا بشه.
jest.mock('../services/matchReward.service', () => ({
  awardMatchRewards: jest.fn().mockResolvedValue([]),
}));

// matchmaking.service (به‌صورت غیرمستقیم، از طریق socketHandler.js) به config/redis
// وصل می‌شه که یک اتصال *واقعی* ioredis می‌سازه. اگه mock نشه، هر بار این فایل تست
// اجرا بشه یک اتصال واقعی (و بی‌نتیجه، چون Redis روی ماشین تست وجود نداره) باز
// می‌مونه که هرگز بسته نمی‌شه؛ این باعث می‌شه جست بعد از تموم‌شدن تست‌ها مجبور بشه
// worker رو force-exit کنه و در اجرای کامل (npm test) روی کل سوییت کندی/ناپایداری
// (و گاهی timeout در تست‌های دیگه) ایجاد کنه.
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

const { getRoom, saveRoom } = require('../services/gameState.repository');

const roomManager = require('../sockets/roomManager');
const handleSocket = require('../sockets/socketHandler');
const { HokmMatchEngine, PHASES } = require('../game/hokm');

function sequenceRng(values) {
  let i = 0;
  return () => {
    const v = values[i % values.length];
    i += 1;
    return v;
  };
}

function makeSeats() {
  return [0, 1, 2, 3].map((seat) => ({
    seat,
    userId: `human:seat-${seat}`,
    displayName: `بازیکن ${seat}`,
    isBot: false,
    botDifficulty: null,
  }));
}

/** یک fake Socket.IO socket که فقط رویدادهای emit شده رو ضبط می‌کنه و on() رو واقعی اجرا می‌کنه. */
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
  };
}

/** fake io که io.sockets.sockets یک Map از id -> fake socket برمی‌گردونه (همون API واقعی Socket.IO). */
function makeFakeIo(sockets) {
  const map = new Map(sockets.map((s) => [s.id, s]));
  return {
    sockets: { sockets: map },
  };
}

/**
 * یک room کامل با engine در فاز PLAYING می‌سازه - حکم از قبل انتخاب شده،
 * seat=0 نوبتشه. rng ثابته تا دست‌ها deterministic باشن.
 */
function setupPlayingRoom() {
  const engine = new HokmMatchEngine({ rng: sequenceRng([0.05, 0.15, 0.25, 0.35, 0.45]) });
  const { hakemSeat } = engine.dealForHakem();
  engine.chooseHokm(hakemSeat, 'SPADES');

  const room = {
    id: 'room-1',
    status: 'IN_PROGRESS',
    seats: makeSeats(),
    game: engine.toJSON(),
  };
  return { engine, room };
}

/** چهار تا fake socket می‌سازه، هندلرهاشون رو با handleSocket رجیستر می‌کنه، و session ها رو در roomManager track می‌کنه. */
function connectAllSeats(roomId, io) {
  const sockets = [0, 1, 2, 3].map((seat) => {
    const s = makeFakeSocket(`socket-${seat}`, `human:seat-${seat}`, `بازیکن ${seat}`);
    handleSocket(s, io);
    roomManager.trackSession(s.id, roomId, seat, s.userId);
    return s;
  });
  return sockets;
}

describe('socketHandler - game:play_card', () => {
  let originalSetTimeout;

  beforeAll(() => {
    // تأخیرهای عمدی (CARD_PLAYED_TO_TRICK_RESULT_DELAY_MS و بقیه) رو برای سرعت تست صفر می‌کنیم،
    // بدون این‌که منطق await/then داخل هندلر رو تغییر بدیم.
    originalSetTimeout = global.setTimeout;
    global.setTimeout = (fn, _ms, ...args) => originalSetTimeout(fn, 0, ...args);
  });

  afterAll(() => {
    global.setTimeout = originalSetTimeout;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    console.log.mockRestore();
    // پاک‌سازی session های roomManager بین تست‌ها (state این ماژول ماژول‌سطحه، بین تست‌ها نشت می‌کنه)
    for (const seat of [0, 1, 2, 3]) {
      roomManager.removeSession(`socket-${seat}`);
    }
  });

  test('یک کارت معمولی (بدون کامل‌شدن trick) فقط game:card_played و سپس game:state رو broadcast می‌کنه', async () => {
    const { engine, room } = setupPlayingRoom();
    getRoom.mockResolvedValue(room);
    saveRoom.mockImplementation(async (r) => {
      Object.assign(room, r);
      return room;
    });

    const io = makeFakeIo([]);
    const sockets = connectAllSeats(room.id, io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));

    const turnSeat = engine.roundEngine.turnSeat;
    const card = engine.roundEngine.hands[turnSeat][0];
    const actingSocket = sockets[turnSeat];

    await actingSocket.handlers['game:play_card']({ cardId: card.id });

    const eventNames = actingSocket.emitted.map((e) => e.event);
    expect(eventNames).toContain('game:card_played');
    expect(eventNames).toContain('game:state');
    // چون هنوز ۴ کارت زده نشده، نباید trick_result/round_over/match_over emit بشه
    expect(eventNames).not.toContain('game:trick_result');
    expect(eventNames).not.toContain('game:round_over');
    expect(eventNames).not.toContain('game:match_over');
  });

  test('کامل شدن یک trick باعث emit شدن card_played سپس trick_result سپس game:state می‌شه (به همین ترتیب)', async () => {
    const { engine, room } = setupPlayingRoom();
    getRoom.mockImplementation(async () => room);
    saveRoom.mockImplementation(async (r) => {
      Object.assign(room, r);
      return room;
    });

    const io = makeFakeIo([]);
    const sockets = connectAllSeats(room.id, io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));

    // ۴ نفر به‌ترتیب نوبت‌شون (با رعایت قانون فالوی خال) کارت می‌زنن تا یک trick کامل بشه
    const collectedEvents = [];
    for (let i = 0; i < 4; i += 1) {
      const currentEngine = HokmMatchEngine.fromJSON(room.game);
      const seat = currentEngine.roundEngine.turnSeat;
      const hand = currentEngine.roundEngine.hands[seat];
      const ledSuit = currentEngine.roundEngine.ledSuit;
      const card = (ledSuit && hand.find((c) => c.suit === ledSuit)) || hand[0];

      const actingSocket = sockets[seat];
      actingSocket.emitted.length = 0; // فقط رویدادهای همین اکشن رو می‌خوایم ببینیم
      await actingSocket.handlers['game:play_card']({ cardId: card.id });
      collectedEvents.push(...actingSocket.emitted.map((e) => e.event));
    }

    // آخرین اکشن (کارت چهارم) باید trick_result رو هم تولید کرده باشه
    expect(collectedEvents).toContain('game:trick_result');
    expect(collectedEvents).toContain('game:card_played');
    expect(collectedEvents).toContain('game:state');

    // ترتیب card_played قبل از trick_result قبل از game:state برای همون اکشن آخر
    const lastFour = collectedEvents.slice(-3);
    expect(lastFour).toEqual(['game:card_played', 'game:trick_result', 'game:state']);
  });

  test('پایان یک دور (بدون پایان کل بازی) باعث round_over و سپس شروع خودکار دور بعدی (game:started با roundNumber=2) می‌شه', async () => {
    const { engine, room } = setupPlayingRoom();
    getRoom.mockImplementation(async () => room);
    saveRoom.mockImplementation(async (r) => {
      Object.assign(room, r);
      return room;
    });

    const io = makeFakeIo([]);
    const sockets = connectAllSeats(room.id, io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));

    function playValidCard(seat) {
      const currentEngine = HokmMatchEngine.fromJSON(room.game);
      const hand = currentEngine.roundEngine.hands[seat];
      const ledSuit = currentEngine.roundEngine.ledSuit;
      const card = (ledSuit && hand.find((c) => c.suit === ledSuit)) || hand[0];
      return { card, currentEngine };
    }

    const allEmitted = [];
    let guard = 0;
    // بازی می‌کنیم تا دقیقاً یک دور (۱۳ ترین، تا ۷ تریک برد یکی از تیم‌ها) کامل بشه
    while (guard < 60) {
      guard += 1;
      const currentEngine = HokmMatchEngine.fromJSON(room.game);
      if (currentEngine.roundEngine.phase !== PHASES.PLAYING) break;

      const seat = currentEngine.roundEngine.turnSeat;
      const { card } = playValidCard(seat);
      const actingSocket = sockets[seat];
      actingSocket.emitted.length = 0;
      await actingSocket.handlers['game:play_card']({ cardId: card.id });
      allEmitted.push(...actingSocket.emitted.map((e) => ({ event: e.event, payload: e.payload })));

      const freshEngine = HokmMatchEngine.fromJSON(room.game);
      if (freshEngine.roundNumber === 2) break; // دور بعدی شروع شده - یعنی دور اول تموم شد
    }

    const eventNames = allEmitted.map((e) => e.event);
    expect(eventNames).toContain('game:round_over');
    expect(eventNames).toContain('game:started');

    const startedEvent = allEmitted.find((e) => e.event === 'game:started');
    expect(startedEvent.payload.roundNumber).toBe(2);

    // room نباید FINISHED شده باشه (چون فقط یک دوره، نه ۷ ست، تموم شده)
    expect(room.status).toBe('IN_PROGRESS');

    const finalEngine = HokmMatchEngine.fromJSON(room.game);
    expect(finalEngine.matchPhase).toBe('IN_PROGRESS');
    expect(finalEngine.roundEngine.phase).toBe(PHASES.HOKM_SELECTION); // دور جدید منتظر انتخاب حکمه
  });

  test('وقتی یک تیم به ۷ ست برسه، game:match_over emit می‌شه و room status به FINISHED می‌ره (بدون دور جدید)', async () => {
    const { room } = setupPlayingRoom();
    getRoom.mockImplementation(async () => room);
    saveRoom.mockImplementation(async (r) => {
      Object.assign(room, r);
      return room;
    });

    const io = makeFakeIo([]);
    const sockets = connectAllSeats(room.id, io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));

    async function playOneCard() {
      const currentEngine = HokmMatchEngine.fromJSON(room.game);
      const seat = currentEngine.roundEngine.turnSeat;
      const hand = currentEngine.roundEngine.hands[seat];
      const ledSuit = currentEngine.roundEngine.ledSuit;
      const card = (ledSuit && hand.find((c) => c.suit === ledSuit)) || hand[0];
      const actingSocket = sockets[seat];
      actingSocket.emitted.length = 0;
      await actingSocket.handlers['game:play_card']({ cardId: card.id });
      return actingSocket.emitted.map((e) => ({ event: e.event, payload: e.payload }));
    }

    async function chooseHokmIfNeeded() {
      const currentEngine = HokmMatchEngine.fromJSON(room.game);
      if (currentEngine.roundEngine.phase === PHASES.HOKM_SELECTION) {
        const hakemSeat = currentEngine.roundEngine.hakemSeat;
        const hakemSocket = sockets[hakemSeat];
        await hakemSocket.handlers['game:choose_hokm']({ suit: 'CLUBS' });
      }
    }

    let matchOverEvent = null;
    let guard = 0;
    while (!matchOverEvent && guard < 700) {
      guard += 1;
      await chooseHokmIfNeeded();

      const currentEngine = HokmMatchEngine.fromJSON(room.game);
      if (currentEngine.roundEngine.phase !== PHASES.PLAYING) continue;

      const events = await playOneCard();
      const found = events.find((e) => e.event === 'game:match_over');
      if (found) matchOverEvent = found;
    }

    expect(matchOverEvent).not.toBeNull();
    expect(matchOverEvent.payload.winningTeam).toEqual(expect.any(Number));
    expect(room.status).toBe('FINISHED');

    const finalEngine = HokmMatchEngine.fromJSON(room.game);
    expect(finalEngine.matchPhase).toBe('MATCH_OVER');
    expect(finalEngine.setsWon[finalEngine.matchWinningTeam]).toBeGreaterThanOrEqual(7);
  });
});