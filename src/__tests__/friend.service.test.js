// تست‌های unit برای friend.service.js (فاز ۱۱ - اجتماعی و کلن)
// prisma به‌طور کامل mock می‌شه.

jest.mock('../config/prisma', () => ({
  user: {
    findUnique: jest.fn(),
  },
  friendship: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    deleteMany: jest.fn(),
    upsert: jest.fn(),
  },
  friendRequest: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    delete: jest.fn(),
    deleteMany: jest.fn(),
    upsert: jest.fn(),
    findMany: jest.fn(),
  },
  $transaction: jest.fn(),
}));

const prisma = require('../config/prisma');
const friendService = require('../services/friend.service');

beforeEach(() => {
  jest.clearAllMocks();
});

describe('friend.service — areFriends', () => {
  test('جفت (userId1, userId2) رو صرف‌نظر از ترتیب ورودی، مرتب‌شده کوئری می‌کنه', async () => {
    prisma.friendship.findUnique.mockResolvedValue({ id: 'f1' });

    const result = await friendService.areFriends('userB', 'userA');

    expect(prisma.friendship.findUnique).toHaveBeenCalledWith({
      where: { userAId_userBId: { userAId: 'userA', userBId: 'userB' } },
    });
    expect(result).toBe(true);
  });

  test('وقتی رکوردی پیدا نشه، false برمی‌گردونه', async () => {
    prisma.friendship.findUnique.mockResolvedValue(null);
    const result = await friendService.areFriends('u1', 'u2');
    expect(result).toBe(false);
  });
});

describe('friend.service — sendFriendRequest', () => {
  test('ارسال به خود کاربر رد می‌شه', async () => {
    await expect(
      friendService.sendFriendRequest({ senderId: 'u1', receiverId: 'u1' }),
    ).rejects.toThrow(/نمی‌تونی به خودت/);
  });

  test('گیرنده‌ی ناموجود: خطای ۴۰۴', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(
      friendService.sendFriendRequest({ senderId: 'u1', receiverId: 'ghost' }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test('از قبل دوست هستن: خطای ۴۰۹', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u2' });
    prisma.friendship.findUnique.mockResolvedValue({ id: 'f1' });

    await expect(
      friendService.sendFriendRequest({ senderId: 'u1', receiverId: 'u2' }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  test('درخواست معکوس PENDING از قبل هست: خودکار قبول می‌شه (نه ساخت درخواست جدید)', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u2' });
    prisma.friendship.findUnique.mockResolvedValue(null);
    // درخواست معکوس (u2 -> u1) از قبل PENDING هست
    prisma.friendRequest.findUnique
      .mockResolvedValueOnce({ id: 'req_reverse', senderId: 'u2', receiverId: 'u1', status: 'PENDING' }) // reverseRequest lookup
      .mockResolvedValueOnce({ id: 'req_reverse', senderId: 'u2', receiverId: 'u1', status: 'PENDING' }); // داخل respondToFriendRequest

    prisma.$transaction.mockImplementation(async (fn) => {
      const tx = {
        friendRequest: { update: jest.fn().mockResolvedValue({ id: 'req_reverse', status: 'ACCEPTED' }) },
        friendship: { upsert: jest.fn().mockResolvedValue({ id: 'new_friendship' }) },
      };
      return fn(tx);
    });

    const result = await friendService.sendFriendRequest({ senderId: 'u1', receiverId: 'u2' });

    expect(result.friendship).toEqual({ id: 'new_friendship' });
    expect(prisma.friendRequest.create).not.toHaveBeenCalled();
  });

  test('درخواست تکراری PENDING (همون جهت): خطای ۴۰۹', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u2' });
    prisma.friendship.findUnique.mockResolvedValue(null);
    prisma.friendRequest.findUnique
      .mockResolvedValueOnce(null) // reverse
      .mockResolvedValueOnce({ id: 'req1', status: 'PENDING' }); // existing (same direction)

    await expect(
      friendService.sendFriendRequest({ senderId: 'u1', receiverId: 'u2' }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  test('گیرنده قبلاً بلاک کرده: خطای ۴۰۳', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u2' });
    prisma.friendship.findUnique.mockResolvedValue(null);
    prisma.friendRequest.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'req1', status: 'BLOCKED' });

    await expect(
      friendService.sendFriendRequest({ senderId: 'u1', receiverId: 'u2' }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('درخواست جدید (بدون سابقه) ساخته می‌شه', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u2' });
    prisma.friendship.findUnique.mockResolvedValue(null);
    prisma.friendRequest.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    prisma.friendRequest.create.mockResolvedValue({ id: 'req_new', status: 'PENDING' });

    const result = await friendService.sendFriendRequest({ senderId: 'u1', receiverId: 'u2' });

    expect(prisma.friendRequest.create).toHaveBeenCalledWith({
      data: { senderId: 'u1', receiverId: 'u2', status: 'PENDING' },
    });
    expect(result.request.status).toBe('PENDING');
  });
});

describe('friend.service — respondToFriendRequest', () => {
  test('درخواست ناموجود: خطای ۴۰۴', async () => {
    prisma.friendRequest.findUnique.mockResolvedValue(null);
    await expect(
      friendService.respondToFriendRequest({ requestId: 'ghost', receiverId: 'u1', accept: true }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test('کاربر گیرنده‌ی واقعی نیست: خطای ۴۰۳', async () => {
    prisma.friendRequest.findUnique.mockResolvedValue({ id: 'req1', receiverId: 'someoneElse', status: 'PENDING' });
    await expect(
      friendService.respondToFriendRequest({ requestId: 'req1', receiverId: 'u1', accept: true }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('قبلاً پاسخ داده شده: خطای ۴۰۹', async () => {
    prisma.friendRequest.findUnique.mockResolvedValue({ id: 'req1', receiverId: 'u1', status: 'ACCEPTED' });
    await expect(
      friendService.respondToFriendRequest({ requestId: 'req1', receiverId: 'u1', accept: true }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  test('رد کردن: فقط status به DECLINED آپدیت می‌شه، بدون transaction', async () => {
    prisma.friendRequest.findUnique.mockResolvedValue({ id: 'req1', receiverId: 'u1', senderId: 'u2', status: 'PENDING' });
    prisma.friendRequest.update.mockResolvedValue({ id: 'req1', status: 'DECLINED' });

    const result = await friendService.respondToFriendRequest({ requestId: 'req1', receiverId: 'u1', accept: false });

    expect(prisma.friendRequest.update).toHaveBeenCalledWith({
      where: { id: 'req1' },
      data: { status: 'DECLINED', respondedAt: expect.any(Date) },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(result.request.status).toBe('DECLINED');
  });

  test('قبول کردن: درخواست ACCEPTED می‌شه و Friendship متقارن (مرتب‌شده) ساخته می‌شه', async () => {
    prisma.friendRequest.findUnique.mockResolvedValue({ id: 'req1', receiverId: 'u1', senderId: 'u2', status: 'PENDING' });
    prisma.$transaction.mockImplementation(async (fn) => {
      const tx = {
        friendRequest: { update: jest.fn().mockResolvedValue({ id: 'req1', status: 'ACCEPTED' }) },
        friendship: { upsert: jest.fn().mockResolvedValue({ id: 'fs1', userAId: 'u1', userBId: 'u2' }) },
      };
      const result = await fn(tx);
      // بررسی این‌که userAId/userBId مرتب‌شده پاس داده شده (u1 < u2)
      expect(tx.friendship.upsert).toHaveBeenCalledWith({
        where: { userAId_userBId: { userAId: 'u1', userBId: 'u2' } },
        update: {},
        create: { userAId: 'u1', userBId: 'u2' },
      });
      return result;
    });

    const result = await friendService.respondToFriendRequest({ requestId: 'req1', receiverId: 'u1', accept: true });
    expect(result.friendship.id).toBe('fs1');
  });
});

describe('friend.service — cancelFriendRequest', () => {
  test('فقط فرستنده‌ی واقعی می‌تونه لغو کنه', async () => {
    prisma.friendRequest.findUnique.mockResolvedValue({ id: 'req1', senderId: 'u2', status: 'PENDING' });
    await expect(
      friendService.cancelFriendRequest({ requestId: 'req1', senderId: 'u1' }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('درخواست غیر-PENDING قابل‌لغو نیست', async () => {
    prisma.friendRequest.findUnique.mockResolvedValue({ id: 'req1', senderId: 'u1', status: 'ACCEPTED' });
    await expect(
      friendService.cancelFriendRequest({ requestId: 'req1', senderId: 'u1' }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  test('لغو موفق: delete صدا زده می‌شه', async () => {
    prisma.friendRequest.findUnique.mockResolvedValue({ id: 'req1', senderId: 'u1', status: 'PENDING' });
    prisma.friendRequest.delete.mockResolvedValue({ id: 'req1' });

    await friendService.cancelFriendRequest({ requestId: 'req1', senderId: 'u1' });
    expect(prisma.friendRequest.delete).toHaveBeenCalledWith({ where: { id: 'req1' } });
  });
});

describe('friend.service — listFriends', () => {
  test('برای هر friendship، طرف مقابل کاربر جاری رو استخراج می‌کنه (نه خودش)', async () => {
    prisma.friendship.findMany.mockResolvedValue([
      {
        id: 'fs1',
        createdAt: new Date('2026-01-01'),
        userAId: 'u1',
        userBId: 'u2',
        userA: { id: 'u1', username: 'me', lastLoginAt: null, profile: null },
        userB: { id: 'u2', username: 'friend2', lastLoginAt: null, profile: { displayName: 'دوست دو', avatarUrl: null } },
      },
      {
        id: 'fs2',
        createdAt: new Date('2026-01-02'),
        userAId: 'u3',
        userBId: 'u1',
        userA: { id: 'u3', username: 'friend3', lastLoginAt: null, profile: null },
        userB: { id: 'u1', username: 'me', lastLoginAt: null, profile: null },
      },
    ]);

    const friends = await friendService.listFriends({ userId: 'u1' });

    expect(friends).toHaveLength(2);
    expect(friends[0].userId).toBe('u2');
    expect(friends[0].displayName).toBe('دوست دو');
    expect(friends[1].userId).toBe('u3');
    expect(friends[1].displayName).toBe('friend3'); // بدون profile - fallback به username
  });
});

describe('friend.service — listIncomingRequests', () => {
  test('هر درخواست رو به شکل مسطح با requestId/userId/username/displayName برمی‌گردونه (نه ردیف خام Prisma با id/sender تودرتو)', async () => {
    prisma.friendRequest.findMany.mockResolvedValue([
      {
        id: 'req1',
        createdAt: new Date('2026-01-01'),
        sender: { id: 'u2', username: 'ali', profile: { displayName: 'علی', avatarUrl: 'a.png' } },
      },
      {
        id: 'req2',
        createdAt: new Date('2026-01-02'),
        sender: { id: 'u3', username: 'reza', profile: null },
      },
    ]);

    const requests = await friendService.listIncomingRequests({ userId: 'u1' });

    expect(prisma.friendRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { receiverId: 'u1', status: 'PENDING' } }),
    );
    expect(requests).toHaveLength(2);
    expect(requests[0]).toMatchObject({ requestId: 'req1', userId: 'u2', username: 'ali', displayName: 'علی', avatarUrl: 'a.png' });
    // بدون profile - fallback به username، و بدون id خام Prisma
    expect(requests[1]).toMatchObject({ requestId: 'req2', userId: 'u3', username: 'reza', displayName: 'reza', avatarUrl: null });
    expect(requests[1].id).toBeUndefined();
    expect(requests[1].sender).toBeUndefined();
  });
});

describe('friend.service — listOutgoingRequests', () => {
  test('هر درخواست رو به شکل مسطح با requestId/userId/username/displayName برمی‌گردونه', async () => {
    prisma.friendRequest.findMany.mockResolvedValue([
      {
        id: 'req5',
        createdAt: new Date('2026-01-03'),
        receiver: { id: 'u9', username: 'sara', profile: { displayName: 'سارا', avatarUrl: null } },
      },
    ]);

    const requests = await friendService.listOutgoingRequests({ userId: 'u1' });

    expect(prisma.friendRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { senderId: 'u1', status: 'PENDING' } }),
    );
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ requestId: 'req5', userId: 'u9', username: 'sara', displayName: 'سارا' });
    expect(requests[0].id).toBeUndefined();
    expect(requests[0].receiver).toBeUndefined();
  });
});

describe('friend.service — removeFriend', () => {
  test('friendship و درخواست‌های مرتبط (هر دو جهت) حذف می‌شن', async () => {
    prisma.$transaction.mockImplementation(async (fn) => {
      const tx = {
        friendship: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
        friendRequest: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      };
      await fn(tx);
      expect(tx.friendship.deleteMany).toHaveBeenCalledWith({
        where: { userAId: 'u1', userBId: 'u2' },
      });
      expect(tx.friendRequest.deleteMany).toHaveBeenCalledWith({
        where: {
          OR: [
            { senderId: 'u1', receiverId: 'u2' },
            { senderId: 'u2', receiverId: 'u1' },
          ],
        },
      });
    });

    await friendService.removeFriend({ userId: 'u1', friendUserId: 'u2' });
    expect(prisma.$transaction).toHaveBeenCalled();
  });
});

describe('friend.service — blockUser', () => {
  test('بلاک کردن خود کاربر رد می‌شه', async () => {
    await expect(friendService.blockUser({ blockerId: 'u1', blockedUserId: 'u1' })).rejects.toThrow(/خودت/);
  });

  test('friendship حذف می‌شه و FriendRequest با status=BLOCKED ثبت می‌شه', async () => {
    prisma.$transaction.mockImplementation(async (fn) => {
      const tx = {
        friendship: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
        friendRequest: {
          upsert: jest.fn().mockResolvedValue({ id: 'req1', status: 'BLOCKED' }),
          updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        },
      };
      await fn(tx);
      expect(tx.friendRequest.upsert).toHaveBeenCalledWith({
        where: { senderId_receiverId: { senderId: 'u1', receiverId: 'u2' } },
        update: { status: 'BLOCKED', respondedAt: expect.any(Date) },
        create: { senderId: 'u1', receiverId: 'u2', status: 'BLOCKED', respondedAt: expect.any(Date) },
      });
    });

    await friendService.blockUser({ blockerId: 'u1', blockedUserId: 'u2' });
    expect(prisma.$transaction).toHaveBeenCalled();
  });
});
