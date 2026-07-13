// تست‌های unit برای chat.service.js (فاز ۱۱ - اجتماعی و کلن)
// prisma و redis و friend.service به‌طور کامل mock می‌شن.

jest.mock('../config/prisma', () => ({
  chatMessage: {
    create: jest.fn(),
    findMany: jest.fn(),
  },
  clanMember: {
    findUnique: jest.fn(),
  },
  user: {
    findMany: jest.fn(),
  },
  $queryRaw: jest.fn(),
}));

jest.mock('../config/redis', () => ({
  multi: jest.fn(),
  lrange: jest.fn(),
}));

jest.mock('../services/friend.service', () => ({
  areFriends: jest.fn(),
}));

const prisma = require('../config/prisma');
const redis = require('../config/redis');
const friendService = require('../services/friend.service');
const chatService = require('../services/chat.service');

beforeEach(() => {
  jest.clearAllMocks();
});

describe('chat.service — directConversationKey', () => {
  test('صرف‌نظر از ترتیب ورودی، همیشه یک کلید یکسان (مرتب‌شده) می‌سازه', () => {
    const key1 = chatService.directConversationKey('userB', 'userA');
    const key2 = chatService.directConversationKey('userA', 'userB');
    expect(key1).toBe(key2);
    expect(key1).toBe('userA::userB');
  });
});

describe('chat.service — sendDirectMessage', () => {
  test('فرستادن پیام به خود کاربر رد می‌شه', async () => {
    await expect(
      chatService.sendDirectMessage({ senderId: 'u1', receiverId: 'u1', body: 'سلام' }),
    ).rejects.toThrow(/به خودت/);
  });

  test('پیام خالی رد می‌شه', async () => {
    await expect(
      chatService.sendDirectMessage({ senderId: 'u1', receiverId: 'u2', body: '   ' }),
    ).rejects.toThrow(/خالی/);
  });

  test('پیام بیش از حد طولانی رد می‌شه', async () => {
    const longBody = 'a'.repeat(501);
    await expect(
      chatService.sendDirectMessage({ senderId: 'u1', receiverId: 'u2', body: longBody }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  test('اگه دو کاربر دوست نباشن: خطای ۴۰۳', async () => {
    friendService.areFriends.mockResolvedValue(false);

    await expect(
      chatService.sendDirectMessage({ senderId: 'u1', receiverId: 'u2', body: 'سلام' }),
    ).rejects.toMatchObject({ statusCode: 403 });

    expect(prisma.chatMessage.create).not.toHaveBeenCalled();
  });

  test('پیام معتبر بین دو دوست: با conversationKey مرتب‌شده و contextType=DIRECT ذخیره می‌شه', async () => {
    friendService.areFriends.mockResolvedValue(true);
    prisma.chatMessage.create.mockResolvedValue({ id: 'msg1', body: 'سلام دوست من' });

    const result = await chatService.sendDirectMessage({ senderId: 'u2', receiverId: 'u1', body: '  سلام دوست من  ' });

    expect(prisma.chatMessage.create).toHaveBeenCalledWith({
      data: {
        contextType: 'DIRECT',
        senderId: 'u2',
        conversationKey: 'u1::u2',
        body: 'سلام دوست من',
      },
    });
    expect(result.id).toBe('msg1');
  });
});

describe('chat.service — getDirectHistory', () => {
  test('نتایج از دیتابیس به ترتیب قدیمی→جدید برمی‌گردن (reverse نسبت به کوئری)', async () => {
    prisma.chatMessage.findMany.mockResolvedValue([
      { id: 'm2', createdAt: new Date('2026-01-02') },
      { id: 'm1', createdAt: new Date('2026-01-01') },
    ]);

    const result = await chatService.getDirectHistory({ userId: 'u1', otherUserId: 'u2' });

    expect(prisma.chatMessage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ contextType: 'DIRECT', conversationKey: 'u1::u2' }),
        orderBy: { createdAt: 'desc' },
      }),
    );
    expect(result.map((m) => m.id)).toEqual(['m1', 'm2']);
  });

  test('limit بیشتر از MAX_HISTORY_LIMIT به سقف محدود می‌شه', async () => {
    prisma.chatMessage.findMany.mockResolvedValue([]);

    await chatService.getDirectHistory({ userId: 'u1', otherUserId: 'u2', limit: 9999 });

    expect(prisma.chatMessage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: chatService.MAX_MESSAGE_LENGTH > 0 ? 100 : 100 }),
    );
  });

  test('پارامتر before به شرط createdAt < before تبدیل می‌شه', async () => {
    prisma.chatMessage.findMany.mockResolvedValue([]);
    const before = '2026-05-01T00:00:00.000Z';

    await chatService.getDirectHistory({ userId: 'u1', otherUserId: 'u2', before });

    expect(prisma.chatMessage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ createdAt: { lt: new Date(before) } }),
      }),
    );
  });
});

describe('chat.service — sendClanMessage', () => {
  test('عضو کلن نیست: خطای ۴۰۳', async () => {
    prisma.clanMember.findUnique.mockResolvedValue(null);

    await expect(
      chatService.sendClanMessage({ senderId: 'u1', clanId: 'clan1', body: 'سلام' }),
    ).rejects.toMatchObject({ statusCode: 403 });

    expect(prisma.chatMessage.create).not.toHaveBeenCalled();
  });

  test('عضو یک کلن دیگه‌ست (نه clanId هدف): خطای ۴۰۳', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({ clanId: 'clan2' });

    await expect(
      chatService.sendClanMessage({ senderId: 'u1', clanId: 'clan1', body: 'سلام' }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('عضو واقعی کلن: پیام با contextType=CLAN و conversationKey=clanId ذخیره می‌شه', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({ clanId: 'clan1' });
    prisma.chatMessage.create.mockResolvedValue({ id: 'msg1' });

    await chatService.sendClanMessage({ senderId: 'u1', clanId: 'clan1', body: 'سلام کلن' });

    expect(prisma.chatMessage.create).toHaveBeenCalledWith({
      data: {
        contextType: 'CLAN',
        senderId: 'u1',
        conversationKey: 'clan1',
        body: 'سلام کلن',
      },
    });
  });

  test('پیام خالی حتی برای عضو واقعی رد می‌شه', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({ clanId: 'clan1' });
    await expect(
      chatService.sendClanMessage({ senderId: 'u1', clanId: 'clan1', body: '' }),
    ).rejects.toThrow(/خالی/);
  });
});

describe('chat.service — getClanHistory', () => {
  test('غیر عضو اجازه‌ی خوندن تاریخچه‌ی کلن رو نداره: خطای ۴۰۳', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({ clanId: 'clan2' });

    await expect(
      chatService.getClanHistory({ requesterId: 'u1', clanId: 'clan1' }),
    ).rejects.toMatchObject({ statusCode: 403 });

    expect(prisma.chatMessage.findMany).not.toHaveBeenCalled();
  });

  test('عضو واقعی: تاریخچه به ترتیب قدیمی→جدید برمی‌گرده', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({ clanId: 'clan1' });
    prisma.chatMessage.findMany.mockResolvedValue([
      { id: 'm2', createdAt: new Date('2026-01-02') },
      { id: 'm1', createdAt: new Date('2026-01-01') },
    ]);

    const result = await chatService.getClanHistory({ requesterId: 'u1', clanId: 'clan1' });

    expect(result.map((m) => m.id)).toEqual(['m1', 'm2']);
  });
});

describe('chat.service — sendGameMessage (Redis / ephemeral)', () => {
  test('پیام خالی رد می‌شه و به Redis دست نمی‌زنه', async () => {
    await expect(
      chatService.sendGameMessage({ roomId: 'room1', seat: 0, userId: 'u1', body: '' }),
    ).rejects.toThrow(/خالی/);
    expect(redis.multi).not.toHaveBeenCalled();
  });

  test('پیام معتبر: rpush + ltrim + expire روی کلید room اجرا می‌شه', async () => {
    const multiMock = {
      rpush: jest.fn().mockReturnThis(),
      ltrim: jest.fn().mockReturnThis(),
      expire: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    };
    redis.multi.mockReturnValue(multiMock);

    const message = await chatService.sendGameMessage({
      roomId: 'room1',
      seat: 2,
      userId: 'u1',
      displayName: 'بازیکن یک',
      body: '  سلام همبازی  ',
    });

    expect(redis.multi).toHaveBeenCalled();
    expect(multiMock.rpush).toHaveBeenCalledWith(
      'hokm:room:room1:chat',
      expect.stringContaining('سلام همبازی'),
    );
    expect(multiMock.ltrim).toHaveBeenCalledWith('hokm:room:room1:chat', -200, -1);
    expect(multiMock.expire).toHaveBeenCalledWith('hokm:room:room1:chat', 60 * 60 * 6);
    expect(multiMock.exec).toHaveBeenCalled();

    expect(message.body).toBe('سلام همبازی');
    expect(message.seat).toBe(2);
    expect(message.userId).toBe('u1');
  });

  test('عضویت/دوستی چک نمی‌شه (مسئولیت caller/socketHandler هست)', async () => {
    const multiMock = {
      rpush: jest.fn().mockReturnThis(),
      ltrim: jest.fn().mockReturnThis(),
      expire: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    };
    redis.multi.mockReturnValue(multiMock);

    await chatService.sendGameMessage({ roomId: 'room1', seat: 0, userId: 'u1', body: 'سلام' });

    expect(friendService.areFriends).not.toHaveBeenCalled();
    expect(prisma.clanMember.findUnique).not.toHaveBeenCalled();
  });
});

describe('chat.service — getGameChatHistory', () => {
  test('پیام‌های Redis پارس شده و به ترتیب همون لیست برگردونده می‌شن', async () => {
    redis.lrange.mockResolvedValue([
      JSON.stringify({ seat: 0, body: 'سلام' }),
      JSON.stringify({ seat: 1, body: 'درود' }),
    ]);

    const history = await chatService.getGameChatHistory({ roomId: 'room1' });

    expect(redis.lrange).toHaveBeenCalledWith('hokm:room:room1:chat', 0, -1);
    expect(history).toEqual([
      { seat: 0, body: 'سلام' },
      { seat: 1, body: 'درود' },
    ]);
  });
});