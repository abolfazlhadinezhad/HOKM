// تست‌های unit برای invite.service.js (فاز ۱۱ - دعوت مستقیم به بازی خصوصی)

jest.mock('../services/friend.service', () => ({
  areFriends: jest.fn(),
}));

jest.mock('../services/gameState.repository', () => ({
  getRoom: jest.fn(),
}));

// room.service.js خودش مستقیم به Redis وصل می‌شه (در سطح ماژول) - برای این
// تست فقط به ثابت INVITABLE_MODES نیاز داریم، پس کل ماژول رو mock می‌کنیم تا
// جلوی تلاش برای اتصال واقعی Redis (که در محیط تست وجود نداره و می‌تونه باعث
// hang شدن بشه) گرفته بشه.
jest.mock('../services/room.service', () => ({
  INVITABLE_MODES: ['CASUAL', 'PRIVATE'],
}));

const friendService = require('../services/friend.service');
const { getRoom } = require('../services/gameState.repository');
const inviteService = require('../services/invite.service');

beforeEach(() => {
  jest.clearAllMocks();
});

function makeRoom(overrides = {}) {
  return {
    id: 'room1',
    inviteCode: 'ABC123',
    mode: 'CASUAL',
    status: 'WAITING',
    seats: [
      { seat: 0, userId: 'u1', isBot: false },
      { seat: 1, userId: null, isBot: false },
      { seat: 2, userId: null, isBot: false },
      { seat: 3, userId: null, isBot: false },
    ],
    ...overrides,
  };
}

describe('invite.service — inviteFriendToRoom', () => {
  test('دعوت خود کاربر رد می‌شه', async () => {
    await expect(
      inviteService.inviteFriendToRoom({ inviterId: 'u1', friendUserId: 'u1', roomId: 'room1' }),
    ).rejects.toThrow(/خودت/);
  });

  test('غیر دوست بودن رد می‌شه', async () => {
    friendService.areFriends.mockResolvedValue(false);
    await expect(
      inviteService.inviteFriendToRoom({ inviterId: 'u1', friendUserId: 'u2', roomId: 'room1' }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('room ناموجود: خطای ۴۰۴', async () => {
    friendService.areFriends.mockResolvedValue(true);
    getRoom.mockResolvedValue(null);
    await expect(
      inviteService.inviteFriendToRoom({ inviterId: 'u1', friendUserId: 'u2', roomId: 'ghost' }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test('room دیگه WAITING نیست: خطای ۴۰۹', async () => {
    friendService.areFriends.mockResolvedValue(true);
    getRoom.mockResolvedValue(makeRoom({ status: 'IN_PROGRESS' }));
    await expect(
      inviteService.inviteFriendToRoom({ inviterId: 'u1', friendUserId: 'u2', roomId: 'room1' }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  test('mode غیرقابل‌دعوت (RANKED): رد می‌شه', async () => {
    friendService.areFriends.mockResolvedValue(true);
    getRoom.mockResolvedValue(makeRoom({ mode: 'RANKED' }));
    await expect(
      inviteService.inviteFriendToRoom({ inviterId: 'u1', friendUserId: 'u2', roomId: 'room1' }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  test('room پره (بدون seat خالی): خطای ۴۰۹', async () => {
    friendService.areFriends.mockResolvedValue(true);
    getRoom.mockResolvedValue(
      makeRoom({
        seats: [
          { seat: 0, userId: 'u1', isBot: false },
          { seat: 1, userId: 'u3', isBot: false },
          { seat: 2, userId: 'u4', isBot: false },
          { seat: 3, userId: 'u5', isBot: false },
        ],
      }),
    );
    await expect(
      inviteService.inviteFriendToRoom({ inviterId: 'u1', friendUserId: 'u2', roomId: 'room1' }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  test('دعوت‌کننده خودش تو room نیست: رد می‌شه', async () => {
    friendService.areFriends.mockResolvedValue(true);
    getRoom.mockResolvedValue(makeRoom({ seats: [
      { seat: 0, userId: 'someone_else', isBot: false },
      { seat: 1, userId: null, isBot: false },
      { seat: 2, userId: null, isBot: false },
      { seat: 3, userId: null, isBot: false },
    ] }));
    await expect(
      inviteService.inviteFriendToRoom({ inviterId: 'u1', friendUserId: 'u2', roomId: 'room1' }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('دعوت موفق: payload کامل با inviteCode و mode برمی‌گرده', async () => {
    friendService.areFriends.mockResolvedValue(true);
    getRoom.mockResolvedValue(makeRoom());

    const { invitePayload } = await inviteService.inviteFriendToRoom({
      inviterId: 'u1',
      inviterDisplayName: 'بازیکن یک',
      friendUserId: 'u2',
      roomId: 'room1',
    });

    expect(invitePayload).toMatchObject({
      roomId: 'room1',
      inviteCode: 'ABC123',
      mode: 'CASUAL',
      fromUserId: 'u1',
      fromDisplayName: 'بازیکن یک',
    });
    expect(invitePayload.sentAt).toBeDefined();
  });
});
