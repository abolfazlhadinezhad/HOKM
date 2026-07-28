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

// roomId -> { open: boolean, reason: 'LOBBY'|'BETWEEN_ROUNDS'|'MATCH_OVER'|null, closeTimer: Timeout|null }
//
// «پنجره‌ی ویس» مستقل از عضویت واقعیه: حتی وقتی پنجره باز باشه، بازیکن فقط
// با voice:join صریح خودش وارد کانال می‌شه. اما وقتی پنجره بسته‌ست (وسط خودِ
// دست‌های بازی)، سرور اصلاً اجازه‌ی voice:join/voice:signal جدید رو نمی‌ده -
// این یعنی حتی اگه یک کلاینت مخرب بخواد signaling رو دستکاری کنه، بک‌اند
// خودش این قانون کسب‌وکاری («ویس فقط بین دست‌ها و اتاق‌انتظار») رو enforce
// می‌کنه، نه این‌که فقط به رعایت‌کردن کلاینت اعتماد کنه.
const voiceWindows = new Map();

function getWindow(roomId) {
  return voiceWindows.get(roomId) || { open: false, reason: null, closeTimer: null, expiresAt: null };
}

function clearCloseTimer(roomId) {
  const window = voiceWindows.get(roomId);
  if (window?.closeTimer) {
    clearTimeout(window.closeTimer);
    window.closeTimer = null;
  }
}

/**
 * پنجره‌ی ویس یک room رو باز می‌کنه.
 * @param {string} reason - 'LOBBY' (اتاق انتظار پرایوت - بدون تایمر، تا شروع
 *   بازی باز می‌مونه)، 'BETWEEN_ROUNDS' یا 'MATCH_OVER' (هر دو با تایمر خودکار).
 * @param {number|null} durationMs - اگه عدد باشه، بعد از این مدت پنجره خودکار
 *   بسته می‌شه و onClose صدا زده می‌شه؛ برای 'LOBBY' باید null باشه (خودِ
 *   game:start صریحاً closeVoiceWindow رو صدا می‌زنه، نه یک تایمر).
 * @param {Function|null} onClose - وقتی پنجره (خودکار، با تایمر) بسته شد صدا
 *   زده می‌شه؛ آرگومان اولش آرایه‌ی userId هایی‌ست که همون لحظه واقعاً عضو
 *   کانال ویس بودن و اخراج شدن (معمولاً برای فرستادن voice:peer_left به هرکدوم
 *   + broadcast کردن voice:window_closed به room استفاده می‌شه).
 */
function openVoiceWindow(roomId, reason, durationMs = null, onClose = null) {
  clearCloseTimer(roomId);

  const closeTimer = durationMs
    ? setTimeout(() => {
        const evictedUserIds = closeVoiceWindow(roomId);
        onClose?.(evictedUserIds);
      }, durationMs)
    : null;

  // expiresAt (نه durationMs خام) ذخیره می‌شه چون برای resend کردن
  // voice:window_open موقع room:reconnect به *باقیمانده‌ی* زمان نیاز داریم، نه
  // مدت اولیه - وگرنه کلاینتی که مثلاً ۷ ثانیه از یک پنجره‌ی ۱۰ثانیه‌ای رو از
  // دست داده (چون قطع بوده)، موقع وصل‌شدن دوباره یک شمارش‌معکوس ۱۰ثانیه‌ای کامل
  // می‌بینه.
  const expiresAt = durationMs ? Date.now() + durationMs : null;
  voiceWindows.set(roomId, { open: true, reason, closeTimer, expiresAt });
}

/**
 * پنجره‌ی ویس رو می‌بنده (اگه تایمر خودکاری در انتظار بود، لغوش می‌کنه) و
 * همه‌ی کسانی که همین الان در کانال ویس این room هستن رو خارج می‌کنه.
 * @returns {Array<string>} لیست userId هایی که واقعاً عضو ویس بودن و حذف شدن
 *   (کالر از این برای فرستادن voice:peer_left به هرکدوم استفاده می‌کنه).
 */
function closeVoiceWindow(roomId) {
  clearCloseTimer(roomId);
  voiceWindows.set(roomId, { open: false, reason: null, closeTimer: null, expiresAt: null });

  const evictedUserIds = listParticipants(roomId).map((p) => p.userId);
  clearVoiceRoom(roomId);
  return evictedUserIds;
}

function isVoiceWindowOpen(roomId) {
  return getWindow(roomId).open;
}

/**
 * اطلاعات کامل پنجره‌ی فعلی یک room رو برمی‌گردونه - برای resend کردن
 * voice:window_open موقع room:reconnect استفاده می‌شه (نگاه کن به
 * socketHandler.js). برخلاف isVoiceWindowOpen (که فقط boolean می‌ده)،
 * reason و remainingMs (زمان *باقیمانده*، نه مدت اولیه‌ی durationMs) رو هم
 * برمی‌گردونه تا کلاینت reconnect‌شده یک countdown درست (نه از نو شروع‌شده)
 * ببینه.
 * @returns {{ open: boolean, reason: string|null, remainingMs: number|null }}
 */
function getWindowInfo(roomId) {
  const window = getWindow(roomId);
  if (!window.open) {
    return { open: false, reason: null, remainingMs: null };
  }

  const remainingMs = window.expiresAt
    ? Math.max(0, window.expiresAt - Date.now())
    : null;

  return { open: true, reason: window.reason, remainingMs };
}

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
 * توجه: state پنجره (voiceWindows) رو پاک نمی‌کنه - اون مسئولیت جدای
 * openVoiceWindow/closeVoiceWindowه (که خودشون clearCloseTimer صدا می‌زنن)؛
 * اینجا فقط پاک‌کردنش رو هم اضافه می‌کنیم تا room های کاملاً حذف‌شده هیچ
 * ردی (نه در voiceRooms، نه در voiceWindows) باقی نذارن.
 */
function clearVoiceRoom(roomId) {
  voiceRooms.delete(roomId);
}

/** برای پاک‌سازی کامل هنگام حذف واقعی یک room (نه فقط بستن پنجره‌ی ویس). */
function destroyVoiceRoom(roomId) {
  clearCloseTimer(roomId);
  voiceWindows.delete(roomId);
  voiceRooms.delete(roomId);
}

/**
 * اتحاد roomId های ردیابی‌شده در هر دو Map (voiceRooms و voiceWindows) - برای
 * sweep دوره‌ای که room های حذف‌شده‌ی یتیم رو پیدا می‌کنه (نگاه کن به
 * sockets/index.js). خودِ این تابع Redis رو چک نمی‌کنه؛ فقط لیست کاندیدها رو
 * می‌ده.
 */
function listTrackedRoomIds() {
  const ids = new Set([...voiceRooms.keys(), ...voiceWindows.keys()]);
  return Array.from(ids);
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
  destroyVoiceRoom,
  listTrackedRoomIds,
  isInVoice,
  setMuted,
  setSpeaking,
  openVoiceWindow,
  closeVoiceWindow,
  isVoiceWindowOpen,
  getWindowInfo,
  listParticipants,
  getIceServers,
};