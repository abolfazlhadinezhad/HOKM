// تست‌های integration برای رفتار «غیبت بازیکن» (room:leave آگاهانه، یا قطع
// اتصال + عدم بازگشت تا پایان تایمر) در socketHandler.js:
//
//  - CASUAL/AI/PRIVATE: صندلی بازیکن غایب با ربات پر می‌شه، بازی ادامه پیدا می‌کنه.
//  - RANKED: هیچ رباتی جایگزین نمی‌شه؛ بازی فوری با باخت تیم بازیکن غایب تموم
//    می‌شه و rank.service صدا زده می‌شه تا نتیجه (ELO) طبق همون نتیجه ثبت بشه.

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

jest.mock('../sockets/botRunner', () => ({
  scheduleBotTurnsIfNeeded: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../services/rank.service', () => ({
  applyRankedMatchResult: jest.fn(),
}));

// matchReward.service (فاز ۱۰) از طریق wallet.service به یک PrismaClient واقعی
// وصل می‌شه - باید mock بشه تا این فایل تست (که موضوعش غیبت بازیکنه، نه پاداش
// سکه) بدون نیاز به دیتابیس واقعی اجرا بشه.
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

const { getRoom, saveRoom, deleteRoom } = require('../services/gameState.repository');

const roomManager = require('../sockets/roomManager');
const handleSocket = require('../sockets/socketHandler');
const rankService = require('../services/rank.service');
const roomService = require('../services/room.service');
const { HokmMatchEngine } = require('../game/hokm');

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

function setupPlayingRoom(mode) {
  const engine = new HokmMatchEngine({ rng: sequenceRng([0.05, 0.15, 0.25, 0.35, 0.45]) });
  const { hakemSeat } = engine.dealForHakem();
  engine.chooseHokm(hakemSeat, 'SPADES');

  const room = {
    id: 'room-absence-1',
    mode,
    status: 'IN_PROGRESS',
    inviteCode: 'ABC123',
    seats: makeSeats(),
    game: { ...engine.toJSON(), startedAt: new Date(Date.now() - 30_000).toISOString() },
  };
  return { engine, room };
}

function connectAllSeats(io) {
  return [0, 1, 2, 3].map((seat) => {
    const s = makeFakeSocket(`socket-${seat}`, `human:seat-${seat}`, `بازیکن ${seat}`);
    handleSocket(s, io);
    return s;
  });
}

describe('socketHandler - غیبت بازیکن (room:leave) در وسط بازی', () => {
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

  test('CASUAL: room:leave وسط بازی صندلی رو با ربات پر می‌کنه، بازی رنک صدا زده نمی‌شه', async () => {
    const { room } = setupPlayingRoom('CASUAL');
    getRoom.mockImplementation(async () => room);
    saveRoom.mockImplementation(async (r) => {
      Object.assign(room, r);
      return room;
    });

    const io = makeFakeIo([]);
    const sockets = connectAllSeats(io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));
    sockets.forEach((s, seat) => roomManager.trackSession(s.id, room.id, seat, s.userId));

    await sockets[1].handlers['room:leave']();

    expect(room.seats[1].isBot).toBe(true);
    expect(room.seats[1].userId).not.toBe('human:seat-1');
    expect(room.status).toBe('IN_PROGRESS'); // بازی ادامه پیدا می‌کنه، تموم نمی‌شه
    expect(rankService.applyRankedMatchResult).not.toHaveBeenCalled();
  });

  test('RANKED: room:leave وسط بازی هیچ رباتی جایگزین نمی‌کنه؛ بازی فوری با باخت تیم بازیکن غایب تموم می‌شه', async () => {
    const { room } = setupPlayingRoom('RANKED');
    getRoom.mockImplementation(async () => room);
    saveRoom.mockImplementation(async (r) => {
      Object.assign(room, r);
      return room;
    });

    const fakeRankResults = [{ userId: 'human:seat-0', team: 0, didWin: false, eloChange: -16 }];
    rankService.applyRankedMatchResult.mockResolvedValue({ seasonId: 's1', playerResults: fakeRankResults });

    const io = makeFakeIo([]);
    const sockets = connectAllSeats(io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));
    sockets.forEach((s, seat) => roomManager.trackSession(s.id, room.id, seat, s.userId));

    // صندلی ۱ (تیم ۱) لفت می‌ده → تیم ۰ باید برنده اعلام بشه
    await sockets[1].handlers['room:leave']();

    expect(room.seats[1].isBot).toBeFalsy(); // هیچ رباتی جایگزین نشده
    expect(room.status).toBe('FINISHED');
    expect(rankService.applyRankedMatchResult).toHaveBeenCalledTimes(1);

    const callArgs = rankService.applyRankedMatchResult.mock.calls[0][0];
    expect(callArgs.winningTeam).toBe(0); // تیم مقابل بازیکنِ لفت‌داده برنده شد

    // بقیه‌ی بازیکنان باید game:match_over با abandoned:true دریافت کنن
    const matchOverEvents = sockets
      .filter((s) => s.id !== 'socket-1')
      .map((s) => s.emitted.find((e) => e.event === 'game:match_over'));

    expect(matchOverEvents.every(Boolean)).toBe(true);
    matchOverEvents.forEach((e) => {
      expect(e.payload.winningTeam).toBe(0);
      expect(e.payload.abandoned).toBe(true);
      expect(e.payload.abandonedSeat).toBe(1);
      expect(e.payload.rankChanges).toEqual(fakeRankResults);
    });
  });

  test('RANKED: اگه seat 0 لفت بده، تیم 1 برنده می‌شه', async () => {
    const { room } = setupPlayingRoom('RANKED');
    getRoom.mockImplementation(async () => room);
    saveRoom.mockImplementation(async (r) => {
      Object.assign(room, r);
      return room;
    });
    rankService.applyRankedMatchResult.mockResolvedValue({ seasonId: 's1', playerResults: [] });

    const io = makeFakeIo([]);
    const sockets = connectAllSeats(io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));
    sockets.forEach((s, seat) => roomManager.trackSession(s.id, room.id, seat, s.userId));

    await sockets[0].handlers['room:leave']();

    const callArgs = rankService.applyRankedMatchResult.mock.calls[0][0];
    expect(callArgs.winningTeam).toBe(1);
  });
});

describe('socketHandler - غیبت بازیکن (قطع اتصال + تایمر ۶۰ ثانیه)', () => {
  let originalSetTimeout;

  beforeAll(() => {
    // setTimeout رو فوری اجرا می‌کنیم (به‌جای صبر واقعی ۶۰ ثانیه) - رفتار
    // async درست حفظ می‌شه، فقط تاخیر واقعی حذف می‌شه.
    originalSetTimeout = global.setTimeout;
    global.setTimeout = (fn, _ms, ...args) => originalSetTimeout(fn, 0, ...args);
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

  function triggerDisconnect(socket) {
    // پیدا کردن هندلر disconnect ثبت‌شده و صداش زدن (شبیه‌سازی قطع واقعی سوکت)
    return socket.handlers['disconnect']('transport close');
  }

  test('CASUAL: بعد از قطع اتصال و گذشت تایمر، صندلی با ربات پر می‌شه', async () => {
    const { room } = setupPlayingRoom('CASUAL');
    getRoom.mockImplementation(async () => room);
    saveRoom.mockImplementation(async (r) => {
      Object.assign(room, r);
      return room;
    });

    const io = makeFakeIo([]);
    const sockets = connectAllSeats(io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));
    sockets.forEach((s, seat) => roomManager.trackSession(s.id, room.id, seat, s.userId));

    triggerDisconnect(sockets[2]);

    // چند تیک event loop برای اجرای زنجیره‌ی async درون setTimeout(fn, 0)
    await new Promise((r) => originalSetTimeout(r, 20));
    await new Promise((r) => originalSetTimeout(r, 20));

    expect(room.seats[2].isBot).toBe(true);
    expect(rankService.applyRankedMatchResult).not.toHaveBeenCalled();
  });

  test('RANKED: بعد از قطع اتصال و گذشت تایمر، هیچ رباتی جایگزین نمی‌شه و بازی با باخت تیم بازیکن قطع‌شده تموم می‌شه', async () => {
    const { room } = setupPlayingRoom('RANKED');
    getRoom.mockImplementation(async () => room);
    saveRoom.mockImplementation(async (r) => {
      Object.assign(room, r);
      return room;
    });
    rankService.applyRankedMatchResult.mockResolvedValue({ seasonId: 's1', playerResults: [] });

    const io = makeFakeIo([]);
    const sockets = connectAllSeats(io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));
    sockets.forEach((s, seat) => roomManager.trackSession(s.id, room.id, seat, s.userId));

    triggerDisconnect(sockets[3]); // تیم ۱

    await new Promise((r) => originalSetTimeout(r, 20));
    await new Promise((r) => originalSetTimeout(r, 20));

    expect(room.seats[3].isBot).toBeFalsy();
    expect(room.status).toBe('FINISHED');
    expect(rankService.applyRankedMatchResult).toHaveBeenCalledTimes(1);
    expect(rankService.applyRankedMatchResult.mock.calls[0][0].winningTeam).toBe(0);
  });

  test('RANKED: اگه بازیکن قبل از اتمام تایمر با room:reconnect برگرده، بازی باخته نمی‌شه', async () => {
    const { room } = setupPlayingRoom('RANKED');
    getRoom.mockImplementation(async () => room);
    saveRoom.mockImplementation(async (r) => {
      Object.assign(room, r);
      return room;
    });

    const io = makeFakeIo([]);
    const sockets = connectAllSeats(io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));
    sockets.forEach((s, seat) => roomManager.trackSession(s.id, room.id, seat, s.userId));

    triggerDisconnect(sockets[2]);
    // بلافاصله (قبل از اجرای تایمر) با یک سوکت جدید برمی‌گرده
    const reconnectSocket = makeFakeSocket('socket-2-new', 'human:seat-2', 'بازیکن 2');
    handleSocket(reconnectSocket, io);
    io.sockets.sockets.set(reconnectSocket.id, reconnectSocket);
    await reconnectSocket.handlers['room:reconnect']({ roomId: room.id });

    await new Promise((r) => originalSetTimeout(r, 20));
    await new Promise((r) => originalSetTimeout(r, 20));

    expect(room.status).toBe('IN_PROGRESS');
    expect(rankService.applyRankedMatchResult).not.toHaveBeenCalled();
    roomManager.removeSession('socket-2-new');
  });
});