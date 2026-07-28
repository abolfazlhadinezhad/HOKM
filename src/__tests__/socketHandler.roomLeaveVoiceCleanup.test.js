// تست رگرسیون برای فیکس یک نشتی حافظه‌ی واقعی (فاز ۱۴ - بهینه‌سازی عملکرد):
//
// وقتی آخرین بازیکن قبل از شروع بازی room:leave می‌زد و room کاملاً از Redis
// حذف می‌شد (roomService.leaveRoom → deleteRoom)، voiceService هیچ‌وقت خبردار
// نمی‌شد - برخلاف مسیر دیگه‌ی حذف room (deleteRoomAndStopBots) که درست این
// کار رو می‌کرد. نتیجه: یک رکورد یتیم برای همیشه در voiceWindows/voiceRooms
// (Map های درون‌حافظه‌ای) باقی می‌موند، برای هر lobby ای که این‌طوری خالی می‌شد.

jest.mock('../services/friend.service', () => ({
  sendFriendRequest: jest.fn(),
  respondToFriendRequest: jest.fn(),
  areFriends: jest.fn(),
}));

jest.mock('../services/clan.service', () => ({
  getClanDetails: jest.fn(),
  getClanMemberIds: jest.fn(),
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

// نکته‌ی مهم: برخلاف بقیه‌ی تست‌های socketHandler، این‌جا gameState.repository
// mock نمی‌شه - چون خودِ deleteRoom واقعی (روی یک fake Redis سبک) دقیقاً
// همون چیزیه که می‌خوایم رفتارش رو بسنجیم (کِی صدا زده می‌شه).
jest.mock('../services/gameState.repository', () => {
  const rooms = new Map();
  return {
    __rooms: rooms,
    getRoom: jest.fn(async (roomId) => rooms.get(roomId) || null),
    saveRoom: jest.fn(async (room) => {
      rooms.set(room.id, room);
    }),
    deleteRoom: jest.fn(async (roomId) => {
      rooms.delete(roomId);
    }),
    withRoomLock: jest.fn((roomId, fn) => fn()),
  };
});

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

const { getRoom, saveRoom, deleteRoom, __rooms } = require('../services/gameState.repository');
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

function makeFakeSocket(id, userId) {
  const handlers = {};
  return {
    id,
    userId,
    username: userId,
    handlers,
    emitted: [],
    on(event, handler) {
      handlers[event] = handler;
    },
    emit(event, payload) {
      this.emitted.push({ event, payload });
    },
    join() {},
    leave() {},
  };
}

const ROOM_ID = 'room-leave-cleanup-1';

describe('socketHandler - پاک‌سازی voiceService هنگام حذف کامل room در room:leave', () => {
  let io;
  let sockets;

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    __rooms.clear();

    await saveRoom({
      id: ROOM_ID,
      mode: 'CASUAL',
      status: 'WAITING',
      inviteCode: 'XYZ789',
      seats: makeSeats(),
      game: null,
    });

    sockets = [0, 1, 2, 3].map((seat) => makeFakeSocket(`socket-${seat}`, `human:seat-${seat}`));
    io = { sockets: { sockets: new Map(sockets.map((s) => [s.id, s])) } };
    sockets.forEach((s) => handleSocket(s, io));
    sockets.forEach((s, seat) => roomManager.trackSession(s.id, ROOM_ID, seat, s.userId));

    // یک پنجره‌ی ویس LOBBY باز می‌کنیم - دقیقاً همون چیزی که در یک لابی
    // خصوصی واقعی هم اتفاق می‌افته و باید بعد از حذف کامل room پاک بشه.
    voiceService.openVoiceWindow(ROOM_ID, 'LOBBY');
  });

  afterEach(() => {
    console.log.mockRestore();
    console.error.mockRestore();
    voiceService.destroyVoiceRoom(ROOM_ID);
  });

  test('بعد از این‌که همه با room:leave خارج بشن، deleteRoom صدا زده می‌شه و ردی از room در voiceService باقی نمی‌مونه', async () => {
    expect(voiceService.listTrackedRoomIds()).toContain(ROOM_ID);

    for (const socket of sockets) {
      await socket.handlers['room:leave']();
    }

    expect(deleteRoom).toHaveBeenCalledTimes(1);
    expect(await getRoom(ROOM_ID)).toBeNull();

    // خودِ فیکس: قبلاً این‌جا هنوز ROOM_ID تو voiceWindows/voiceRooms می‌موند
    expect(voiceService.listTrackedRoomIds()).not.toContain(ROOM_ID);
    expect(voiceService.isVoiceWindowOpen(ROOM_ID)).toBe(false);
  });

  test('اگه هنوز کسی تو room مونده باشه، deleteRoom صدا زده نمی‌شه و state ویس دست‌نخورده می‌مونه', async () => {
    await sockets[0].handlers['room:leave']();
    await sockets[1].handlers['room:leave']();

    expect(deleteRoom).not.toHaveBeenCalled();
    expect(voiceService.listTrackedRoomIds()).toContain(ROOM_ID);
  });
});
