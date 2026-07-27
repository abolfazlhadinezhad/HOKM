// تست‌های integration برای رویدادهای ویس‌چت (فاز ۱۲) در socketHandler.js:
// voice:join / voice:leave / voice:signal / voice:mute / voice:speaking، و
// خروج خودکار از ویس هنگام room:leave و disconnect.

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

const { getRoom } = require('../services/gameState.repository');

const roomManager = require('../sockets/roomManager');
const handleSocket = require('../sockets/socketHandler');
const voiceService = require('../services/voice.service');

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

function connectAllSeats(io) {
  return [0, 1, 2, 3].map((seat) => {
    const s = makeFakeSocket(`socket-${seat}`, `human:seat-${seat}`, `بازیکن ${seat}`);
    handleSocket(s, io);
    return s;
  });
}

const ROOM_ID = 'room-voice-1';

function setupWaitingRoom() {
  return {
    id: ROOM_ID,
    mode: 'CASUAL',
    status: 'WAITING',
    inviteCode: 'ABC123',
    seats: makeSeats(),
    game: null,
  };
}

describe('socketHandler - رویدادهای ویس‌چت (فاز ۱۲)', () => {
  let room;
  let io;
  let sockets;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});

    room = setupWaitingRoom();
    getRoom.mockImplementation(async () => room);

    io = makeFakeIo([]);
    sockets = connectAllSeats(io);
    io.sockets.sockets = new Map(sockets.map((s) => [s.id, s]));
    sockets.forEach((s, seat) => roomManager.trackSession(s.id, room.id, seat, s.userId));

    // این تست‌ها مکانیزم خودِ signaling (join/leave/signal/mute/speaking) رو
    // بررسی می‌کنن، نه منطق باز/بسته‌شدن پنجره‌ی ویس (که در
    // socketHandler.voiceWindow.test.js جدا تست شده) - پس این‌جا از قبل یک
    // پنجره‌ی LOBUBY (بدون تایمر خودکار) باز می‌کنیم تا voice:join رد نشه.
    voiceService.openVoiceWindow(ROOM_ID, 'LOBBY');
  });

  afterEach(() => {
    console.log.mockRestore();
    console.error.mockRestore();
    voiceService.destroyVoiceRoom(ROOM_ID);
    for (const seat of [0, 1, 2, 3]) {
      roomManager.removeSession(`socket-${seat}`);
    }
  });

  test('voice:join بدون room برگشت خطای NOT_IN_ROOM می‌ده', async () => {
    const lonelySocket = makeFakeSocket('socket-lonely', 'human:lonely', 'تنها');
    handleSocket(lonelySocket, io);

    const callback = jest.fn();
    await lonelySocket.handlers['voice:join']({}, callback);

    expect(callback).toHaveBeenCalledWith({ error: expect.any(String) });
    expect(lonelySocket.emitted.some((e) => e.event === 'error' && e.payload.code === 'NOT_IN_ROOM')).toBe(true);
  });

  test('اولین voice:join لیست خالی از participants می‌گیره و iceServers برمی‌گردونه', async () => {
    const callback = jest.fn();
    await sockets[0].handlers['voice:join']({}, callback);

    expect(callback).toHaveBeenCalledWith(
      expect.objectContaining({
        participants: [],
        iceServers: expect.arrayContaining([expect.objectContaining({ urls: expect.any(Array) })]),
      }),
    );
  });

  test('دومین voice:join، اولی رو در participants می‌بینه و اولی voice:peer_joined می‌گیره', async () => {
    await sockets[0].handlers['voice:join']({}, jest.fn());
    sockets[0].emitted.length = 0; // پاک کردن رویدادهای قبلی برای بررسی دقیق‌تر

    const callback = jest.fn();
    await sockets[1].handlers['voice:join']({}, callback);

    expect(callback).toHaveBeenCalledWith(
      expect.objectContaining({
        participants: [expect.objectContaining({ userId: 'human:seat-0', seat: 0 })],
      }),
    );

    const peerJoinedEvent = sockets[0].emitted.find((e) => e.event === 'voice:peer_joined');
    expect(peerJoinedEvent).toBeTruthy();
    expect(peerJoinedEvent.payload).toEqual({ roomId: ROOM_ID, userId: 'human:seat-1', seat: 1 });
  });

  test('بعد از join، voice:participants به همه‌ی سوکت‌های room (نه فقط اعضای ویس) پخش می‌شه', async () => {
    await sockets[0].handlers['voice:join']({}, jest.fn());

    // seat 2 اصلاً وارد ویس نشده ولی باید participants رو دریافت کنه
    const stateEvent = sockets[2].emitted.find((e) => e.event === 'voice:participants');
    expect(stateEvent).toBeTruthy();
    expect(stateEvent.payload.participants).toEqual([
      expect.objectContaining({ userId: 'human:seat-0', muted: false, speaking: false }),
    ]);
  });

  test('voice:leave صریح، peer_left رو به بقیه پخش می‌کنه و از لیست حذف می‌شه', async () => {
    await sockets[0].handlers['voice:join']({}, jest.fn());
    await sockets[1].handlers['voice:join']({}, jest.fn());
    sockets[0].emitted.length = 0;

    sockets[1].handlers['voice:leave']();

    const peerLeftEvent = sockets[0].emitted.find((e) => e.event === 'voice:peer_left');
    expect(peerLeftEvent).toEqual({ event: 'voice:peer_left', payload: { roomId: ROOM_ID, userId: 'human:seat-1' } });
    expect(voiceService.listParticipants(ROOM_ID).map((p) => p.userId)).toEqual(['human:seat-0']);
  });

  test('room:leave کاربر رو از ویس هم خارج می‌کنه', async () => {
    await sockets[0].handlers['voice:join']({}, jest.fn());
    expect(voiceService.isInVoice({ roomId: ROOM_ID, userId: 'human:seat-0' })).toBe(true);

    await sockets[0].handlers['room:leave']();

    expect(voiceService.isInVoice({ roomId: ROOM_ID, userId: 'human:seat-0' })).toBe(false);
  });

  test('disconnect کاربر رو از ویس هم خارج می‌کنه', async () => {
    await sockets[0].handlers['voice:join']({}, jest.fn());
    expect(voiceService.isInVoice({ roomId: ROOM_ID, userId: 'human:seat-0' })).toBe(true);

    sockets[0].handlers['disconnect']('transport close');

    expect(voiceService.isInVoice({ roomId: ROOM_ID, userId: 'human:seat-0' })).toBe(false);
  });

  test('voice:signal بین دو عضو ویس با موفقیت رله می‌شه', async () => {
    await sockets[0].handlers['voice:join']({}, jest.fn());
    await sockets[1].handlers['voice:join']({}, jest.fn());
    sockets[1].emitted.length = 0;

    sockets[0].handlers['voice:signal']({
      targetUserId: 'human:seat-1',
      signal: { type: 'offer', sdp: 'fake-sdp' },
    });

    const signalEvent = sockets[1].emitted.find((e) => e.event === 'voice:signal');
    expect(signalEvent.payload).toEqual({
      fromUserId: 'human:seat-0',
      signal: { type: 'offer', sdp: 'fake-sdp' },
    });
  });

  test('voice:signal از کاربری که هنوز وارد ویس نشده رد می‌شه (NOT_IN_VOICE)', () => {
    // seat-0 هنوز voice:join نزده
    sockets[0].handlers['voice:signal']({
      targetUserId: 'human:seat-1',
      signal: { type: 'offer' },
    });

    const errorEvent = sockets[0].emitted.find((e) => e.event === 'error');
    expect(errorEvent.payload.code).toBe('NOT_IN_VOICE');
  });

  test('voice:signal به سمت کاربری خارج از room رد می‌شه (PEER_NOT_IN_ROOM)', async () => {
    await sockets[0].handlers['voice:join']({}, jest.fn());

    sockets[0].handlers['voice:signal']({
      targetUserId: 'human:outside-room',
      signal: { type: 'offer' },
    });

    const errorEvent = sockets[0].emitted.find((e) => e.event === 'error');
    expect(errorEvent.payload.code).toBe('PEER_NOT_IN_ROOM');
  });

  test('voice:mute وضعیت میوت رو تغییر می‌ده و participants به‌روزشده پخش می‌شه', async () => {
    await sockets[0].handlers['voice:join']({}, jest.fn());
    sockets[1].emitted.length = 0;

    sockets[0].handlers['voice:mute']({ muted: true });

    const stateEvent = sockets[1].emitted.find((e) => e.event === 'voice:participants');
    expect(stateEvent.payload.participants).toEqual([
      expect.objectContaining({ userId: 'human:seat-0', muted: true }),
    ]);
  });

  test('voice:speaking به بقیه‌ی سوکت‌های room پخش می‌شه ولی به خودِ فرستنده نه', async () => {
    await sockets[0].handlers['voice:join']({}, jest.fn());
    sockets[0].emitted.length = 0;
    sockets[1].emitted.length = 0;

    sockets[0].handlers['voice:speaking']({ speaking: true });

    expect(sockets[0].emitted.some((e) => e.event === 'voice:speaking')).toBe(false);
    const speakingEvent = sockets[1].emitted.find((e) => e.event === 'voice:speaking');
    expect(speakingEvent.payload).toEqual({ userId: 'human:seat-0', speaking: true });
  });

  test('بازیکن میوت‌شده نمی‌تونه رویداد speaking=true معتبر تولید کنه', async () => {
    await sockets[0].handlers['voice:join']({}, jest.fn());
    sockets[0].handlers['voice:mute']({ muted: true });
    sockets[1].emitted.length = 0;

    sockets[0].handlers['voice:speaking']({ speaking: true });

    expect(voiceService.listParticipants(ROOM_ID)[0].speaking).toBe(false);
  });
});
