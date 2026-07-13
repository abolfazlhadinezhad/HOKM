// سرویس چت - فاز ۱۱ (اجتماعی و کلن)
// سه بستر چت پشتیبانی می‌شه:
//   - DIRECT: پیام خصوصی بین دو دوست - پایدار، در Postgres (ChatMessage) ذخیره می‌شه
//   - CLAN: پیام داخل چت کلن - پایدار، در Postgres (ChatMessage) ذخیره می‌شه
//   - GAME: پیام داخل یک room بازی - ephemeral، فقط در Redis (کنار خودِ room)
//     نگه‌داری می‌شه و با پاک‌شدن room از بین می‌ره؛ چون این پیام‌ها فقط برای
//     مدت بازی معنا دارن و لازم نیست تا ابد در دیتابیس اصلی بمونن.
//
// محدودیت طول پیام و حداکثر تعداد پیام نگه‌داشته‌شده برای هر context هم اینجا
// اعمال می‌شه - نه در لایه‌ی سوکت - تا اگه بعداً یک REST endpoint هم برای چت
// اضافه شد، همین قوانین بدون تکرار کد رعایت بشه.

const prisma = require('../config/prisma');
const redis = require('../config/redis');
const friendService = require('./friend.service');

class ChatError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'ChatError';
    this.statusCode = statusCode;
  }
}

const MAX_MESSAGE_LENGTH = 500;
const DEFAULT_HISTORY_LIMIT = 50;
const MAX_HISTORY_LIMIT = 100;

// چت داخل بازی: حداکثر تعداد پیام نگه‌داشته‌شده در Redis برای هر room (لیست
// حلقوی - قدیمی‌ترین‌ها با LTRIM دور ریخته می‌شن) و TTL هماهنگ با TTL خودِ
// room در gameState.repository.js (اگه room زودتر پاک بشه، این key هم با
// همون منطق TTL به‌مرور منقضی می‌شه؛ عمداً یک import متقابل به gameState.repository
// نساختیم تا وابستگی چرخه‌ای پیش نیاد - عدد اینجا صرفاً کپی همون مقداره).
const GAME_CHAT_MAX_MESSAGES = 200;
const GAME_CHAT_TTL_SECONDS = 60 * 60 * 6;

function assertValidBody(body) {
  if (typeof body !== 'string' || body.trim().length === 0) {
    throw new ChatError('متن پیام نمی‌تونه خالی باشه');
  }
  if (body.length > MAX_MESSAGE_LENGTH) {
    throw new ChatError(`پیام نمی‌تونه بیشتر از ${MAX_MESSAGE_LENGTH} کاراکتر باشه`);
  }
}

// ----------------------------------------------------------------------------
// DIRECT (پیام خصوصی بین دوستان) - پایدار در Postgres
// ----------------------------------------------------------------------------

/**
 * کلید مکالمه‌ی DIRECT بین دو کاربر رو به شکل استاندارد (مرتب‌شده، با یک
 * جداکننده که در uuid ظاهر نمی‌شه) می‌سازه - صرف‌نظر از این‌که کی فرستنده‌ست،
 * همیشه یک conversationKey یکسان تولید می‌شه تا هر دو طرف با یک کوئری واحد
 * تاریخچه‌ی کامل مکالمه رو ببینن.
 */
function directConversationKey(userId1, userId2) {
  return [userId1, userId2].sort().join('::');
}

/**
 * یک پیام خصوصی می‌فرسته. فقط بین دو کاربری که با هم دوستن مجازه - این
 * محدودیت عمداً سخت‌گیرانه‌ست تا چت مستقیم به کانال اسپم/آزار غریبه‌ها تبدیل نشه.
 */
async function sendDirectMessage({ senderId, receiverId, body }) {
  if (senderId === receiverId) {
    throw new ChatError('نمی‌تونی به خودت پیام بفرستی');
  }
  assertValidBody(body);

  const areFriends = await friendService.areFriends(senderId, receiverId);
  if (!areFriends) {
    throw new ChatError('فقط با دوستانت می‌تونی چت کنی', 403);
  }

  const message = await prisma.chatMessage.create({
    data: {
      contextType: 'DIRECT',
      senderId,
      conversationKey: directConversationKey(senderId, receiverId),
      body: body.trim(),
    },
  });

  return message;
}

/**
 * تاریخچه‌ی مکالمه‌ی DIRECT بین دو کاربر (صفحه‌بندی‌شده، جدیدترین اول به‌صورت
 * پیش‌فرض از دیتابیس می‌آد، ولی برای نمایش در UI چت مرتب‌شده به قدیمی→جدید
 * برگردونده می‌شه - رفتار طبیعی‌ای که یک کلاینت چت انتظارش رو داره).
 */
async function getDirectHistory({ userId, otherUserId, limit = DEFAULT_HISTORY_LIMIT, before }) {
  const conversationKey = directConversationKey(userId, otherUserId);
  const take = Math.min(limit, MAX_HISTORY_LIMIT);

  const messages = await prisma.chatMessage.findMany({
    where: {
      contextType: 'DIRECT',
      conversationKey,
      ...(before ? { createdAt: { lt: new Date(before) } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take,
  });

  return messages.reverse();
}

/**
 * لیست مکالمات DIRECT اخیر کاربر (یک ردیف برای هر طرف مکالمه، با آخرین پیام) -
 * برای صفحه‌ی "پیام‌ها"ی اپ. چون ChatMessage رابطه‌ی صریح به «طرف دیگر» نداره
 * (فقط conversationKey)، بعد از fetch کردن آخرین پیام‌های هر conversationKey،
 * طرف مقابل رو از خودِ کلید استخراج می‌کنیم.
 */
async function listRecentDirectConversations({ userId, limit = 30 }) {
  // Postgres محض: یک raw query ساده برای گرفتن آخرین پیام هر conversationKey
  // که این کاربر توش شرکت داره، بدون نیاز به بارگذاری کل تاریخچه در حافظه.
  const rows = await prisma.$queryRaw`
    SELECT DISTINCT ON ("conversationKey") "id", "conversationKey", "senderId", "body", "createdAt"
    FROM "ChatMessage"
    WHERE "contextType" = 'DIRECT' AND "conversationKey" LIKE ${`%${userId}%`}
    ORDER BY "conversationKey", "createdAt" DESC
  `;

  // فیلتر دقیق سمت جاوااسکریپت (LIKE بالا فقط یک pre-filter تقریبیه؛ چون
  // conversationKey از دو uuid با "::" ساخته شده، substring match از نظر
  // تئوری می‌تونه به‌ندرت یک uuid دیگه رو هم matched کنه - این فیلتر دقیق
  // تضمین می‌کنه فقط مکالماتی که واقعاً userId توشونه برگردن).
  const relevant = rows.filter((r) => r.conversationKey.split('::').includes(userId));

  const otherUserIds = relevant.map((r) => r.conversationKey.split('::').find((id) => id !== userId));
  const users = await prisma.user.findMany({
    where: { id: { in: otherUserIds } },
    select: { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } },
  });
  const userById = new Map(users.map((u) => [u.id, u]));

  return relevant
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, limit)
    .map((r) => {
      const otherUserId = r.conversationKey.split('::').find((id) => id !== userId);
      const other = userById.get(otherUserId);
      return {
        userId: otherUserId,
        username: other?.username || null,
        displayName: other?.profile?.displayName || other?.username || null,
        avatarUrl: other?.profile?.avatarUrl || null,
        lastMessage: r.body,
        lastMessageAt: r.createdAt,
        lastMessageBySelf: r.senderId === userId,
      };
    });
}

// ----------------------------------------------------------------------------
// CLAN (چت داخل کلن) - پایدار در Postgres
// ----------------------------------------------------------------------------

/**
 * پیام در چت کلن می‌فرسته - فقط عضو همون کلن مجازه.
 */
async function sendClanMessage({ senderId, clanId, body }) {
  assertValidBody(body);

  const membership = await prisma.clanMember.findUnique({ where: { userId: senderId } });
  if (!membership || membership.clanId !== clanId) {
    throw new ChatError('عضو این کلن نیستی', 403);
  }

  return prisma.chatMessage.create({
    data: {
      contextType: 'CLAN',
      senderId,
      conversationKey: clanId,
      body: body.trim(),
    },
  });
}

/**
 * تاریخچه‌ی چت یک کلن (صفحه‌بندی‌شده، قدیمی→جدید). فقط عضو همون کلن مجاز به
 * خوندنه - همون قیدی که sendClanMessage روی ارسال اعمال می‌کنه، اینجا هم
 * روی خوندن رعایت می‌شه تا کسی با حدس‌زدن/داشتن clanId نتونه چت یک کلن که
 * عضوش نیست رو بخونه.
 */
async function getClanHistory({ requesterId, clanId, limit = DEFAULT_HISTORY_LIMIT, before }) {
  const membership = await prisma.clanMember.findUnique({ where: { userId: requesterId } });
  if (!membership || membership.clanId !== clanId) {
    throw new ChatError('عضو این کلن نیستی', 403);
  }

  const take = Math.min(limit, MAX_HISTORY_LIMIT);

  const messages = await prisma.chatMessage.findMany({
    where: {
      contextType: 'CLAN',
      conversationKey: clanId,
      ...(before ? { createdAt: { lt: new Date(before) } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take,
  });

  return messages.reverse();
}

// ----------------------------------------------------------------------------
// GAME (چت داخل یک room بازی) - ephemeral، فقط Redis
// ----------------------------------------------------------------------------

function gameChatKey(roomId) {
  return `hokm:room:${roomId}:chat`;
}

/**
 * یک پیام چت داخل بازی رو در Redis اضافه می‌کنه (لیست حلقوی - وقتی از
 * GAME_CHAT_MAX_MESSAGES بیشتر بشه، قدیمی‌ترین‌ها با LTRIM دور ریخته می‌شن).
 * برخلاف DIRECT/CLAN، اینجا نیازی به چک عضویت نیست - caller (socketHandler)
 * از قبل تضمین می‌کنه فقط کسی که واقعاً در room نشسته بتونه این رویداد رو
 * صدا بزنه (چون از طریق سوکتی میاد که roomManager.getSession داره).
 *
 * @returns {Promise<object>} پیام ذخیره‌شده (با timestamp) - برای broadcast مستقیم
 */
async function sendGameMessage({ roomId, seat, userId, displayName, body }) {
  assertValidBody(body);

  const message = {
    seat,
    userId,
    displayName: displayName || null,
    body: body.trim(),
    createdAt: new Date().toISOString(),
  };

  const key = gameChatKey(roomId);
  const multi = redis.multi();
  multi.rpush(key, JSON.stringify(message));
  multi.ltrim(key, -GAME_CHAT_MAX_MESSAGES, -1);
  multi.expire(key, GAME_CHAT_TTL_SECONDS);
  await multi.exec();

  return message;
}

/**
 * تاریخچه‌ی چت یک room (برای وقتی بازیکنی reconnect می‌کنه و می‌خواد پیام‌های
 * قبلی رو ببینه - نگاه کن به room:reconnect در socketHandler.js).
 */
async function getGameChatHistory({ roomId }) {
  const raw = await redis.lrange(gameChatKey(roomId), 0, -1);
  return raw.map((entry) => JSON.parse(entry));
}

module.exports = {
  ChatError,
  MAX_MESSAGE_LENGTH,
  directConversationKey,
  sendDirectMessage,
  getDirectHistory,
  listRecentDirectConversations,
  sendClanMessage,
  getClanHistory,
  sendGameMessage,
  getGameChatHistory,
};