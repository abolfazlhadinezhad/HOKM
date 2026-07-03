// لایه‌ی دسترسی به Redis برای state زنده‌ی اتاق‌ها و بازی‌های حکم
// این فایل فقط مسئول serialize/deserialize و خواندن/نوشتن روی Redis هست؛
// هیچ منطق قانون بازی اینجا نیست (اون تو src/game/hokm هست).

const redis = require('../config/redis');

const ROOM_TTL_SECONDS = 60 * 60 * 6; // اتاق‌های بی‌فعالیت بعد از ۶ ساعت از Redis پاک می‌شن

function roomKey(roomId) {
  return `hokm:room:${roomId}`;
}

function roomCodeIndexKey(inviteCode) {
  return `hokm:room:by-code:${inviteCode}`;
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
};