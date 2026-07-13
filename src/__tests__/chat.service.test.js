// تست‌های unit برای chat.service.js (فاز ۱۱ - اجتماعی و کلن)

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

jest.mock('../services/friend.service', () => ({
  areFriends: jest.fn(),
}));

// از همون fakeRedis helper موجود پروژه استفاده می‌کنیم تا رفتار واقعی
// rpush/ltrim/expire/lrange (نه فقط mock سطحی) راستی‌آزمایی بشه.
const FakeRedis = require('./helpers/fakeRedis');
const mockFakeRedisInstance = new FakeRedis();
jest.mock('../config/redis', () => mockFakeRedisInstance);

const prisma = require('../config/prisma');
const friendService = require('../services/friend.service');
const chatService = require('../services/chat.service');

beforeEach(() => {
  jest.clearAllMocks();
  mockFakeRedisInstance.__reset();
});

describe('chat.service — directConversationKey', () => {
  test('صرف‌نظر از ترتیب ورودی، همیشه یک کلید یکسان تولید می‌کنه', () => {
    expect(chatService.directConversationKey('u1', 'u2')).toBe(chatService.directConversationKey('u2', 'u1'));
  });
});

describe('chat.service — sendDirectMessage', () => {
  test('پیام به خود کاربر رد می‌شه', async () => {
    await expect(
      chatService.sendDirectMessage({ senderId: 'u1', receiverId: 'u1', body: 'سلام' }),
    ).rejects.toThrow(/به خودت/);
  });

  test('پیام خالی رد می‌شه', async () => {
    friendService.areFriends.mockResolvedValue(true);
    await expect(
      chatService.sendDirectMessage({ senderId: 'u1', receiverId: 'u2', body: '   ' }),
    ).rejects.toThrow(/خالی/);
  });

  test('پیام بیش از حد طولانی رد می‌شه', async () => {
    const longBody = 'ا'.repeat(501);
    await expect(
      chatService.sendDirectMessage({ senderId: 'u1', receiverId: 'u2', body: longBody }),
    ).rejects.toThrow(/500 کاراکتر/);
  });

  test('غریبه‌ها (غیر دوست) نمی‌تونن پیام بدن', async () => {
    friendService.areFriends.mockResolvedValue(false);
    await expect(
      chatService.sendDirectMessage({ senderId: 'u1', receiverId: 'u2', body: 'سلام' }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('پیام موفق: با conversationKey مرتب‌شده در Postgres ذخیره می‌شه', async () => {
    friendService.areFriends.mockResolvedValue(true);
    prisma.chatMessage.create.mockResolvedValue({ id: 'm1', body: 'سلام' });

    await chatService.sendDirectMessage({ senderId: 'u2', receiverId: 'u1', body: '  سلام  ' });

    expect(prisma.chatMessage.create).toHaveBeenCalledWith({
      data: {
        contextType: 'DIRECT',
        senderId: 'u2',
        conversationKey: 'u1::u2', // مرتب‌شده صرف‌نظر از این‌که u2 فرستنده بوده
        body: 'سلام', // trim شده
      },
    });
  });
});

describe('chat.service — getDirectHistory', () => {
  test('نتایج از دیتابیس (نزولی) به ترتیب زمانی صحیح (صعودی) برگردونده می‌شه', async () => {
    prisma.chatMessage.findMany.mockResolvedValue([
      { id: 'm2', createdAt: new Date('2026-01-02') },
      { id: 'm1', createdAt: new Date('2026-01-01') },
    ]);

    const messages = await chatService.getDirectHistory({ userId: 'u1', otherUserId: 'u2' });

    expect(messages.map((m) => m.id)).toEqual(['m1', 'm2']);
    expect(prisma.chatMessage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ contextType: 'DIRECT', conversationKey: 'u1::u2' }),
        orderBy: { createdAt: 'desc' },
      }),
    );
  });

  test('limit به سقف MAX_HISTORY_LIMIT (۱۰۰) محدود می‌شه', async () => {
    prisma.chatMessage.findMany.mockResolvedValue([]);
    await chatService.getDirectHistory({ userId: 'u1', otherUserId: 'u2', limit: 500 });

    expect(prisma.chatMessage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 100 }),
    );
  });
});

describe('chat.service — sendClanMessage', () => {
  test('عضو نبودن در کلن مورد نظر رد می‌شه', async () => {
    prisma.clanMember.findUnique.mockResolvedValue(null);
    await expect(
      chatService.sendClanMessage({ senderId: 'u1', clanId: 'clan1', body: 'سلام' }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('عضو کلن دیگه‌ای بودن (نه همینی که پیام می‌فرسته) رد می‌شه', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({ userId: 'u1', clanId: 'clan_other' });
    await expect(
      chatService.sendClanMessage({ senderId: 'u1', clanId: 'clan1', body: 'سلام' }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('پیام موفق: با conversationKey=clanId ذخیره می‌شه', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({ userId: 'u1', clanId: 'clan1' });
    prisma.chatMessage.create.mockResolvedValue({ id: 'm1', body: 'سلام کلن' });

    await chatService.sendClanMessage({ senderId: 'u1', clanId: 'clan1', body: 'سلام کلن' });

    expect(prisma.chatMessage.create).toHaveBeenCalledWith({
      data: { contextType: 'CLAN', senderId: 'u1', conversationKey: 'clan1', body: 'سلام کلن' },
    });
  });
});

describe('chat.service — Game chat (Redis)', () => {
  test('پیام ذخیره می‌شه و با lrange قابل‌بازیابیه', async () => {
    const message = await chatService.sendGameMessage({
      roomId: 'room1',
      seat: 0,
      userId: 'u1',
      displayName: 'بازیکن یک',
      body: 'سلام بچه‌ها',
    });

    expect(message.body).toBe('سلام بچه‌ها');
    expect(message.seat).toBe(0);

    const history = await chatService.getGameChatHistory({ roomId: 'room1' });
    expect(history).toHaveLength(1);
    expect(history[0].body).toBe('سلام بچه‌ها');
  });

  test('چند پیام به ترتیب درست (قدیمی -> جدید) نگه‌داشته می‌شن', async () => {
    await chatService.sendGameMessage({ roomId: 'room2', seat: 0, userId: 'u1', body: 'پیام اول' });
    await chatService.sendGameMessage({ roomId: 'room2', seat: 1, userId: 'u2', body: 'پیام دوم' });

    const history = await chatService.getGameChatHistory({ roomId: 'room2' });
    expect(history.map((m) => m.body)).toEqual(['پیام اول', 'پیام دوم']);
  });

  test('پیام خالی رد می‌شه', async () => {
    await expect(
      chatService.sendGameMessage({ roomId: 'room3', seat: 0, userId: 'u1', body: '' }),
    ).rejects.toThrow(/خالی/);
  });

  test('room های متفاوت تاریخچه‌ی مجزا دارن', async () => {
    await chatService.sendGameMessage({ roomId: 'roomA', seat: 0, userId: 'u1', body: 'در روم آ' });
    await chatService.sendGameMessage({ roomId: 'roomB', seat: 0, userId: 'u2', body: 'در روم ب' });

    const historyA = await chatService.getGameChatHistory({ roomId: 'roomA' });
    const historyB = await chatService.getGameChatHistory({ roomId: 'roomB' });

    expect(historyA).toHaveLength(1);
    expect(historyA[0].body).toBe('در روم آ');
    expect(historyB).toHaveLength(1);
    expect(historyB[0].body).toBe('در روم ب');
  });
});
