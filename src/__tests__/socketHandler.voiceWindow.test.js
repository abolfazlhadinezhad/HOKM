// تست‌های integration برای «پنجره‌ی ویس‌چت» (فاز ۱۲ - بخش تکمیلی):
//   ۱. اتاق‌انتظار PRIVATE: از room:create تا game:start، ویس باز می‌مونه.
//   ۲. بین دو دور متوالی (game:round_over): ویس برای ۱۰ ثانیه باز می‌شه.
//   ۳. پایان کل بازی (game:match_over): ویس برای ۳۰ ثانیه باز می‌شه.
//   ۴. وقتی پنجره بسته‌ست (وسط خودِ دست‌های بازی)، voice:join رد می‌شه.
//
// همون الگوی socketHandler.playCard.test.js استفاده می‌شه (fake socket/io +
// موتور بازی واقعی، gameState.repository/سرویس‌های فاز۱۰-۱۱ mock می‌شن).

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
  applyRankedMatchResult: jest.fn().mockResolvedValue({ seasonId: null, playerResults: [] }),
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

const { getRoom, saveRoom } = require('../services/gameState.repository');

const roomManager = require('../sockets/roomManager');
const handleSocket = require('../sockets/socketHandler');
const voiceService = require('../services/voice.service');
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
    join() {},
    leave() {},
  };
}

function makeFakeIo(sockets) {
  return { sockets: { sockets: new Map(sockets.map((s) => [s.id, s])) } };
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

function setupPlayingRoom(roomId = 'room-1', mode = 'CASUAL') {
  const engine = new HokmMatchEngine({ rng: sequenceRng([0.05, 0.15, 0.25, 0.35, 0.45]) });
  const { hakemSeat } = engine.dealForHakem();
  engine.chooseHokm(hakemSeat, 'SPADES');

  const room = {
    id: roomId,
    mode,
    status: 'IN_PROGRESS',
    seats: makeSeats(),
    game: engine.toJSON(),
  };
  return { engine, room };
}

describe('socketHandler - چرخه‌ی پنجره‌ی ویس‌چت (فاز ۱۲)', () => {
  let originalSetTimeout;

  beforeAll(() => {
    // تأخیرهای عمدی بازی (CARD_PLAYED_TO_TRICK_RESULT_DELAY_MS، NEXT_ROUND_DELAY_MS و...)
    // رو صفر می‌کنیم تا تست سریع اجرا بشه؛ این باعث می‌شه setTimeout های داخلی
    // voice.service.js (۱۰ و ۳۰ ثانیه) هم فوراً fire بشن - برای همین این فایل
    // خودِ مدت دقیق پنجره رو نمی‌سنجه (اون در voice.service.test.js با
    // jest.useFakeTimers پوشش داده شده)، فقط این‌که «باز شدن با reason/durationMs
    // درست» و «واقعاً اتفاق‌افتادن» رو می‌سنجه.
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
    voiceService.destroyVoiceRoom('room-1');
    voiceService.destroyVoiceRoom('private-room-1');
  });

  test('room:create با mode=PRIVATE، پنجره‌ی ویس LOBBY رو باز می‌کنه (بدون تایمر خودکار)', async () => {
    const socket = makeFakeSocket('socket-host', 'human:host', 'میزبان');
    const io = makeFakeIo([socket]);
    handleSocket(socket, io);

    saveRoom.mockImplementation(async (r) => r);

    await socket.handlers['room:create']({ mode: 'PRIVATE' }, jest.fn());

    const roomId = socket.emitted.find((e) => e.event === 'room:state')?.payload?.room?.id;
    expect(roomId).toBeTruthy();
    expect(voiceService.isVoiceWindowOpen(roomId)).toBe(true);

    const windowOpenEvent = socket.emitted.find((e) => e.event === 'voice:window_open');
    expect(windowOpenEvent.payload).toEqual({ roomId, reason: 'LOBBY', durationMs: null });

    voiceService.destroyVoiceRoom(roomId);
    roomManager.removeSession('socket-host');
  });

  test('room:create با mode=CASUAL، هیچ پنجره‌ی ویسی باز نمی‌کنه', async () => {
    const socket = makeFakeSocket('socket-host2', 'human:host2', 'میزبان۲');
    const io = makeFakeIo([socket]);
    handleSocket(socket, io);

    saveRoom.mockImplementation(async (r) => r);

    await socket.handlers['room:create']({ mode: 'CASUAL' }, jest.fn());

    const roomId = socket.emitted.find((e) => e.event === 'room:state')?.payload?.room?.id;
    expect(voiceService.isVoiceWindowOpen(roomId)).toBe(false);
    expect(socket.emitted.some((e) => e.event === 'voice:window_open')).toBe(false);

    voiceService.destroyVoiceRoom(roomId);
    roomManager.removeSession('socket-host2');
  });

  test('game:start پنجره‌ی LOBBY رو می‌بنده و اعضای فعلی ویس رو با voice:peer_left اخراج می‌کنه', async () => {
    const { room } = setupPlayingRoom('private-room-1', 'PRIVATE');
    room.status = 'WAITING'; // startGame از طریق roomService خودش وضعیت رو تغییر می‌ده

    getRoom.mockImplementation(async () => room);
    saveRoom.mockImplementation(async (r) => {
      Object.assign(room, r);
      return room;
    });

    const io = makeFakeIo([]);
    const sockets = connectAllSeats(room.id, io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));

    // شبیه‌سازی اینکه سرور قبلاً (موقع room:create) پنجره‌ی LOBBY رو باز کرده
    voiceService.openVoiceWindow(room.id, 'LOBBY');
    voiceService.joinVoice({ roomId: room.id, userId: 'human:seat-0', seat: 0 });
    voiceService.joinVoice({ roomId: room.id, userId: 'human:seat-1', seat: 1 });

    sockets.forEach((s) => (s.emitted.length = 0));
    await sockets[0].handlers['game:start']();

    expect(voiceService.isVoiceWindowOpen(room.id)).toBe(false);
    expect(voiceService.listParticipants(room.id)).toEqual([]);

    const windowClosedEvent = sockets[1].emitted.find((e) => e.event === 'voice:window_closed');
    expect(windowClosedEvent).toBeTruthy();

    const peerLeftEvents = sockets[1].emitted.filter((e) => e.event === 'voice:peer_left');
    expect(peerLeftEvents.map((e) => e.payload.userId).sort()).toEqual(['human:seat-0', 'human:seat-1']);
  });

  test('پایان یک دور (بدون پایان بازی)، پنجره‌ی ویس رو با reason=BETWEEN_ROUNDS و durationMs=10000 باز می‌کنه', async () => {
    const { room } = setupPlayingRoom('room-1', 'CASUAL');
    getRoom.mockImplementation(async () => room);
    saveRoom.mockImplementation(async (r) => {
      Object.assign(room, r);
      return room;
    });

    const io = makeFakeIo([]);
    const sockets = connectAllSeats(room.id, io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));

    const allEmitted = [];
    let guard = 0;
    while (guard < 60) {
      guard += 1;
      const currentEngine = HokmMatchEngine.fromJSON(room.game);
      if (currentEngine.roundEngine.phase !== PHASES.PLAYING) break;

      const seat = currentEngine.roundEngine.turnSeat;
      const hand = currentEngine.roundEngine.hands[seat];
      const ledSuit = currentEngine.roundEngine.ledSuit;
      const card = (ledSuit && hand.find((c) => c.suit === ledSuit)) || hand[0];

      const actingSocket = sockets[seat];
      actingSocket.emitted.length = 0;
      await actingSocket.handlers['game:play_card']({ cardId: card.id });
      allEmitted.push(...actingSocket.emitted.map((e) => ({ event: e.event, payload: e.payload })));

      const freshEngine = HokmMatchEngine.fromJSON(room.game);
      if (freshEngine.roundNumber === 2) break;
    }

    const windowOpenEvent = allEmitted.find((e) => e.event === 'voice:window_open');
    expect(windowOpenEvent).toBeTruthy();
    expect(windowOpenEvent.payload).toEqual({
      roomId: room.id,
      reason: 'BETWEEN_ROUNDS',
      durationMs: 10_000,
    });

    // چون setTimeout عمداً صفر شده (beforeAll)، تایمر ۱۰ثانیه‌ای هم بلافاصله fire شده -
    // یعنی تا این لحظه پنجره باید دوباره بسته شده باشه (بستن خودکار).
    expect(voiceService.isVoiceWindowOpen(room.id)).toBe(false);
  });

  test('پایان کل بازی (match_over)، پنجره‌ی ویس رو با reason=MATCH_OVER و durationMs=30000 باز می‌کنه', async () => {
    const { room } = setupPlayingRoom('room-1', 'CASUAL');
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
        await sockets[hakemSeat].handlers['game:choose_hokm']({ suit: 'CLUBS' });
      }
    }

    let matchOverEvents = null;
    let guard = 0;
    while (!matchOverEvents && guard < 700) {
      guard += 1;
      await chooseHokmIfNeeded();

      const currentEngine = HokmMatchEngine.fromJSON(room.game);
      if (currentEngine.roundEngine.phase !== PHASES.PLAYING) continue;

      const events = await playOneCard();
      if (events.some((e) => e.event === 'game:match_over')) matchOverEvents = events;
    }

    expect(matchOverEvents).not.toBeNull();
    const windowOpenEvent = matchOverEvents.find((e) => e.event === 'voice:window_open');
    expect(windowOpenEvent).toBeTruthy();
    expect(windowOpenEvent.payload).toEqual({
      roomId: room.id,
      reason: 'MATCH_OVER',
      durationMs: 30_000,
    });
  });

  test('وقتی پنجره‌ی ویس بسته‌ست (وسط بازی، هیچ round_over/match_over ای هنوز نرسیده)، voice:join رد می‌شه', async () => {
    const { room } = setupPlayingRoom('room-1', 'CASUAL');
    getRoom.mockImplementation(async () => room);
    saveRoom.mockImplementation(async (r) => {
      Object.assign(room, r);
      return room;
    });

    const io = makeFakeIo([]);
    const sockets = connectAllSeats(room.id, io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));

    expect(voiceService.isVoiceWindowOpen(room.id)).toBe(false);

    const callback = jest.fn();
    await sockets[0].handlers['voice:join']({}, callback);

    expect(callback).toHaveBeenCalledWith({ error: expect.any(String) });
    const errorEvent = sockets[0].emitted.find((e) => e.event === 'error');
    expect(errorEvent.payload.code).toBe('VOICE_WINDOW_CLOSED');
    expect(voiceService.isInVoice({ roomId: room.id, userId: 'human:seat-0' })).toBe(false);
  });

  // نکته: بستن *خودکار* پنجره (با تایمر واقعی ۱۰/۳۰ ثانیه) اینجا integration-test
  // نمی‌شه، چون در این فایل عمداً همه‌ی setTimeout ها صفر شدن (برای سرعت اجرای
  // بازی‌های شبیه‌سازی‌شده) که باعث می‌شه خودِ پنجره‌ی ویس هم در همون تیک باز و
  // بسته بشه - فرصتی برای join واقعی نمی‌مونه. اون رفتار (این‌که onClose واقعاً
  // لیست userId های اخراج‌شده رو دریافت می‌کنه) به‌صورت deterministic با
  // jest.useFakeTimers در voice.service.test.js پوشش داده شده؛ این‌که
  // socketHandler.js از همون evicted list برای فرستادن voice:peer_left استفاده
  // می‌کنه هم از طریق تست بالا (بستن صریح با game:start که از همون تابع مشترک
  // notifyEvictedAndClosed استفاده می‌کنه) تضمین شده.
});