// سرویس ویس‌چت - فاز ۱۲
//
// معماری: WebRTC با توپولوژی mesh کامل (peer-to-peer مستقیم بین همه‌ی
// بازیکنان یک room). چون هر room حکم حداکثر ۴ نفره، mesh (حداکثر ۶ اتصال
// دوطرفه‌ی همزمان) از نظر پهنای باند و پیچیدگی کاملاً قابل قبوله و نیازی به
// SFU/media server جداگانه نیست - این یعنی سمت بک‌اند فقط signaling رو انجام
// می‌ده (رد و بدل کردن SDP offer/answer و ICE candidate بین بازیکن‌ها) و
// خودِ جریان صدا هیچ‌وقت از سرور رد نمی‌شه.
//
// این فایل مسئول دو چیز جدا از signaling خودِ Socket.IO (که در socketHandler
// زندگی می‌کنه) هست:
//   ۱. نگه‌داری state عضویت/سکوت هر بازیکن در کانال صوتی هر room - in-memory،
//      دقیقاً مثل roomManager.js (نه در Redis) چون این state لحظه‌ای‌ست و با
//      ری‌استارت سرور بی‌اهمیت می‌شه (کلاینت‌ها با اتصال مجدد سوکت، دوباره
//      voice:join می‌زنن).
//   ۲. تولید پیکربندی ICE servers (STUN/TURN) از روی متغیرهای محیطی، تا
//      کلاینت اندروید بدون هاردکد کردن آدرس TURN، این تنظیمات رو از سرور بگیره.

// roomId -> Map<userId, { seat: number, muted: boolean, speaking: boolean }>
const voiceRooms = new Map();

function getOrCreateVoiceRoom(roomId) {
  let participants = voiceRooms.get(roomId);
  if (!participants) {
    participants = new Map();
    voiceRooms.set(roomId, participants);
  }
  return participants;
}

/**
 * بازیکن رو به کانال صوتی یک room اضافه می‌کنه (اگه از قبل عضو بود، فقط
 * seat رو به‌روز می‌کنه - مثلاً بعد از reconnect).
 * @returns {Array<{userId, seat, muted, speaking}>} لیست کامل شرکت‌کنندگان کانال بعد از join
 */
function joinVoice({ roomId, userId, seat }) {
  const participants = getOrCreateVoiceRoom(roomId);
  const existing = participants.get(userId);
  participants.set(userId, {
    seat,
    muted: existing?.muted || false,
    speaking: false,
  });
  return listParticipants(roomId);
}

/**
 * بازیکن رو از کانال صوتی خارج می‌کنه. اگه بعد از خروج، کانال خالی شد، کلاً
 * پاک می‌شه (جلوگیری از نشتی حافظه‌ی Map برای room های تمام‌شده).
 * @returns {boolean} true اگه واقعاً عضو بود و حذف شد
 */
function leaveVoice({ roomId, userId }) {
  const participants = voiceRooms.get(roomId);
  if (!participants || !participants.has(userId)) return false;

  participants.delete(userId);
  if (participants.size === 0) {
    voiceRooms.delete(roomId);
  }
  return true;
}

/**
 * کل کانال صوتی یک room رو پاک می‌کنه - برای وقتی خودِ room حذف می‌شه
 * (پایان بازی، خالی شدن از انسان و...) تا حافظه بی‌دلیل نگه داشته نشه.
 */
function clearVoiceRoom(roomId) {
  voiceRooms.delete(roomId);
}

function isInVoice({ roomId, userId }) {
  const participants = voiceRooms.get(roomId);
  return Boolean(participants && participants.has(userId));
}

/**
 * وضعیت میکروفون (قطع/وصل) یک بازیکن رو تغییر می‌ده.
 * @returns {boolean} false اگه بازیکن اصلاً عضو کانال نبود (کالر باید خطا بده)
 */
function setMuted({ roomId, userId, muted }) {
  const participants = voiceRooms.get(roomId);
  const participant = participants?.get(userId);
  if (!participant) return false;

  participant.muted = Boolean(muted);
  if (participant.muted) participant.speaking = false;
  return true;
}

/**
 * نشانگر «در حال صحبت» رو به‌روز می‌کنه (کلاینت با VAD محلی خودش تشخیص
 * می‌ده و این رویداد رو می‌فرسته - سرور هیچ پردازش صوتی‌ای انجام نمی‌ده).
 * بازیکن بی‌صدا (muted) نمی‌تونه speaking=true بشه.
 */
function setSpeaking({ roomId, userId, speaking }) {
  const participants = voiceRooms.get(roomId);
  const participant = participants?.get(userId);
  if (!participant) return false;

  participant.speaking = participant.muted ? false : Boolean(speaking);
  return true;
}

function listParticipants(roomId) {
  const participants = voiceRooms.get(roomId);
  if (!participants) return [];
  return [...participants.entries()].map(([userId, state]) => ({
    userId,
    seat: state.seat,
    muted: state.muted,
    speaking: state.speaking,
  }));
}

/**
 * پیکربندی ICE servers رو از روی متغیرهای محیطی می‌سازه. STUN عمومی گوگل
 * همیشه به‌عنوان fallback اضافه می‌شه (برای NAT های ساده کافیه)؛ TURN فقط
 * وقتی در .env تنظیم شده باشه اضافه می‌شه - TURN برای شبکه‌های محدودتر
 * (مثلاً NAT متقارن، یا محدودیت‌های شبکه‌ای ایران) لازمه که STUN به‌تنهایی
 * کافی نیست.
 */
function getIceServers() {
  const iceServers = [{ urls: ['stun:stun.l.google.com:19302'] }];

  const turnUrl = process.env.TURN_SERVER_URL;
  if (turnUrl) {
    iceServers.push({
      urls: turnUrl.split(',').map((u) => u.trim()),
      username: process.env.TURN_SERVER_USERNAME || undefined,
      credential: process.env.TURN_SERVER_CREDENTIAL || undefined,
    });
  }

  return iceServers;
}

module.exports = {
  joinVoice,
  leaveVoice,
  clearVoiceRoom,
  isInVoice,
  setMuted,
  setSpeaking,
  listParticipants,
  getIceServers,
};
