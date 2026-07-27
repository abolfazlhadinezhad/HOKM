// تست‌های integration برای هوک سیستم رنک (فاز ۹) در socketHandler.js:
// وقتی یک بازی با mode='RANKED' به پایان می‌رسه (matchOver)، باید
// rankService.applyRankedMatchResult صدا زده بشه و نتیجه‌ش در payload
// game:match_over (فیلد rankChanges) قرار بگیره. برای بازی CASUAL/AI این
// هوک اصلاً نباید صدا زده بشه.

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

// matchReward.service (پاداش سکه‌ی پایان بازی - فاز ۱۰) از طریق wallet.service
// به config/prisma وصل می‌شه که یک PrismaClient واقعی می‌سازه. اگه mock نشه،
// همین مشکل توضیح‌داده‌شده برای matchmaking.service (بالا) رخ می‌ده. این
// تست‌ها موضوعشون رنکه نه پاداش سکه، پس فقط یک stub بی‌اثر کافیه.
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
const rankService = require('../services/rank.service');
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

function makeFakeIo(sockets) {
  const map = new Map(sockets.map((s) => [s.id, s]));
  return {
    sockets: { sockets: map },
  };
}

function setupPlayingRoom(mode) {
  const engine = new HokmMatchEngine({ rng: sequenceRng([0.05, 0.15, 0.25, 0.35, 0.45]) });
  const { hakemSeat } = engine.dealForHakem();
  engine.chooseHokm(hakemSeat, 'SPADES');

  const room = {
    id: 'room-ranked-1',
    mode,
    status: 'IN_PROGRESS',
    seats: makeSeats(),
    game: { ...engine.toJSON(), startedAt: new Date(Date.now() - 60_000).toISOString() },
  };
  return { engine, room };
}

function connectAllSeats(roomId, io) {
  const sockets = [0, 1, 2, 3].map((seat) => {
    const s = makeFakeSocket(`socket-${seat}`, `human:seat-${seat}`, `بازیکن ${seat}`);
    handleSocket(s, io);
    roomManager.trackSession(s.id, roomId, seat, s.userId);
    return s;
  });
  return sockets;
}

/** بازی رو تا رسیدن matchOver پیش می‌بره و رویداد game:match_over رو برمی‌گردونه. */
async function playUntilMatchOver(room, sockets) {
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

  return matchOverEvent;
}

describe('socketHandler - هوک رنک بعد از game:match_over (فاز ۹)', () => {
  let originalSetTimeout;

  beforeAll(() => {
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

  test('بازی RANKED: applyRankedMatchResult صدا زده می‌شه و rankChanges در payload قرار می‌گیره', async () => {
    const { room } = setupPlayingRoom('RANKED');
    getRoom.mockImplementation(async () => room);
    saveRoom.mockImplementation(async (r) => {
      Object.assign(room, r);
      return room;
    });

    const fakeRankResults = [
      { userId: 'human:seat-0', team: 0, didWin: true, eloChange: 16 },
      { userId: 'human:seat-1', team: 1, didWin: false, eloChange: -16 },
      { userId: 'human:seat-2', team: 0, didWin: true, eloChange: 16 },
      { userId: 'human:seat-3', team: 1, didWin: false, eloChange: -16 },
    ];
    rankService.applyRankedMatchResult.mockResolvedValue({
      seasonId: 'season-1',
      gameSessionId: 'gs-1',
      playerResults: fakeRankResults,
    });

    const io = makeFakeIo([]);
    const sockets = connectAllSeats(room.id, io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));

    const matchOverEvent = await playUntilMatchOver(room, sockets);

    expect(matchOverEvent).not.toBeNull();
    expect(rankService.applyRankedMatchResult).toHaveBeenCalledTimes(1);

    const callArgs = rankService.applyRankedMatchResult.mock.calls[0][0];
    expect(callArgs.roomId).toBe(room.id);
    expect(callArgs.seats).toEqual(room.seats.map((s) => expect.objectContaining({ seat: s.seat, userId: s.userId })));
    expect(typeof callArgs.durationSeconds).toBe('number');
    expect(callArgs.durationSeconds).toBeGreaterThanOrEqual(0);

    expect(matchOverEvent.payload.rankChanges).toEqual(fakeRankResults);
  });

  test('بازی CASUAL: هوک رنک اصلاً صدا زده نمی‌شه و rankChanges برابر null است', async () => {
    const { room } = setupPlayingRoom('CASUAL');
    getRoom.mockImplementation(async () => room);
    saveRoom.mockImplementation(async (r) => {
      Object.assign(room, r);
      return room;
    });

    const io = makeFakeIo([]);
    const sockets = connectAllSeats(room.id, io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));

    const matchOverEvent = await playUntilMatchOver(room, sockets);

    expect(matchOverEvent).not.toBeNull();
    expect(rankService.applyRankedMatchResult).not.toHaveBeenCalled();
    expect(matchOverEvent.payload.rankChanges).toBeNull();
  });

  test('بازی AI: هوک رنک اصلاً صدا زده نمی‌شه', async () => {
    const { room } = setupPlayingRoom('AI');
    getRoom.mockImplementation(async () => room);
    saveRoom.mockImplementation(async (r) => {
      Object.assign(room, r);
      return room;
    });

    const io = makeFakeIo([]);
    const sockets = connectAllSeats(room.id, io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));

    const matchOverEvent = await playUntilMatchOver(room, sockets);

    expect(matchOverEvent).not.toBeNull();
    expect(rankService.applyRankedMatchResult).not.toHaveBeenCalled();
  });

  test('اگه applyRankedMatchResult خطا بده، game:match_over هنوز emit می‌شه (بدون rankChanges) و room همچنان FINISHED می‌شه', async () => {
    const { room } = setupPlayingRoom('RANKED');
    getRoom.mockImplementation(async () => room);
    saveRoom.mockImplementation(async (r) => {
      Object.assign(room, r);
      return room;
    });

    rankService.applyRankedMatchResult.mockRejectedValue(new Error('DB down'));

    const io = makeFakeIo([]);
    const sockets = connectAllSeats(room.id, io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));

    const matchOverEvent = await playUntilMatchOver(room, sockets);

    expect(matchOverEvent).not.toBeNull();
    expect(matchOverEvent.payload.rankChanges).toBeNull();
    expect(room.status).toBe('FINISHED');
  });
});