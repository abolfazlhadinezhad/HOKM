// سرویس دعوت مستقیم به بازی خصوصی - فاز ۱۱ (اجتماعی و کلن)
//
// room های PRIVATE/CASUAL از قبل (فاز ۹) یک inviteCode دارن که کاربر می‌تونه
// دستی (مثلاً از طریق پیامک/تلگرام) به دوستش بده. چیزی که این فایل اضافه
// می‌کنه اینه که اگه دوست مورد نظر همین الان آنلاینه، به‌جای این‌که کد رو
// دستی جایی بفرسته، از داخل اپ یک دعوت مستقیم (real-time، با یک دکمه‌ی
// "پیوستن") بهش می‌فرسته - ارسال واقعی رویداد سوکت (که نیاز به دسترسی به io
// داره) در socketHandler.js انجام می‌شه؛ این سرویس فقط اعتبارسنجی و ساخت
// payload دعوت رو بر عهده داره تا socketHandler سبک و بدون منطق کسب‌وکار بمونه.

const friendService = require('./friend.service');
const { getRoom } = require('./gameState.repository');
const roomService = require('./room.service');

class InviteError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'InviteError';
    this.statusCode = statusCode;
  }
}

/**
 * دعوت مستقیم یک دوست به یک room موجود رو اعتبارسنجی می‌کنه و payload آماده‌ی
 * emit رو برمی‌گردونه. شرط‌ها:
 *   - فقط به دوستان قابل‌دعوته (جلوگیری از اسپم دعوت به غریبه‌ها)
 *   - room باید وجود داشته باشه، هنوز WAITING باشه، seat خالی داشته باشه،
 *     و از نوع INVITABLE_MODES باشه (CASUAL/PRIVATE - نه RANKED/AI)
 *
 * @returns {Promise<{room: object, invitePayload: object}>}
 */
async function inviteFriendToRoom({ inviterId, inviterDisplayName, friendUserId, roomId }) {
  if (inviterId === friendUserId) {
    throw new InviteError('نمی‌تونی خودت رو دعوت کنی');
  }

  const areFriends = await friendService.areFriends(inviterId, friendUserId);
  if (!areFriends) {
    throw new InviteError('فقط می‌تونی دوستانت رو به بازی دعوت کنی', 403);
  }

  const room = await getRoom(roomId);
  if (!room) {
    throw new InviteError('اتاق پیدا نشد', 404);
  }
  if (room.status !== 'WAITING') {
    throw new InviteError('این اتاق دیگه قابل‌پیوستن نیست', 409);
  }
  if (!roomService.INVITABLE_MODES.includes(room.mode)) {
    throw new InviteError('این نوع اتاق قابل‌دعوت نیست', 400);
  }

  const hasEmptySeat = room.seats.some((s) => s.userId === null);
  if (!hasEmptySeat) {
    throw new InviteError('اتاق پره', 409);
  }

  const inviterHasSeat = room.seats.some((s) => s.userId === inviterId);
  if (!inviterHasSeat) {
    throw new InviteError('فقط بازیکنان داخل اتاق می‌تونن دعوت بفرستن', 403);
  }

  const invitePayload = {
    roomId: room.id,
    inviteCode: room.inviteCode,
    mode: room.mode,
    fromUserId: inviterId,
    fromDisplayName: inviterDisplayName || null,
    sentAt: new Date().toISOString(),
  };

  return { room, invitePayload };
}

module.exports = {
  InviteError,
  inviteFriendToRoom,
};
