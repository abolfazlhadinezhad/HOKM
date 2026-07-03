// سرویس مدیریت اتاق (Room) بازی حکم
// مسئولیت: ساخت اتاق، پیوستن/خروج بازیکن، و شروع بازی وقتی ۴ نفر کامل شدن.
// state اتاق در Redis نگه‌داری می‌شه (از طریق gameState.repository).
//
// این سرویس هنوز به Socket.IO وصل نیست (فاز ۵) - فقط توابع خالص/async قابل تست هستن.

const { v4: uuidv4 } = require('uuid');
const {
  saveRoom,
  getRoom,
  getRoomIdByInviteCode,
  deleteRoom,
} = require('./gameState.repository');
const { HokmRoundEngine, PLAYERS_COUNT } = require('../game/hokm');

class RoomError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'RoomError';
    this.statusCode = statusCode;
  }
}

function generateInviteCode() {
  // کد ۶ کاراکتری خوانا (بدون کاراکترهای مشابه مثل 0/O یا 1/I)
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

/**
 * ساخت یک اتاق جدید. سازنده به‌صورت خودکار روی seat صفر می‌شینه.
 * @param {object} params
 * @param {string} params.creatorUserId
 * @param {string} [params.creatorDisplayName]
 * @param {'CASUAL'|'RANKED'|'PRIVATE'|'AI'} [params.mode]
 */
async function createRoom({ creatorUserId, creatorDisplayName, mode = 'CASUAL' }) {
  if (!creatorUserId) {
    throw new RoomError('creatorUserId الزامیه');
  }

  const room = {
    id: uuidv4(),
    inviteCode: generateInviteCode(),
    mode,
    status: 'WAITING', // WAITING -> IN_PROGRESS -> FINISHED
    createdAt: new Date().toISOString(),
    seats: [
      { seat: 0, userId: creatorUserId, displayName: creatorDisplayName || null, isBot: false },
      { seat: 1, userId: null, displayName: null, isBot: false },
      { seat: 2, userId: null, displayName: null, isBot: false },
      { seat: 3, userId: null, displayName: null, isBot: false },
    ],
    game: null, // snapshot موتور بازی، بعد از start پر می‌شه
  };

  await saveRoom(room);
  return room;
}

async function requireRoom(roomId) {
  const room = await getRoom(roomId);
  if (!room) {
    throw new RoomError('اتاق پیدا نشد', 404);
  }
  return room;
}

/**
 * پیوستن یک بازیکن به اولین seat خالی اتاق
 */
async function joinRoom({ roomId, userId, displayName }) {
  const room = await requireRoom(roomId);

  if (room.status !== 'WAITING') {
    throw new RoomError('این اتاق دیگه پذیرای بازیکن جدید نیست');
  }

  const alreadySeated = room.seats.find((s) => s.userId === userId);
  if (alreadySeated) {
    return room; // idempotent - قبلاً نشسته
  }

  const emptySeat = room.seats.find((s) => s.userId === null && !s.isBot);
  if (!emptySeat) {
    throw new RoomError('اتاق پره', 409);
  }

  emptySeat.userId = userId;
  emptySeat.displayName = displayName || null;

  await saveRoom(room);
  return room;
}

/**
 * پیوستن با کد دعوت (برای اتاق‌های PRIVATE)
 */
async function joinRoomByInviteCode({ inviteCode, userId, displayName }) {
  const roomId = await getRoomIdByInviteCode(inviteCode);
  if (!roomId) {
    throw new RoomError('کد دعوت نامعتبره یا منقضی شده', 404);
  }
  return joinRoom({ roomId, userId, displayName });
}

/**
 * خروج بازیکن از اتاق. اگه اتاق خالی بشه، حذف می‌شه.
 */
async function leaveRoom({ roomId, userId }) {
  const room = await requireRoom(roomId);

  const seat = room.seats.find((s) => s.userId === userId);
  if (!seat) {
    throw new RoomError('این بازیکن تو این اتاق نیست', 404);
  }

  seat.userId = null;
  seat.displayName = null;

  const isEmpty = room.seats.every((s) => s.userId === null);
  if (isEmpty) {
    await deleteRoom(room.id, room.inviteCode);
    return null;
  }

  // اگه بازی در جریان بود و یکی رفت، فعلاً فقط وضعیت اتاق رو علامت می‌زنیم
  // (منطق دقیق جایگزینی با ربات یا لغو بازی، فاز ۵/۸ هست)
  if (room.status === 'IN_PROGRESS') {
    room.status = 'ABANDONED';
  }

  await saveRoom(room);
  return room;
}

/**
 * شروع بازی وقتی هر ۴ seat پر شده باشه. یک HokmRoundEngine جدید می‌سازه،
 * فاز تعیین حاکم رو اجرا می‌کنه، و snapshot رو در room ذخیره می‌کنه.
 */
async function startGame({ roomId }) {
  const room = await requireRoom(roomId);

  if (room.status !== 'WAITING') {
    throw new RoomError('این اتاق قبلاً شروع شده یا تموم شده');
  }

  const filledSeats = room.seats.filter((s) => s.userId !== null || s.isBot);
  if (filledSeats.length !== PLAYERS_COUNT) {
    throw new RoomError(`برای شروع بازی باید هر ${PLAYERS_COUNT} صندلی پر باشه`);
  }

  const engine = new HokmRoundEngine();
  const { hakemSeat, revealSequence } = engine.dealForHakem();

  room.status = 'IN_PROGRESS';
  room.game = engine.toJSON();

  await saveRoom(room);

  return { room, hakemSeat, revealSequence };
}

module.exports = {
  RoomError,
  generateInviteCode,
  createRoom,
  requireRoom,
  joinRoom,
  joinRoomByInviteCode,
  leaveRoom,
  startGame,
};