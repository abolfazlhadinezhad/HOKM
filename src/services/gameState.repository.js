// لایه‌ی دسترسی به Redis برای state زنده‌ی اتاق‌ها و بازی‌های حکم
// این فایل فقط مسئول serialize/deserialize و خواندن/نوشتن روی Redis هست؛
// هیچ منطق قانون بازی اینجا نیست (اون تو src/game/hokm هست).

const redis = require('../config/redis');
const { v4: uuidv4 } = require('uuid');

const ROOM_TTL_SECONDS = 60 * 60 * 6; // اتاق‌های بی‌فعالیت بعد از ۶ ساعت از Redis پاک می‌شن

function roomKey(roomId) {
  return `hokm:room:${roomId}`;
}

function roomCodeIndexKey(inviteCode) {
  return `hokm:room:by-code:${inviteCode}`;
}

// ----------------------------------------------------------------------------
// قفل انحصاری روی هر room (advisory lock)
// ----------------------------------------------------------------------------
// چون کل state یک room فقط یک JSON blob ساده تو Redis هست (نه چیزی مثل
// WATCH/CAS یا Lua atomic)، هر عملیات read-modify-write (پیوستن، خروج،
// جایگزینی ربات، شروع بازی، رها شدن رنک) بدون این قفل مستعد race «lost
// update» بود: دو عملیات هم‌زمان می‌تونستن همون snapshot قدیمی رو بخونن،
// هر دو تغییرشون رو روش اعمال کنن، و saveRoom آخری کامل جای اولی رو بگیره -
// مثلاً وقتی دو دوست هم‌زمان با یک کد دعوت PRIVATE می‌پیوندن، یکی‌شون بی‌سروصدا
// از room گم می‌شد چون seat مورد نظرش توسط saveRoom نفر دوم بازنویسی می‌شد.
const ROOM_LOCK_TTL_MS = 5000; // اگه holder کرش کنه، حداکثر این‌قدر room قفل‌مونده می‌مونه
const ROOM_LOCK_RETRY_DELAY_MS = 25;
const ROOM_LOCK_MAX_WAIT_MS = 3000;

function roomLockKey(roomId) {
  return `hokm:room:lock:${roomId}`;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function acquireRoomLock(roomId) {
  const lockKey = roomLockKey(roomId);
  const token = uuidv4();
  const deadline = Date.now() + ROOM_LOCK_MAX_WAIT_MS;

  for (;;) {
    // SET ... NX PX خودش یک دستور اتمیک Redis هست - «چک کن خالیه» و «بگیرش»
    // یک round-trip واحدن، پس این مرحله خودش race نداره.
    const acquired = await redis.set(lockKey, token, 'NX', 'PX', ROOM_LOCK_TTL_MS);
    if (acquired) return token;
    if (Date.now() >= deadline) {
      throw new Error('این room موقتاً مشغول یک تغییر دیگه‌ست - دوباره امتحان کن');
    }
    // eslint-disable-next-line no-await-in-loop
    await wait(ROOM_LOCK_RETRY_DELAY_MS);
  }
}

async function releaseRoomLock(roomId, token) {
  // فقط اگه هنوز خودمون صاحب قفلیم آزادش کنیم - اگه TTL ما تموم شده و یکی
  // دیگه در همین حین گرفتتش، نباید قفل اون یکی رو پاک کنیم.
  const lockKey = roomLockKey(roomId);
  const current = await redis.get(lockKey);
  if (current === token) {
    await redis.del(lockKey);
  }
}

/**
 * fn رو در قفل انحصاری همین room اجرا می‌کنه. هر تابعی تو room.service که
 * getRoom می‌خونه، تغییر می‌ده، و saveRoom می‌کنه باید کل این کار رو داخل
 * withRoomLock انجام بده تا با یک عملیات هم‌زمان دیگه روی همون room تداخل نکنه.
 */
async function withRoomLock(roomId, fn) {
  const token = await acquireRoomLock(roomId);
  try {
    return await fn();
  } finally {
    await releaseRoomLock(roomId, token);
  }
}

async function saveRoom(room) {
  const key = roomKey(room.id);
  await redis.set(key, JSON.stringify(room), 'EX', ROOM_TTL_SECONDS);

  if (room.inviteCode) {
    await redis.set(roomCodeIndexKey(room.inviteCode), room.id, 'EX', ROOM_TTL_SECONDS);
  }

  return room;
}

async function getRoom(roomId) {
  const raw = await redis.get(roomKey(roomId));
  return raw ? JSON.parse(raw) : null;
}

async function getRoomIdByInviteCode(inviteCode) {
  return redis.get(roomCodeIndexKey(inviteCode));
}

async function deleteRoom(roomId, inviteCode) {
  const multi = redis.multi();
  multi.del(roomKey(roomId));
  if (inviteCode) {
    multi.del(roomCodeIndexKey(inviteCode));
  }
  // چت داخل‌بازی (ephemeral، نگاه کن به chat.service.js) هم همینجا پاک می‌شه -
  // قبلاً فقط به TTL شش‌ساعته‌ی خودش متکی بود، درحالی‌که وقتی خودِ room از
  // بین می‌ره دیگه هیچ دلیلی نداره این کلید تا ۶ ساعت دیگه اشغال Redis بمونه.
  multi.del(`hokm:room:${roomId}:chat`);
  await multi.exec();
}

module.exports = {
  ROOM_TTL_SECONDS,
  saveRoom,
  getRoom,
  getRoomIdByInviteCode,
  deleteRoom,
  roomKey,
  roomCodeIndexKey,
  withRoomLock,
};