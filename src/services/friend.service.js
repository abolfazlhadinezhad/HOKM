// سرویس دوستی - فاز ۱۱ (اجتماعی و کلن)
// مسئولیت: ارسال/قبول/رد درخواست دوستی، لیست دوستان، حذف دوستی، بلاک کردن.
//
// دو مدل جدا در schema برای این کار هست:
//   - FriendRequest: خودِ درخواست، با یک status (PENDING/ACCEPTED/DECLINED/BLOCKED)
//   - Friendship: رابطه‌ی نهایی و متقارن، فقط بعد از قبول یک درخواست ساخته می‌شه
// این جدایی برای اینه که کوئری "لیست دوستان من" با یک جدول ساده و مستقیم
// (Friendship) سریع باشه، بدون نیاز به فیلتر کردن FriendRequest بر اساس status
// و ادغام دو طرف (sender/receiver) در هر بار خوندن.

const prisma = require('../config/prisma');

class FriendError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'FriendError';
    this.statusCode = statusCode;
  }
}

/**
 * یک جفت (userAId, userBId) رو به شکل استاندارد (مرتب‌شده) درمی‌آره - چون
 * Friendship جهت نداره ولی ستون‌های userAId/userBId در دیتابیس مرتبند، این
 * تابع تضمین می‌کنه صرف‌نظر از این‌که کی درخواست‌دهنده بوده، همیشه یک ردیف
 * یکتا برای هر جفت کاربر داشته باشیم (کمک به @@unique([userAId, userBId])).
 */
function orderedPair(id1, id2) {
  return id1 < id2 ? [id1, id2] : [id2, id1];
}

/**
 * آیا دو کاربر از قبل دوست هم هستن.
 */
async function areFriends(userId1, userId2) {
  const [userAId, userBId] = orderedPair(userId1, userId2);
  const friendship = await prisma.friendship.findUnique({
    where: { userAId_userBId: { userAId, userBId } },
  });
  return !!friendship;
}

/**
 * درخواست دوستی می‌فرسته. اگه از قبل دوست باشن، یا یک درخواست PENDING بین
 * همین دو نفر (در هر جهتی) وجود داشته باشه، خطا می‌ده. اگه طرف مقابل قبلاً
 * (در جهت عکس) به این کاربر درخواست داده و هنوز PENDING باشه، به‌جای ساخت
 * یک درخواست تکراری، همون درخواست قدیمی رو خودکار قبول می‌کنیم - چون در عمل
 * یعنی هر دو نفر می‌خوان دوست بشن (رفتار طبیعی‌تر از این‌که کاربر یک خطای
 * گیج‌کننده ببینه).
 */
async function sendFriendRequest({ senderId, receiverId }) {
  if (senderId === receiverId) {
    throw new FriendError('نمی‌تونی به خودت درخواست دوستی بفرستی');
  }

  const receiver = await prisma.user.findUnique({ where: { id: receiverId } });
  if (!receiver) {
    throw new FriendError('کاربر مورد نظر پیدا نشد', 404);
  }

  if (await areFriends(senderId, receiverId)) {
    throw new FriendError('از قبل با این کاربر دوست هستید', 409);
  }

  // درخواست معکوس (طرف مقابل قبلاً به من درخواست داده) - خودکار قبول کن
  const reverseRequest = await prisma.friendRequest.findUnique({
    where: { senderId_receiverId: { senderId: receiverId, receiverId: senderId } },
  });
  if (reverseRequest && reverseRequest.status === 'PENDING') {
    return respondToFriendRequest({ requestId: reverseRequest.id, receiverId: senderId, accept: true });
  }

  const existing = await prisma.friendRequest.findUnique({
    where: { senderId_receiverId: { senderId, receiverId } },
  });

  if (existing) {
    if (existing.status === 'PENDING') {
      throw new FriendError('درخواست دوستی قبلاً ارسال شده و منتظر پاسخه', 409);
    }
    if (existing.status === 'BLOCKED') {
      throw new FriendError('امکان ارسال درخواست به این کاربر نیست', 403);
    }
    // DECLINED قبلی - اجازه‌ی تلاش دوباره بده (رکورد قبلی رو به PENDING برگردون)
    const updated = await prisma.friendRequest.update({
      where: { id: existing.id },
      data: { status: 'PENDING', respondedAt: null },
    });
    return { request: updated, autoAccepted: false };
  }

  const request = await prisma.friendRequest.create({
    data: { senderId, receiverId, status: 'PENDING' },
  });

  return { request, autoAccepted: false };
}

/**
 * به یک درخواست دوستی دریافتی پاسخ می‌ده (قبول یا رد). فقط گیرنده‌ی واقعی
 * درخواست (receiverId) مجاز به پاسخه. در صورت قبول، یک Friendship متقارن هم
 * ساخته می‌شه (اتمی - در یک transaction با آپدیت وضعیت درخواست).
 *
 * @returns {Promise<{request: object, autoAccepted?: boolean, friendship?: object}>}
 */
async function respondToFriendRequest({ requestId, receiverId, accept }) {
  const request = await prisma.friendRequest.findUnique({ where: { id: requestId } });
  if (!request) {
    throw new FriendError('درخواست دوستی پیدا نشد', 404);
  }
  if (request.receiverId !== receiverId) {
    throw new FriendError('اجازه‌ی پاسخ به این درخواست رو نداری', 403);
  }
  if (request.status !== 'PENDING') {
    throw new FriendError('این درخواست قبلاً پاسخ داده شده', 409);
  }

  if (!accept) {
    const declined = await prisma.friendRequest.update({
      where: { id: requestId },
      data: { status: 'DECLINED', respondedAt: new Date() },
    });
    return { request: declined };
  }

  const [userAId, userBId] = orderedPair(request.senderId, request.receiverId);

  const result = await prisma.$transaction(async (tx) => {
    const updatedRequest = await tx.friendRequest.update({
      where: { id: requestId },
      data: { status: 'ACCEPTED', respondedAt: new Date() },
    });

    const friendship = await tx.friendship.upsert({
      where: { userAId_userBId: { userAId, userBId } },
      update: {},
      create: { userAId, userBId },
    });

    return { updatedRequest, friendship };
  });

  return { request: result.updatedRequest, friendship: result.friendship };
}

/**
 * کاربری که درخواست فرستاده می‌تونه قبل از پاسخ گیرنده، درخواستش رو لغو کنه.
 */
async function cancelFriendRequest({ requestId, senderId }) {
  const request = await prisma.friendRequest.findUnique({ where: { id: requestId } });
  if (!request) return null;
  if (request.senderId !== senderId) {
    throw new FriendError('اجازه‌ی لغو این درخواست رو نداری', 403);
  }
  if (request.status !== 'PENDING') {
    throw new FriendError('این درخواست دیگه در وضعیت قابل‌لغو نیست', 409);
  }

  return prisma.friendRequest.delete({ where: { id: requestId } });
}

/**
 * لیست درخواست‌های دوستی دریافتی که هنوز منتظر پاسخن.
 */
async function listIncomingRequests({ userId }) {
  const requests = await prisma.friendRequest.findMany({
    where: { receiverId: userId, status: 'PENDING' },
    orderBy: { createdAt: 'desc' },
    include: {
      sender: { select: { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } } },
    },
  });

  // فرانت‌اند (FriendsPage.jsx) فیلدهای مسطح requestId/userId/username/displayName
  // رو مستقیم روی آبجکت می‌خونه، نه یک ردیف خام Prisma با id و sender تودرتو -
  // بدون این map، r.requestId همیشه undefined بود و acceptRequest(undefined)/
  // declineRequest(undefined) به سمت سرور می‌رفت (همون خطای «قبول درخواست»).
  return requests.map((r) => ({
    requestId: r.id,
    userId: r.sender.id,
    username: r.sender.username,
    displayName: r.sender.profile?.displayName || r.sender.username,
    avatarUrl: r.sender.profile?.avatarUrl || null,
    createdAt: r.createdAt,
  }));
}

/**
 * لیست درخواست‌های دوستی ارسالی که هنوز پاسخ داده نشدن.
 */
async function listOutgoingRequests({ userId }) {
  const requests = await prisma.friendRequest.findMany({
    where: { senderId: userId, status: 'PENDING' },
    orderBy: { createdAt: 'desc' },
    include: {
      receiver: { select: { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } } },
    },
  });

  return requests.map((r) => ({
    requestId: r.id,
    userId: r.receiver.id,
    username: r.receiver.username,
    displayName: r.receiver.profile?.displayName || r.receiver.username,
    avatarUrl: r.receiver.profile?.avatarUrl || null,
    createdAt: r.createdAt,
  }));
}

/**
 * لیست کامل دوستان کاربر.
 */
async function listFriends({ userId }) {
  const friendships = await prisma.friendship.findMany({
    where: { OR: [{ userAId: userId }, { userBId: userId }] },
    orderBy: { createdAt: 'desc' },
    include: {
      userA: { select: { id: true, username: true, lastLoginAt: true, profile: { select: { displayName: true, avatarUrl: true } } } },
      userB: { select: { id: true, username: true, lastLoginAt: true, profile: { select: { displayName: true, avatarUrl: true } } } },
    },
  });

  return friendships.map((f) => {
    const friend = f.userAId === userId ? f.userB : f.userA;
    return {
      friendshipId: f.id,
      since: f.createdAt,
      userId: friend.id,
      username: friend.username,
      displayName: friend.profile?.displayName || friend.username,
      avatarUrl: friend.profile?.avatarUrl || null,
      lastLoginAt: friend.lastLoginAt,
    };
  });
}

/**
 * دوستی بین دو کاربر رو قطع می‌کنه (هر دو طرف مجازن). درخواست دوستی مرتبط
 * (اگه هنوز به هر دلیلی مونده) هم حذف می‌شه تا امکان ارسال درخواست جدید در
 * آینده باز باشه.
 */
async function removeFriend({ userId, friendUserId }) {
  const [userAId, userBId] = orderedPair(userId, friendUserId);

  await prisma.$transaction(async (tx) => {
    await tx.friendship.deleteMany({ where: { userAId, userBId } });
    await tx.friendRequest.deleteMany({
      where: {
        OR: [
          { senderId: userId, receiverId: friendUserId },
          { senderId: friendUserId, receiverId: userId },
        ],
      },
    });
  });
}

/**
 * کاربری رو بلاک می‌کنه: دوستی موجود (اگه بود) قطع می‌شه و یک FriendRequest
 * با status=BLOCKED از blockerId به سمت blockedUserId ثبت می‌شه که جلوی
 * ارسال درخواست دوستی جدید از سمت blockedUserId رو می‌گیره (نگاه کن به
 * چک existing.status === 'BLOCKED' در sendFriendRequest - دقت کن که این چک
 * فقط جهت sender→receiver رو می‌بینه؛ یعنی فقط کسی که بلاک شده نمی‌تونه به
 * بلاک‌کننده درخواست بده، نه برعکس - بلاک‌کننده اگه بخواد بعداً می‌تونه خودش
 * دوباره درخواست بده).
 */
async function blockUser({ blockerId, blockedUserId }) {
  if (blockerId === blockedUserId) {
    throw new FriendError('نمی‌تونی خودت رو بلاک کنی');
  }

  const [userAId, userBId] = orderedPair(blockerId, blockedUserId);

  await prisma.$transaction(async (tx) => {
    await tx.friendship.deleteMany({ where: { userAId, userBId } });

    await tx.friendRequest.upsert({
      where: { senderId_receiverId: { senderId: blockerId, receiverId: blockedUserId } },
      update: { status: 'BLOCKED', respondedAt: new Date() },
      create: { senderId: blockerId, receiverId: blockedUserId, status: 'BLOCKED', respondedAt: new Date() },
    });

    // اگه یک درخواست دوستی PENDING از طرف بلاک‌شده به بلاک‌کننده وجود داشته، ردش کن
    await tx.friendRequest.updateMany({
      where: { senderId: blockedUserId, receiverId: blockerId, status: 'PENDING' },
      data: { status: 'DECLINED', respondedAt: new Date() },
    });
  });
}

/**
 * جست‌وجوی کاربر بر اساس username - برای این‌که کاربر بتونه با یوزرنیم (که
 * قابل‌دیدن و به‌اشتراک‌گذاریه) طرف مقابل رو پیدا کنه و درخواست دوستی بفرسته،
 * بدون این‌که مجبور باشه UUID خام کاربر رو دستی بگیره/بفرسته.
 *
 * وضعیت رابطه با هر نتیجه هم برمی‌گرده (NONE/FRIENDS/REQUEST_SENT/REQUEST_RECEIVED)
 * تا سمت کلاینت بشه دکمه‌ی درست (افزودن/در انتظار/از قبل دوست) رو نشون داد.
 */
async function searchUsers({ query, currentUserId, limit = 20 }) {
  if (!query || !query.trim()) return [];

  const users = await prisma.user.findMany({
    where: {
      username: { contains: query.trim(), mode: 'insensitive' },
      id: { not: currentUserId },
    },
    orderBy: { username: 'asc' },
    take: Math.min(limit, 50),
    select: {
      id: true,
      username: true,
      lastLoginAt: true,
      profile: { select: { displayName: true, avatarUrl: true } },
    },
  });

  if (users.length === 0) return [];

  const userIds = users.map((u) => u.id);

  const [friendships, outgoingRequests, incomingRequests] = await Promise.all([
    prisma.friendship.findMany({
      where: {
        OR: [
          { userAId: currentUserId, userBId: { in: userIds } },
          { userBId: currentUserId, userAId: { in: userIds } },
        ],
      },
    }),
    prisma.friendRequest.findMany({
      where: { senderId: currentUserId, receiverId: { in: userIds }, status: 'PENDING' },
    }),
    prisma.friendRequest.findMany({
      where: { senderId: { in: userIds }, receiverId: currentUserId, status: 'PENDING' },
    }),
  ]);

  const friendIds = new Set(friendships.map((f) => (f.userAId === currentUserId ? f.userBId : f.userAId)));
  const outgoingIds = new Set(outgoingRequests.map((r) => r.receiverId));
  const incomingRequestByUserId = new Map(incomingRequests.map((r) => [r.senderId, r.id]));

  return users.map((u) => {
    let relationship = 'NONE';
    let incomingRequestId = null;
    if (friendIds.has(u.id)) {
      relationship = 'FRIENDS';
    } else if (outgoingIds.has(u.id)) {
      relationship = 'REQUEST_SENT';
    } else if (incomingRequestByUserId.has(u.id)) {
      relationship = 'REQUEST_RECEIVED';
      incomingRequestId = incomingRequestByUserId.get(u.id);
    }

    return {
      userId: u.id,
      username: u.username,
      displayName: u.profile?.displayName || u.username,
      avatarUrl: u.profile?.avatarUrl || null,
      lastLoginAt: u.lastLoginAt,
      relationship,
      incomingRequestId,
    };
  });
}

module.exports = {
  FriendError,
  areFriends,
  searchUsers,
  sendFriendRequest,
  respondToFriendRequest,
  cancelFriendRequest,
  listIncomingRequests,
  listOutgoingRequests,
  listFriends,
  removeFriend,
  blockUser,
};
