// Core socket event handlers — maps Socket.IO events to room/game operations
// This is a thin adapter layer: all game logic lives in src/game/hokm/,
// all room state lives in Redis via room.service.js.

const roomService = require('../services/room.service');
const { saveRoom, getRoom, deleteRoom, withRoomLock } = require('../services/gameState.repository');
const { HokmMatchEngine, PHASES, PLAYERS_COUNT } = require('../game/hokm');
const roomManager = require('./roomManager');
const { scheduleBotTurnsIfNeeded } = require('./botRunner');
const { finalizeMatchOver } = require('./matchFinalizer');
const rankService = require('../services/rank.service');
const matchmakingService = require('../services/matchmaking.service');
const matchRewardService = require('../services/matchReward.service');
const friendService = require('../services/friend.service');
const clanService = require('../services/clan.service');
const clanWarService = require('../services/clanWar.service');
const chatService = require('../services/chat.service');
const inviteService = require('../services/invite.service');
const voiceService = require('../services/voice.service');
const tutorialSessionManager = require('./tutorialSessionManager');
const { USER_SEAT: TUTORIAL_USER_SEAT } = require('../game/hokm/tutorial/script');

// فاصله‌ی مکث بین کارت‌های پیاپیِ ربات‌های ساکت آموزش (tutorial:play_card) -
// همون منطق CARD_PLAYED_TO_TRICK_RESULT_DELAY_MS/TRICK_RESULT_TO_STATE_DELAY_MS
// پایین‌تر (برای بازی واقعی) رو با یک عدد ساده‌تر برای آموزش تکرار می‌کنه؛
// چون سناریوی آموزش کوتاهه و همیشه یکسانه، نیازی به دو تایمر جدا نیست.
const TUTORIAL_BOT_TURN_DELAY_MS = 700;

const RECONNECT_TIMEOUT_MS = 60 * 1000; // 60 seconds to reconnect before seat is freed

// فاصله‌ی زمانی بین رویدادهای پی‌درپی یک اکشن (کارت زده شد -> نتیجه‌ی دست ->
// state جدید) تا کلاینت فرصت واقعی رندر هر مرحله رو داشته باشه - وگرنه وقتی
// دست چهارم (آخرین کارت یک trick) زده می‌شه، همه‌ی رویدادها همون تیک اجرا
// می‌شن و UI عملاً کارت آخر رو هیچ‌وقت نشون نمی‌ده.
const CARD_PLAYED_TO_TRICK_RESULT_DELAY_MS = 500;
const TRICK_RESULT_TO_STATE_DELAY_MS = 500;
// مکث بین پایان یک دور (ست) و شروع خودکار دور بعدی - وقت کافی برای دیدن
// نتیجه‌ی دور روی صفحه‌ی «پایان دور» قبل از این‌که کارت‌های جدید پخش بشن.
const NEXT_ROUND_DELAY_MS = 1000;

// مدت بازبودن ویس‌چت بین دو دور (ست) متوالی - در طول بازی، ویس‌چت فقط همین
// بازه رو باز می‌مونه (نه در طول خودِ بازی/PLAYING) تا مزاحم تمرکز بازیکنا
// نشه، ولی بین دورها فرصت گپ کوتاه بدن. توجه: این عدد از NEXT_ROUND_DELAY_MS
// (که فقط انیمیشن/UI رو کنترل می‌کنه) کاملاً جداست - دور بعدی همچنان طبق
// NEXT_ROUND_DELAY_MS شروع می‌شه، ولی پنجره‌ی ویس مستقل از اون با تایمر خودش
// (VOICE_WINDOW_BETWEEN_ROUNDS_MS) دقیقاً ۱۰ ثانیه بعد از شروعش بسته می‌شه -
// حتی اگه دور جدید زودتر شروع بشه، صداها تا پایان همون ۱۰ ثانیه قطع نمی‌شن.
const VOICE_WINDOW_BETWEEN_ROUNDS_MS = 10 * 1000;
// مدت بازبودن ویس‌چت بعد از پایان کل بازی (match) - در matchFinalizer.js
// تعریف شده (همون‌جا که match_over نهایی‌سازی می‌شه)، نه اینجا.

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// roomId+seat → timeout handle، برای جایگزینی خودکار بازیکن غایب با ربات
// وقتی یک بازیکن در وسط بازی قطع می‌شه، این تایمر شروع می‌شه؛ اگه قبل از
// اتمامش (room:reconnect) برنگرده، صندلی‌اش با ربات پر می‌شه.
const disconnectTimers = new Map();

function disconnectTimerKey(roomId, seat) {
  return `${roomId}:${seat}`;
}

function clearDisconnectTimer(roomId, seat) {
  const key = disconnectTimerKey(roomId, seat);
  const handle = disconnectTimers.get(key);
  if (handle) {
    clearTimeout(handle);
    disconnectTimers.delete(key);
  }
}

/**
 * وقتی یک بازیکن حین بازی (status IN_PROGRESS) دیگه در روم نیست - چه با
 * قطع اتصال طولانی (بعد از تایمر ۶۰ ثانیه‌ای) چه با room:leave آگاهانه - این
 * تابع تصمیم می‌گیره چیکار کنه:
 *   - CASUAL/AI/PRIVATE → صندلی با ربات پر می‌شه، بازی ادامه پیدا می‌کنه.
 *   - RANKED → هیچ رباتی جایگزین نمی‌شه؛ بازی فوری با باخت تیم بازیکن غایب
 *     تموم می‌شه و نتیجه (شامل تغییر ELO) طبق همون فلوی matchOver ثبت و
 *     اطلاع‌رسانی می‌شه - دقیقاً انگار بازی به‌صورت طبیعی تموم شده.
 * در هر دو حالت، اگه دیگه هیچ انسانی تو room نمونده باشه، room پاک می‌شه.
 */
async function handlePlayerAbsence(io, roomId, seat) {
  const room = await getRoom(roomId);
  if (!room || room.status !== 'IN_PROGRESS') return;

  if (roomService.shouldReplaceWithBotOnAbsence(room)) {
    const updatedRoom = await roomService.replaceAbsentPlayerWithBot({
      roomId,
      seat,
      difficulty: roomService.DEFAULT_BOT_DIFFICULTY,
    });

    if (!updatedRoom) return;

    if (roomService.isRoomAllBots(updatedRoom)) {
      // دیگه هیچ انسانی تو این روم نمونده - بی‌فایده‌ست بازی ربات-به-ربات
      // رو تا ابد روی سرور اجرا نگه داریم.
      await deleteRoomAndStopBots(io, roomId, updatedRoom.inviteCode);
    } else {
      broadcastRoomState(io, roomId, updatedRoom);
      triggerBots(io, roomId);
    }
    return;
  }

  // RANKED: بازی رو با باخت تیم بازیکن غایب فوری می‌بندیم - بدون جایگزینی ربات.
  const abandoned = await roomService.abandonRankedRoom({ roomId, absentSeat: seat });
  if (!abandoned) return;

  const { room: finishedRoom, winningTeam } = abandoned;

  // امتیاز نهایی رو نمی‌دونیم (بازی نیمه‌کاره موند)، پس setsWon واقعی رو از
  // آخرین snapshot موتور بازی می‌خونیم تا لااقل چیزی معنادار در تاریخچه ثبت بشه.
  let setsWon = { 0: 0, 1: 0 };
  try {
    if (finishedRoom.game) {
      const engine = HokmMatchEngine.fromJSON(finishedRoom.game);
      if (engine.setsWon) setsWon = { ...engine.setsWon };
    }
  } catch (err) {
    // اگه snapshot به هر دلیلی قابل‌خوندن نبود، همون صفر-صفر رو نگه می‌داریم -
    // مهم‌تر از دقتِ امتیاز نیمه‌کاره، ثبت درست برد/باخت و ELO است.
  }

  // نکته‌ی کارایی: همون فیکس matchFinalizer.js - رنک و پاداش سکه مستقلن،
  // پس هم‌زمان اجرا می‌شن نه پشت‌سرهم (نگاه کن به توضیح مشابه اونجا).
  const durationSeconds = finishedRoom.game?.startedAt
    ? Math.round((Date.now() - new Date(finishedRoom.game.startedAt).getTime()) / 1000)
    : undefined;

  const [rankOutcome, rewardOutcome] = await Promise.all([
    rankService
      .applyRankedMatchResult({
        roomId,
        seats: finishedRoom.seats,
        winningTeam,
        setsWon,
        durationSeconds,
      })
      .then((applied) => applied.playerResults)
      .catch((err) => {
        console.error(`[Rank] خطا در ثبت نتیجه‌ی رنک برای room رها‌شده ${roomId}:`, err);
        return null;
      }),

    // پاداش سکه به بازیکن(های) انسانی که تا آخر موندن - بازیکنی که رها کرده
    // (abandonedSeat) از پاداش مستثناست.
    matchRewardService
      .awardMatchRewards({
        roomId,
        mode: finishedRoom.mode,
        seats: finishedRoom.seats,
        winningTeam,
        abandonedSeat: seat,
      })
      .catch((err) => {
        console.error(`[MatchReward] خطا در واریز پاداش برای room رها‌شده ${roomId}:`, err);
        return null;
      }),
  ]);

  const rankResults = rankOutcome;
  const coinRewards = rewardOutcome;

  const sockets = roomManager.getRoomSockets(roomId);
  for (const sid of sockets) {
    const sio = io.sockets.sockets.get(sid);
    if (sio) {
      sio.emit('game:match_over', {
        winningTeam,
        setsWon,
        abandoned: true,
        abandonedSeat: seat,
        rankChanges: rankResults,
        coinRewards,
      });
    }
  }
}

/**
 * توابع broadcast رو به‌عنوان یک آبجکت واحد بسته‌بندی می‌کنه تا بشه بدون
 * circular import به botRunner پاس داد.
 */
function makeBroadcastFns(io) {
  return {
    broadcastGameState: (ioArg, roomId, preloadedRoom) => broadcastGameState(ioArg, roomId, preloadedRoom),
    broadcastRoomState: (ioArg, roomId, preloadedRoom) => broadcastRoomState(ioArg, roomId, preloadedRoom),
    emitToRoom: (roomId, event, payload) => {
      const sockets = roomManager.getRoomSockets(roomId);
      for (const sid of sockets) {
        const sio = io.sockets.sockets.get(sid);
        if (sio) sio.emit(event, payload);
      }
    },
  };
}

/**
 * بعد از هر broadcast مهم صدا زده می‌شه تا اگه نوبت بعدی مال یک ربات باشه،
 * خودکار اجرا بشه. خطاهای احتمالی رو فقط لاگ می‌کنه تا کل فلو کرش نکنه.
 */
function triggerBots(io, roomId) {
  scheduleBotTurnsIfNeeded(io, roomId, makeBroadcastFns(io)).catch((err) => {
    console.error(`[BotRunner] خطا در اجرای نوبت ربات برای room ${roomId}:`, err);
  });
}

/**
 * وقتی دیگه هیچ انسانی تو یک روم نمونده (همه‌ی seat ها ربات شدن)، روم رو کامل
 * از Redis پاک می‌کنه تا بازی ربات-به-ربات تا ابد روی سرور اجرا نمونه. هر
 * تایمر disconnect باقی‌مانده برای این روم رو هم لغو می‌کنه. اگه سوکتی هنوز
 * (به‌اشتباه یا به‌خاطر race) به این روم وصل باشه، از room:state خالی مطلع می‌شه.
 */
async function deleteRoomAndStopBots(io, roomId, inviteCode) {
  for (const key of Array.from(disconnectTimers.keys())) {
    if (key.startsWith(`${roomId}:`)) {
      clearTimeout(disconnectTimers.get(key));
      disconnectTimers.delete(key);
    }
  }

  await deleteRoom(roomId, inviteCode);
  voiceService.destroyVoiceRoom(roomId);

  const sockets = roomManager.getRoomSockets(roomId);
  for (const sid of sockets) {
    const sio = io.sockets.sockets.get(sid);
    if (sio) {
      sio.emit('room:closed', { reason: 'ALL_PLAYERS_LEFT' });
      sio.leave(roomId);
    }
    roomManager.removeSession(sid);
  }
}

/**
 * Broadcast room state to all sockets in the room.
 *
 * نکته‌ی کارایی: تقریباً همه‌ی call site ها همین چند خط بالاتر room رو از
 * withRoomLock/roomService گرفتن (تازه ذخیره‌شده، همین الان تو حافظه‌ست) -
 * قبلاً این تابع بدون توجه به اون، دوباره خودش یک GET+JSON.parse کامل از
 * Redis می‌زد (یک round-trip کاملاً اضافه، که هر چی state بازی طول match
 * بزرگ‌تر می‌شه سنگین‌تر هم می‌شه). preloadedRoom اختیاریه: اگه caller از
 * قبل room تازه رو داره، پاسش می‌ده و این تابع دیگه به Redis سر نمی‌زنه؛
 * اگه نده (مثلاً جایی که واقعاً room در دسترس نیست)، رفتار قبلی (fetch خودش) ادامه پیدا می‌کنه.
 */
function broadcastRoomState(io, roomId, preloadedRoom) {
  const roomPromise = preloadedRoom ? Promise.resolve(preloadedRoom) : getRoom(roomId);
  roomPromise.then((room) => {
    if (!room) return;
    const sockets = roomManager.getRoomSockets(roomId);
    for (const sid of sockets) {
      const session = roomManager.getSession(sid);
      if (!session) continue;
      const sio = io.sockets.sockets.get(sid);
      if (sio) {
        sio.emit('room:state', { room, yourSeat: session.seat });
      }
    }
  });
}

/**
 * Broadcast individual game state to each player (private hands).
 * همون بهینه‌سازی broadcastRoomState بالا - preloadedRoom اختیاریه تا از یک
 * GET+JSON.parse اضافه‌ی Redis (که این یکی حتی سنگین‌تره چون شامل بازسازی
 * کامل HokmMatchEngine از روی JSON هم می‌شه) صرف‌نظر بشه وقتی room از قبل
 * تو دست caller هست.
 */
function broadcastGameState(io, roomId, preloadedRoom) {
  const roomPromise = preloadedRoom ? Promise.resolve(preloadedRoom) : getRoom(roomId);
  roomPromise.then((room) => {
    if (!room || !room.game) return;
    const engine = HokmMatchEngine.fromJSON(room.game);
    const sockets = roomManager.getRoomSockets(roomId);
    for (const sid of sockets) {
      const session = roomManager.getSession(sid);
      if (!session) continue;
      const sio = io.sockets.sockets.get(sid);
      if (sio) {
        sio.emit('game:state', engine.getPlayerView(session.seat));
      }
    }
  });
}

/**
 * Emit error to a specific socket
 */
function emitError(socket, message, code) {
  socket.emit('error', { message, code });
}

/**
 * بعد از هر اکشن کاربر در آموزش (انتخاب حکم یا زدن کارت)، اگه نوبت‌های بعدی
 * مال ربات‌های ساکت اسکریپت‌شده باشن، اون‌ها رو یکی‌یکی (با یک مکث کوتاه
 * بین‌شون، تا کاربر واقعاً کارت هر ربات رو روی میز ببینه) اجرا می‌کنه و بعد
 * از هر کدوم state تازه رو broadcast می‌کنه. وقتی دوباره نوبت خودِ کاربر شد
 * (یا آموزش تموم شد)، متوقف می‌شه.
 *
 * نکته: چون آموزش تک‌کاربره و کاملاً in-memory‌ست، نیازی به قفل شبیه
 * withRoomLock نیست - هیچ نوشتن هم‌زمان دیگه‌ای روی همین session وجود نداره.
 */
async function runTutorialBotTurnsThenEmit(socket, engine) {
  while (true) {
    const result = engine.playScriptedBotTurnIfAny();
    if (!result) return; // یا نوبت کاربره، یا آموزش تموم شده

    await wait(TUTORIAL_BOT_TURN_DELAY_MS);

    socket.emit('tutorial:card_played', {
      seat: result.seat,
      card: result.card,
      trickComplete: result.trickComplete,
      trickJustCompleted: result.trickJustCompleted,
    });
    socket.emit('tutorial:state', engine.getPlayerView());

    if (result.roundOver) return;
  }
}

/**
 * خطای اعتبارسنجی یک اکشن بازی (مثلاً «نوبت تو نیست») که با یک code مشخص
 * باید به کلاینت برسه. چون این چک‌ها الان داخل withRoomLock انجام می‌شن (تا
 * روی تازه‌ترین state باشن، نه یک snapshot قدیمی)، دیگه نمی‌شه مستقیماً
 * `return emitError(...)` کرد - throw می‌کنیم و catch بیرونیِ handler با
 * err.code همون رفتار قبلی رو بازتولید می‌کنه.
 */
class GameActionError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

/**
 * یک رویداد رو مستقیم به سوکتِ یک userId خاص می‌فرسته - صرف‌نظر از این‌که
 * اون کاربر الان تو یک room هست یا نه (مثلاً برای اطلاع‌رسانی درخواست دوستی،
 * دعوت به بازی، یا پیام چت مستقیم). اگه کاربر آنلاین نباشه (سوکتی نداره)،
 * بی‌سروصدا هیچ کاری نمی‌کنه - این رویدادها فقط real-time هستن؛ پیام‌های
 * پایدار (DIRECT/CLAN) در دیتابیس ذخیره می‌شن و با REST قابل‌بازیابی‌ان، پس
 * از دست رفتن خودِ event لحظه‌ای مشکلی ایجاد نمی‌کنه.
 *
 * @returns {boolean} true اگه کاربر آنلاین بود و رویداد واقعاً ارسال شد
 */
function emitToUser(io, targetUserId, event, payload) {
  const socketId = roomManager.getSocketIdForUser(targetUserId);
  if (!socketId) return false;

  const sio = io.sockets.sockets.get(socketId);
  if (!sio) return false;

  sio.emit(event, payload);
  return true;
}

/**
 * یک رویداد رو به همه‌ی اعضای آنلاین یک کلن می‌فرسته (برای چت کلن زنده).
 * excludeUserId اختیاریه - برای این‌که فرستنده‌ی خودش دوباره پیامش رو (که
 * از قبل optimistically در UI خودش نشون داده) از سرور دریافت نکنه؛ در عمل
 * اینجا exclude نمی‌کنیم چون دریافت echo از سرور تضمین می‌کنه UI کلاینت با
 * created_at واقعی سرور هماهنگ بمونه - تصمیم عمداً این‌طوریه.
 */
async function emitToClanMembers(io, clanId, event, payload) {
  const memberIds = await clanService.getClanMemberIds({ clanId }).catch(() => null);
  if (!memberIds) return;

  for (const userId of memberIds) {
    emitToUser(io, userId, event, payload);
  }
}

/**
 * لیست به‌روزشده‌ی شرکت‌کنندگان کانال صوتی یک room رو به همه‌ی سوکت‌های همون
 * room (چه عضو ویس باشن چه نه) پخش می‌کنه - کلاینت از این برای نمایش
 * نشانگر میکروفون/صحبت‌کردن کنار هر صندلی استفاده می‌کنه، حتی برای بازیکنی
 * که خودش هنوز وارد ویس نشده.
 */
function broadcastVoiceParticipants(io, roomId) {
  const participants = voiceService.listParticipants(roomId);
  const sockets = roomManager.getRoomSockets(roomId);
  for (const sid of sockets) {
    const sio = io.sockets.sockets.get(sid);
    if (sio) sio.emit('voice:participants', { roomId, participants });
  }
}

/**
 * یک بازیکن رو از کانال صوتی یک room خارج می‌کنه و بقیه‌ی اعضای ویس رو
 * مطلع می‌کنه که این peer رو (مثلاً RTCPeerConnection مربوطه رو) ببندن.
 * از سه مسیر صدا زده می‌شه: voice:leave صریح، room:leave، و disconnect.
 */
function handleVoiceLeave(io, roomId, userId) {
  const removed = voiceService.leaveVoice({ roomId, userId });
  if (!removed) return;

  const sockets = roomManager.getRoomSockets(roomId);
  for (const sid of sockets) {
    const sio = io.sockets.sockets.get(sid);
    if (sio) sio.emit('voice:peer_left', { roomId, userId });
  }
  broadcastVoiceParticipants(io, roomId);
}

/**
 * پنجره‌ی ویس یک room رو باز می‌کنه و به همه‌ی سوکت‌های room اطلاع می‌ده
 * (voice:window_open) که الان می‌تونن voice:join بزنن. reason به کلاینت هم
 * می‌ره تا UI بتونه پیام مناسب نشون بده («بین دو دست» در برابر «پایان بازی»).
 * @param {string|null} durationMs - null برای 'LOBBY' (بدون بستن خودکار).
 */
function openVoiceWindowAndNotify(io, roomId, reason, durationMs = null) {
  voiceService.openVoiceWindow(roomId, reason, durationMs, (evictedUserIds) => {
    // این callback فقط وقتی صدا زده می‌شه که پنجره با تایمر خودش (نه با یک
    // closeVoiceWindowAndNotify صریح از جای دیگه) بسته شده باشه. باید دقیقاً
    // همون کاری که closeVoiceWindowAndNotify صریح انجام می‌ده رو انجام بده
    // (peer_left برای هرکی واقعاً عضو بود + window_closed) - نه فقط
    // window_closed تنها، وگرنه کلاینت‌هایی که واقعاً وسط تماس بودن هیچ‌وقت
    // نمی‌فهمن باید RTCPeerConnection شون رو ببندن.
    notifyEvictedAndClosed(io, roomId, evictedUserIds);
  });

  const sockets = roomManager.getRoomSockets(roomId);
  for (const sid of sockets) {
    const sio = io.sockets.sockets.get(sid);
    if (sio) sio.emit('voice:window_open', { roomId, reason, durationMs });
  }
}

/**
 * پنجره‌ی ویس رو صریحاً می‌بنده (نه با تایمر خودکار) - مثلاً وقتی حاکم دکمه‌ی
 * «شروع بازی» رو تو اتاق‌انتظار پرایوت می‌زنه. هرکسی که همین الان تو کانال
 * ویسه، peer_left می‌گیره تا کلاینت‌ها RTCPeerConnection هاشون رو ببندن،
 * بعد voice:window_closed هم به کل room می‌ره.
 */
function closeVoiceWindowAndNotify(io, roomId) {
  const evictedUserIds = voiceService.closeVoiceWindow(roomId);
  notifyEvictedAndClosed(io, roomId, evictedUserIds);
}

function notifyEvictedAndClosed(io, roomId, evictedUserIds) {
  const sockets = roomManager.getRoomSockets(roomId);

  for (const evictedUserId of evictedUserIds) {
    for (const sid of sockets) {
      const sio = io.sockets.sockets.get(sid);
      if (sio) sio.emit('voice:peer_left', { roomId, userId: evictedUserId });
    }
  }

  notifyVoiceWindowClosed(io, roomId);
}

function notifyVoiceWindowClosed(io, roomId) {
  const sockets = roomManager.getRoomSockets(roomId);
  for (const sid of sockets) {
    const sio = io.sockets.sockets.get(sid);
    if (sio) sio.emit('voice:window_closed', { roomId });
  }
}

/**
 * وقتی matchmaking یک گروه ۴نفره تشکیل داد، به هر یک از این ۴ نفر (که قبلاً
 * تو صف بودن، نه تو room) رویداد matchmaking:match_found رو می‌فرسته و
 * به‌صورت خودکار وارد room جدید می‌کنه (معادل همون کاری که room:join انجام
 * می‌ده، ولی بدون این‌که کلاینت مجبور باشه دستی درخواست بده).
 */
async function notifyMatchFormed(io, room, userIds) {
  for (const memberUserId of userIds) {
    const socketId = roomManager.getSocketIdForUser(memberUserId);
    if (!socketId) continue; // کاربر بین صف‌شدن و پیدا شدن match قطع شده - room:reconnect بعداً حلش می‌کنه

    const sio = io.sockets.sockets.get(socketId);
    if (!sio) continue;

    const seat = room.seats.find((s) => s.userId === memberUserId);
    if (!seat) continue;

    roomManager.trackSession(socketId, room.id, seat.seat, memberUserId);
    sio.join(room.id);

    sio.emit('matchmaking:match_found', { room, yourSeat: seat.seat });
    sio.emit('room:state', { room, yourSeat: seat.seat });
  }

  // بعد از این‌که هر ۴ نفر seat خودشون رو دارن، بازی خودکار شروع می‌شه - برخلاف
  // room های دستی (CASUAL/PRIVATE) که میزبان باید دکمه‌ی شروع رو بزنه، تو
  // matchmaking هیچ «میزبان» مشخصی نیست و بازیکن‌ها انتظار دارن بلافاصله
  // بعد از پیدا شدن match بازی شروع بشه (مثل حالت AI که همین رفتار رو داره).
  try {
    const { room: startedRoom, hakemSeat, revealSequence } = await roomService.startGame({ roomId: room.id });
    const sockets = roomManager.getRoomSockets(room.id);
    for (const sid of sockets) {
      const sio = io.sockets.sockets.get(sid);
      if (sio) sio.emit('game:started', { hakemSeat, revealSequence });
    }
    broadcastGameState(io, room.id, startedRoom);
    triggerBots(io, room.id);
  } catch (err) {
    console.error(`[Matchmaking] خطا در شروع خودکار بازی برای room ${room.id}:`, err);
  }
}

/**
 * صف matchmaking رو یک بار چک می‌کنه: اگه گروه CASUAL یا RANKED جدیدی تشکیل
 * شد، بازیکنانش رو با notifyMatchFormed مطلع می‌کنه. startMatchmakingLoop این
 * تابع رو هر چند ثانیه صدا می‌زنه؛ خودِ اکشن‌های join/leave صف هم بعد از هر
 * تغییر یک‌بار صداش می‌زنن تا اگه صف همون لحظه پر شده، لازم نباشه تا tick بعدی صبر کنیم.
 */
async function processMatchmakingQueues(io) {
  try {
    let casualMatch = await matchmakingService.tryFormCasualMatch();
    while (casualMatch) {
      await notifyMatchFormed(io, casualMatch.room, casualMatch.userIds);
      casualMatch = await matchmakingService.tryFormCasualMatch();
    }
  } catch (err) {
    console.error('[Matchmaking] خطا در پردازش صف CASUAL:', err);
  }

  try {
    let rankedMatch = await matchmakingService.tryFormRankedMatch();
    while (rankedMatch) {
      await notifyMatchFormed(io, rankedMatch.room, rankedMatch.userIds);
      rankedMatch = await matchmakingService.tryFormRankedMatch();
    }
  } catch (err) {
    console.error('[Matchmaking] خطا در پردازش صف RANKED:', err);
  }
}

const MATCHMAKING_TICK_MS = 2000;
let matchmakingIntervalHandle = null;

/**
 * حلقه‌ی دوره‌ای matchmaking رو شروع می‌کنه (یک‌بار در کل عمر سرور صدا زده
 * می‌شه، از sockets/index.js). idempotent - اگه از قبل شروع شده دوباره
 * interval نمی‌سازه.
 */
function startMatchmakingLoop(io) {
  if (matchmakingIntervalHandle) return;
  matchmakingIntervalHandle = setInterval(() => {
    processMatchmakingQueues(io).catch((err) => {
      console.error('[Matchmaking] خطای غیرمنتظره در tick صف:', err);
    });
  }, MATCHMAKING_TICK_MS);
}

function stopMatchmakingLoop() {
  if (matchmakingIntervalHandle) {
    clearInterval(matchmakingIntervalHandle);
    matchmakingIntervalHandle = null;
  }
}

/**
 * Main handler — registers all events on a connected socket
 */
function handleSocket(socket, io) {
  const userId = socket.userId;
  const username = socket.username;

  console.log(`[Socket] User connected: ${username} (${userId}) — socket ${socket.id}`);

  // برای matchmaking لازمه که بشه یک event رو مستقیم به سوکت یک userId خاص
  // فرستاد، حتی وقتی هنوز عضو هیچ room ای نیست (چون تو صفه، نه تو room).
  roomManager.trackUserConnection(socket.id, userId);

  // =========================================================================
  // Room Events
  // =========================================================================

  socket.on('room:create', async (data, callback) => {
    try {
      // Check if user is already in a room
      const existing = roomManager.getSession(socket.id);
      if (existing) {
        emitError(socket, 'You are already in a room. Leave first.', 'ALREADY_IN_ROOM');
        if (typeof callback === 'function') callback({ error: 'You are already in a room. Leave first.' });
        return;
      }

      const mode = data?.mode || 'CASUAL';
      const botDifficulty = data?.botDifficulty;
      const room = await roomService.createRoom({
        creatorUserId: userId,
        creatorDisplayName: username,
        mode,
        botDifficulty,
      });

      roomManager.trackSession(socket.id, room.id, 0, userId);
      socket.join(room.id);

      // اتاق‌های PRIVATE (که کاربر خودش با کد دعوت می‌سازه، نه matchmaking/AI):
      // ویس‌چت از همون لحظه‌ی ساخت روم، تا وقتی حاکم دکمه‌ی «شروع بازی» رو
      // بزنه، باز می‌مونه - بدون تایمر (خودِ game:start صریحاً می‌بندتش، نگاه
      // کن به closeVoiceWindowAndNotify پایین‌تر). حالت‌های CASUAL/RANKED/AI
      // این پنجره‌ی اتاق‌انتظار رو ندارن چون اصلاً یا اتاق‌انتظار قابل‌مشاهده‌ای
      // ندارن (AI/matchmaking فوراً بازی رو شروع می‌کنن) یا میزبان مشخصی که
      // بشه بهش قبل از تکمیل ۴نفر اعتماد کرد نیست.
      if (mode === 'PRIVATE') {
        openVoiceWindowAndNotify(io, room.id, 'LOBBY');
      }

      socket.emit('room:state', { room, yourSeat: 0 });

      // Android/iOS clients wait on the ack for createRoom(); without this the
      // suspendCancellableCoroutine on the client hangs forever and the UI
      // never navigates to the room screen.
      if (typeof callback === 'function') callback({ roomId: room.id });

      // اگه mode='AI' بوده، ممکنه همه‌ی صندلی‌ها همون لحظه پر شده باشن ولی
      // بازی هنوز شروع نشده - چیزی برای اجرای ربات نیست تا game:start زده بشه.
    } catch (err) {
      emitError(socket, err.message, 'CREATE_ROOM_FAILED');
      if (typeof callback === 'function') callback({ error: err.message });
    }
  });

  socket.on('room:join', async (data, callback) => {
    try {
      const existing = roomManager.getSession(socket.id);
      if (existing) {
        emitError(socket, 'You are already in a room. Leave first.', 'ALREADY_IN_ROOM');
        if (typeof callback === 'function') callback({ error: 'You are already in a room. Leave first.' });
        return;
      }

      let room;
      if (data?.roomId) {
        room = await roomService.joinRoom({
          roomId: data.roomId,
          userId,
          displayName: username,
        });
      } else if (data?.inviteCode) {
        room = await roomService.joinRoomByInviteCode({
          inviteCode: data.inviteCode,
          userId,
          displayName: username,
        });
      } else {
        emitError(socket, 'Provide roomId or inviteCode', 'INVALID_PARAMS');
        if (typeof callback === 'function') callback({ error: 'Provide roomId or inviteCode' });
        return;
      }

      const seat = room.seats.find((s) => s.userId === userId);
      if (!seat) {
        emitError(socket, 'Could not find your seat in the room', 'JOIN_FAILED');
        if (typeof callback === 'function') callback({ error: 'Could not find your seat in the room' });
        return;
      }

      roomManager.trackSession(socket.id, room.id, seat.seat, userId);
      socket.join(room.id);

      broadcastRoomState(io, room.id, room);

      if (typeof callback === 'function') callback({ roomId: room.id });
    } catch (err) {
      emitError(socket, err.message, 'JOIN_ROOM_FAILED');
      if (typeof callback === 'function') callback({ error: err.message });
    }
  });

  socket.on('room:leave', async (data, callback) => {
    // پشتیبانی از فراخوانی بدون آرگومان (کلاینت‌های قدیمی‌تر) - اگه اولین
    // پارامتر تابع باشه یعنی callback رو به جای data فرستادن.
    if (typeof data === 'function') {
      callback = data;
    }
    try {
      const session = roomManager.getSession(socket.id);
      if (!session) {
        emitError(socket, 'You are not in any room', 'NOT_IN_ROOM');
        if (typeof callback === 'function') callback({ error: 'You are not in any room' });
        return;
      }

      const { roomId, seat } = session;
      clearDisconnectTimer(roomId, seat);
      handleVoiceLeave(io, roomId, userId);

      const room = await getRoom(roomId);

      if (room && room.status === 'IN_PROGRESS') {
        // بازیکن وسط یک بازی در حال اجرا داره صراحتاً خارج می‌شه. برخلاف
        // قطعی ناخواسته (disconnect)، اینجا نیازی به فرصت ۶۰ ثانیه‌ای برای
        // بازگشت نیست - چون این یک تصمیم آگاهانه‌ست. بسته به mode روم، یا
        // صندلی‌اش با ربات پر می‌شه (CASUAL/AI/PRIVATE) یا بازی فوری با
        // باخت تیمش تموم می‌شه (RANKED) - جزئیات در handlePlayerAbsence.
        roomManager.removeSession(socket.id);
        socket.leave(roomId);

        await handlePlayerAbsence(io, roomId, seat);
      } else {
        const updatedRoom = await roomService.leaveRoom({ roomId, userId });
        roomManager.removeSession(socket.id);
        socket.leave(roomId);

        if (!updatedRoom) {
          // room کاملاً حذف شد (آخرین نفر قبل از شروع بازی خارج شد) - نکته‌ی
          // مهم (باگ قبلی): این مسیر حذف room هیچ‌وقت voiceService رو خبر
          // نمی‌کرد (برخلاف deleteRoomAndStopBots که این کار رو می‌کنه)، در
          // نتیجه یک رکورد یتیم برای همیشه تو voiceWindows/voiceRooms
          // (Map های درون‌حافظه‌ای) باقی می‌موند - یک نشتی حافظه‌ی واقعی که با
          // هر lobby ای که خالی می‌شد بزرگ‌تر می‌شد.
          voiceService.destroyVoiceRoom(roomId);
        } else {
          broadcastRoomState(io, roomId, updatedRoom);
        }
      }

      if (typeof callback === 'function') callback({ ok: true });
    } catch (err) {
      emitError(socket, err.message, 'LEAVE_ROOM_FAILED');
      if (typeof callback === 'function') callback({ error: err.message });
    }
  });

  /**
   * میزبان یک صندلی خالی رو با ربات پر می‌کنه (قبل از شروع بازی).
   * data: { seat: number, difficulty?: 'EASY'|'MEDIUM'|'HARD' }
   */
  socket.on('room:add_bot', async (data, callback) => {
    try {
      const session = roomManager.getSession(socket.id);
      if (!session) {
        emitError(socket, 'You are not in any room', 'NOT_IN_ROOM');
        if (typeof callback === 'function') callback({ error: 'You are not in any room' });
        return;
      }

      if (session.seat !== 0) {
        emitError(socket, 'Only the room host can add a bot', 'NOT_HOST');
        if (typeof callback === 'function') callback({ error: 'Only the room host can add a bot' });
        return;
      }

      const { roomId } = session;
      const seat = data?.seat;
      if (typeof seat !== 'number') {
        emitError(socket, 'seat is required', 'INVALID_PARAMS');
        if (typeof callback === 'function') callback({ error: 'seat is required' });
        return;
      }

      const room = await roomService.addBotToSeat({ roomId, seat, difficulty: data?.difficulty });

      broadcastRoomState(io, roomId, room);

      if (typeof callback === 'function') callback({ roomId: room.id });
    } catch (err) {
      emitError(socket, err.message, 'ADD_BOT_FAILED');
      if (typeof callback === 'function') callback({ error: err.message });
    }
  });

  // =========================================================================
  // Matchmaking Events (صف CASUAL و RANKED - جایگزین ساخت/پیوستن دستی room)
  // =========================================================================

  /**
   * data: { queueType: 'CASUAL' | 'RANKED' }
   * بازیکن رو وارد صف مربوطه می‌کنه. اگه هم‌زمان تو یک room دیگه باشه یا از
   * قبل تو صف باشه، خطا می‌ده. بعد از join، بلافاصله یک‌بار سعی می‌کنه صف رو
   * ببنده (اگه دقیقاً همون لحظه ۴ نفر کامل شده باشه) - بدون نیاز به صبر تا tick بعدی.
   */
  socket.on('matchmaking:join_queue', async (data, callback) => {
    try {
      const existingRoom = roomManager.getSession(socket.id);
      if (existingRoom) {
        emitError(socket, 'You are already in a room. Leave first.', 'ALREADY_IN_ROOM');
        if (typeof callback === 'function') callback({ error: 'You are already in a room. Leave first.' });
        return;
      }

      const queueType = data?.queueType === 'RANKED' ? 'RANKED' : 'CASUAL';

      const result = queueType === 'RANKED'
        ? await matchmakingService.joinRankedQueue({ userId, displayName: username })
        : await matchmakingService.joinCasualQueue({ userId, displayName: username });

      if (result.alreadyQueued) {
        if (typeof callback === 'function') callback({ queueType, alreadyQueued: true });
        return;
      }

      socket.emit('matchmaking:queued', { queueType });
      if (typeof callback === 'function') callback({ queueType, alreadyQueued: false });

      // فرصت فوری بدون صبر برای tick دوره‌ای - تجربه‌ی بهتر وقتی صف همین الان پر می‌شه.
      processMatchmakingQueues(io).catch((err) => {
        console.error('[Matchmaking] خطا در بررسی فوری صف بعد از join:', err);
      });
    } catch (err) {
      emitError(socket, err.message, 'JOIN_QUEUE_FAILED');
      if (typeof callback === 'function') callback({ error: err.message });
    }
  });

  /**
   * data: { queueType: 'CASUAL' | 'RANKED' }
   * انصراف از صف - بازیکن دکمه‌ی «لغو» رو زده.
   */
  socket.on('matchmaking:leave_queue', async (data, callback) => {
    try {
      const queueType = data?.queueType === 'RANKED' ? 'RANKED' : 'CASUAL';
      if (queueType === 'RANKED') {
        await matchmakingService.leaveRankedQueue({ userId });
      } else {
        await matchmakingService.leaveCasualQueue({ userId });
      }
      socket.emit('matchmaking:left_queue', { queueType });
      if (typeof callback === 'function') callback({ queueType });
    } catch (err) {
      emitError(socket, err.message, 'LEAVE_QUEUE_FAILED');
      if (typeof callback === 'function') callback({ error: err.message });
    }
  });

  /**
   * data: { queueType: 'CASUAL' | 'RANKED' }
   * وضعیت فعلی صف (مدت انتظار، موقعیت تقریبی) - برای نمایش تایمر/اسپینر سمت کلاینت.
   */
  socket.on('matchmaking:status', async (data, callback) => {
    try {
      const queueType = data?.queueType === 'RANKED' ? 'RANKED' : 'CASUAL';
      const status = await matchmakingService.getQueueStatus({ userId, queueType });
      if (typeof callback === 'function') callback({ status });
    } catch (err) {
      if (typeof callback === 'function') callback({ error: err.message });
    }
  });

  // =========================================================================
  // Social Events (فاز ۱۱ — دوستی، دعوت به بازی، کلن، چت)
  // این بخش کاملاً مستقل از room جاریه؛ کاربر لازم نیست تو هیچ room ای باشه
  // تا این رویدادها رو صدا بزنه. برخلاف مسیرهای بازی که state روی Redis
  // (gameState.repository) هست، اکثر این‌ها روی Postgres (Prisma) کار می‌کنن -
  // چون دوستی/کلن/تاریخچه‌ی چت باید ماندگار باشن، نه فقط برای عمر یک room.
  // =========================================================================

  /**
   * data: { receiverId }
   * درخواست دوستی می‌فرسته. اگه گیرنده آنلاینه، بلافاصله یک نوتیفیکیشن
   * real-time می‌گیره؛ در غیر این صورت وقتی بعداً REST GET /api/friends/requests/incoming
   * رو بزنه می‌بینتش.
   */
  socket.on('friend:send_request', async (data, callback) => {
    try {
      const { receiverId } = data || {};
      if (!receiverId) {
        emitError(socket, 'receiverId الزامیه', 'INVALID_PARAMS');
        if (typeof callback === 'function') callback({ error: 'receiverId الزامیه' });
        return;
      }

      const result = await friendService.sendFriendRequest({ senderId: userId, receiverId });

      if (result.autoAccepted !== undefined && result.friendship) {
        // درخواست معکوس از قبل وجود داشت و خودکار قبول شد - هر دو طرف باید
        // به‌عنوان "دوست جدید" مطلع بشن، نه "درخواست جدید".
        emitToUser(io, receiverId, 'friend:new_friend', { friendUserId: userId, friendUsername: username });
        socket.emit('friend:new_friend', { friendUserId: receiverId });
      } else {
        emitToUser(io, receiverId, 'friend:request_received', {
          requestId: result.request.id,
          fromUserId: userId,
          fromUsername: username,
        });
      }

      if (typeof callback === 'function') callback({ request: result.request });
    } catch (err) {
      emitError(socket, err.message, 'FRIEND_REQUEST_FAILED');
      if (typeof callback === 'function') callback({ error: err.message });
    }
  });

  /**
   * data: { requestId, accept: boolean }
   */
  socket.on('friend:respond_request', async (data, callback) => {
    try {
      const { requestId, accept } = data || {};
      if (!requestId || typeof accept !== 'boolean') {
        emitError(socket, 'requestId و accept الزامین', 'INVALID_PARAMS');
        if (typeof callback === 'function') callback({ error: 'requestId و accept الزامین' });
        return;
      }

      const result = await friendService.respondToFriendRequest({ requestId, receiverId: userId, accept });

      if (accept && result.friendship) {
        emitToUser(io, result.request.senderId, 'friend:request_accepted', {
          byUserId: userId,
          byUsername: username,
        });
      } else {
        emitToUser(io, result.request.senderId, 'friend:request_declined', { byUserId: userId });
      }

      if (typeof callback === 'function') callback({ request: result.request });
    } catch (err) {
      emitError(socket, err.message, 'FRIEND_RESPOND_FAILED');
      if (typeof callback === 'function') callback({ error: err.message });
    }
  });

  /**
   * data: { friendUserId, roomId }
   * دعوت مستقیم یک دوست آنلاین به یک room موجود (CASUAL/PRIVATE با seat خالی).
   * اگه دوست آنلاین نباشه، دعوت گم می‌شه - کلاینت باید در این حالت کد دعوت
   * رو به‌جای دعوت مستقیم دستی به اشتراک بذاره (roomState.inviteCode از قبل موجوده).
   */
  socket.on('room:invite_friend', async (data, callback) => {
    try {
      const { friendUserId, roomId } = data || {};
      if (!friendUserId || !roomId) {
        emitError(socket, 'friendUserId و roomId الزامین', 'INVALID_PARAMS');
        if (typeof callback === 'function') callback({ error: 'friendUserId و roomId الزامین' });
        return;
      }

      const { invitePayload } = await inviteService.inviteFriendToRoom({
        inviterId: userId,
        inviterDisplayName: username,
        friendUserId,
        roomId,
      });

      const delivered = emitToUser(io, friendUserId, 'room:invite_received', invitePayload);

      if (typeof callback === 'function') callback({ delivered });
    } catch (err) {
      emitError(socket, err.message, 'INVITE_FAILED');
      if (typeof callback === 'function') callback({ error: err.message });
    }
  });

  /**
   * data: { receiverId, body }
   * پیام چت خصوصی (فقط بین دوستان). فرستنده هم echo رو از طریق ack می‌گیره؛
   * گیرنده (اگه آنلاینه) رویداد جدا می‌گیره.
   */
  socket.on('chat:direct_send', async (data, callback) => {
    try {
      const { receiverId, body } = data || {};
      if (!receiverId || !body) {
        emitError(socket, 'receiverId و body الزامین', 'INVALID_PARAMS');
        if (typeof callback === 'function') callback({ error: 'receiverId و body الزامین' });
        return;
      }

      const message = await chatService.sendDirectMessage({ senderId: userId, receiverId, body });

      emitToUser(io, receiverId, 'chat:direct_message', message);
      if (typeof callback === 'function') callback({ message });
    } catch (err) {
      emitError(socket, err.message, 'CHAT_SEND_FAILED');
      if (typeof callback === 'function') callback({ error: err.message });
    }
  });

  /**
   * data: { body }
   * پیام چت کلن - نیازمند عضویت. به همه‌ی اعضای آنلاین کلن (شامل خودِ فرستنده)
   * پخش می‌شه تا UI کلاینت‌ها همیشه از سرور echo واقعی رو دریافت کنه.
   */
  socket.on('chat:clan_send', async (data, callback) => {
    try {
      const { body } = data || {};
      if (!body) {
        emitError(socket, 'body الزامیه', 'INVALID_PARAMS');
        if (typeof callback === 'function') callback({ error: 'body الزامیه' });
        return;
      }

      const membership = await clanService.getMyClan({ userId });
      if (!membership) {
        emitError(socket, 'عضو هیچ کلنی نیستی', 'NOT_IN_CLAN');
        if (typeof callback === 'function') callback({ error: 'عضو هیچ کلنی نیستی' });
        return;
      }

      const message = await chatService.sendClanMessage({ senderId: userId, clanId: membership.id, body });

      await emitToClanMembers(io, membership.id, 'chat:clan_message', message);
      if (typeof callback === 'function') callback({ message });
    } catch (err) {
      emitError(socket, err.message, 'CHAT_SEND_FAILED');
      if (typeof callback === 'function') callback({ error: err.message });
    }
  });

  /**
   * data: { body }
   * پیام چت داخل بازی - فقط برای بازیکنانی که همین الان تو یک room نشستن
   * (چه در انتظار، چه در حال بازی). به همه‌ی سوکت‌های همون room پخش می‌شه.
   */
  socket.on('chat:game_send', async (data, callback) => {
    try {
      const session = roomManager.getSession(socket.id);
      if (!session) {
        emitError(socket, 'تو هیچ room ای نیستی', 'NOT_IN_ROOM');
        if (typeof callback === 'function') callback({ error: 'تو هیچ room ای نیستی' });
        return;
      }

      const { body } = data || {};
      if (!body) {
        emitError(socket, 'body الزامیه', 'INVALID_PARAMS');
        if (typeof callback === 'function') callback({ error: 'body الزامیه' });
        return;
      }

      const message = await chatService.sendGameMessage({
        roomId: session.roomId,
        seat: session.seat,
        userId,
        displayName: username,
        body,
      });

      const sockets = roomManager.getRoomSockets(session.roomId);
      for (const sid of sockets) {
        const sio = io.sockets.sockets.get(sid);
        if (sio) sio.emit('chat:game_message', message);
      }

      if (typeof callback === 'function') callback({ message });
    } catch (err) {
      emitError(socket, err.message, 'CHAT_SEND_FAILED');
      if (typeof callback === 'function') callback({ error: err.message });
    }
  });

  // =========================================================================
  // Voice Chat Events (فاز ۱۲) — WebRTC mesh signaling
  //
  // سرور فقط signaling رو رد و بدل می‌کنه (کی می‌خواد با کی peer connection
  // بسازه، SDP offer/answer، ICE candidate‌ها) - خودِ جریان صدا مستقیم بین
  // کلاینت‌ها (P2P) رد و بدل می‌شه و هرگز از این سرور عبور نمی‌کنه.
  // پیش‌نیاز همه‌ی این رویدادها: کاربر باید همین الان در یک room نشسته باشه
  // (roomManager.getSession) - وگرنه هیچ روم/seat ای برای نسبت‌دادن ویس نیست.
  // =========================================================================

  /**
   * وارد کانال صوتی room فعلی می‌شه. سرور:
   *   ۱. پیکربندی ICE servers (STUN/TURN) رو برمی‌گردونه
   *   ۲. لیست شرکت‌کنندگان فعلی ویس رو برمی‌گردونه (کلاینت باید برای هرکدوم
   *      یک RTCPeerConnection بسازه و offer بفرسته - initiator خودِ کلاینت
   *      تازه‌واردشونده‌ست تا از race دوطرفه‌ی offer جلوگیری بشه)
   *   ۳. voice:peer_joined رو به بقیه‌ی اعضای فعلی ویس (نه کل room) پخش
   *      می‌کنه، تا اونا منتظر offer از عضو جدید بمونن.
   */
  socket.on('voice:join', async (data, callback) => {
    try {
      const session = roomManager.getSession(socket.id);
      if (!session) {
        emitError(socket, 'تو هیچ room ای نیستی', 'NOT_IN_ROOM');
        if (typeof callback === 'function') callback({ error: 'تو هیچ room ای نیستی' });
        return;
      }

      const { roomId, seat } = session;

      // ویس‌چت فقط در بازه‌های مشخص باز می‌مونه: اتاق‌انتظار روم پرایوت (قبل
      // از game:start)، و بین دو دورِ متوالی/بعد از پایان بازی (با تایمر خودکار
      // که سرور خودش موقع round_over/match_over باز می‌کنه - نگاه کن به
      // openVoiceWindowAndNotify). وسط خودِ دست‌های بازی (PLAYING) این پنجره
      // همیشه بسته‌ست، چون کاربر خواسته بود ویس فقط بین دست‌ها فعال باشه، نه
      // حین خودِ بازی. این چک هم دفاعیه (کلاینت باید اصلاً دکمه رو نشون نده)
      // و هم enforcement واقعی (کلاینت مخرب نتونه دور این محدودیت بزنه).
      if (!voiceService.isVoiceWindowOpen(roomId)) {
        emitError(socket, 'الان زمان ویس‌چت نیست', 'VOICE_WINDOW_CLOSED');
        if (typeof callback === 'function') callback({ error: 'الان زمان ویس‌چت نیست' });
        return;
      }

      const participants = voiceService.joinVoice({ roomId, userId, seat });

      const existingPeers = participants.filter((p) => p.userId !== userId);
      for (const peer of existingPeers) {
        const peerSocketId = roomManager.getSocketByUser(peer.userId, roomId);
        const peerSocket = peerSocketId ? io.sockets.sockets.get(peerSocketId) : null;
        if (peerSocket) peerSocket.emit('voice:peer_joined', { roomId, userId, seat });
      }

      broadcastVoiceParticipants(io, roomId);

      if (typeof callback === 'function') {
        callback({ iceServers: voiceService.getIceServers(), participants: existingPeers });
      }
    } catch (err) {
      emitError(socket, err.message, 'VOICE_JOIN_FAILED');
      if (typeof callback === 'function') callback({ error: err.message });
    }
  });

  /**
   * خروج آگاهانه از کانال صوتی (بدون ترک خودِ room بازی).
   */
  socket.on('voice:leave', () => {
    const session = roomManager.getSession(socket.id);
    if (!session) return;
    handleVoiceLeave(io, session.roomId, userId);
  });

  /**
   * رله‌ی پیام‌های سیگنالینگ WebRTC (SDP offer/answer یا ICE candidate) بین
   * دو بازیکن مشخص - سرور محتوای payload رو تفسیر نمی‌کنه، فقط مستقیم به
   * سوکتِ targetUserId تحویلش می‌ده.
   * data: { targetUserId, signal: { type: 'offer'|'answer'|'ice-candidate', ... } }
   */
  socket.on('voice:signal', (data) => {
    const session = roomManager.getSession(socket.id);
    if (!session) {
      emitError(socket, 'تو هیچ room ای نیستی', 'NOT_IN_ROOM');
      return;
    }

    const { targetUserId, signal } = data || {};
    if (!targetUserId || !signal) {
      emitError(socket, 'targetUserId و signal الزامین', 'INVALID_PARAMS');
      return;
    }

    // فقط بین دو نفری که هر دو همین الان در همون room ویس فعالن مجازه -
    // جلوی این رو می‌گیره که یک کلاینت مخرب سیگنال دلخواه به هر userId ای
    // (حتی خارج از room خودش) بفرسته.
    if (!voiceService.isInVoice({ roomId: session.roomId, userId })) {
      emitError(socket, 'اول باید وارد ویس بشی', 'NOT_IN_VOICE');
      return;
    }
    if (!roomManager.isUserInRoom(targetUserId, session.roomId)) {
      emitError(socket, 'کاربر مقصد در این room نیست', 'PEER_NOT_IN_ROOM');
      return;
    }

    const targetSocketId = roomManager.getSocketByUser(targetUserId, session.roomId);
    const targetSocket = targetSocketId ? io.sockets.sockets.get(targetSocketId) : null;
    if (targetSocket) {
      targetSocket.emit('voice:signal', { fromUserId: userId, signal });
    }
  });

  /**
   * قطع/وصل میکروفون. به بقیه‌ی اعضای room پخش می‌شه تا نشانگر میوت کنار
   * صندلی کاربر به‌روز بشه.
   * data: { muted: boolean }
   */
  socket.on('voice:mute', (data) => {
    const session = roomManager.getSession(socket.id);
    if (!session) return;

    const ok = voiceService.setMuted({ roomId: session.roomId, userId, muted: Boolean(data?.muted) });
    if (ok) broadcastVoiceParticipants(io, session.roomId);
  });

  /**
   * نشانگر «در حال صحبت» - کلاینت با voice-activity-detection محلی خودش
   * تشخیص می‌ده و فقط رویداد تغییر وضعیت رو می‌فرسته (نه صدا). Rate limit
   * عمداً اینجا اعمال نشده چون این event سبکه و مسئولیت throttle کردنش
   * (مثلاً هر ۳۰۰ میلی‌ثانیه) با کلاینته.
   * data: { speaking: boolean }
   */
  socket.on('voice:speaking', (data) => {
    const session = roomManager.getSession(socket.id);
    if (!session) return;

    const ok = voiceService.setSpeaking({
      roomId: session.roomId,
      userId,
      speaking: Boolean(data?.speaking),
    });
    if (!ok) return;

    const sockets = roomManager.getRoomSockets(session.roomId);
    for (const sid of sockets) {
      if (sid === socket.id) continue;
      const sio = io.sockets.sockets.get(sid);
      if (sio) sio.emit('voice:speaking', { userId, speaking: Boolean(data?.speaking) });
    }
  });

  // =========================================================================
  // Game Events
  // =========================================================================

  socket.on('game:start', async () => {
    try {
      const session = roomManager.getSession(socket.id);
      if (!session) {
        return emitError(socket, 'You are not in any room', 'NOT_IN_ROOM');
      }

      // فقط میزبان اتاق (seat 0) اجازه‌ی شروع بازی رو داره
      if (session.seat !== 0) {
        return emitError(socket, 'Only the room host can start the game', 'NOT_HOST');
      }

      const { roomId } = session;
      const { room, hakemSeat, revealSequence } = await roomService.startGame({ roomId });

      // پنجره‌ی ویس‌چت اتاق‌انتظار (اگه PRIVATE بوده و باز شده بود) رو ببند -
      // از این لحظه به بعد، ویس فقط بین دورها/پایان بازی دوباره باز می‌شه
      // (نگاه کن به game:play_card پایین‌تر برای round_over/match_over).
      // برای mode های دیگه (که اصلاً پنجره‌ی لابی نداشتن) این یک no-op امنه.
      closeVoiceWindowAndNotify(io, roomId);

      // Broadcast game started event to all players
      const sockets = roomManager.getRoomSockets(roomId);
      for (const sid of sockets) {
        const sio = io.sockets.sockets.get(sid);
        if (sio) {
          sio.emit('game:started', { hakemSeat, revealSequence });
        }
      }

      // Broadcast individual game states (each player sees only their hand)
      broadcastGameState(io, roomId, room);

      // اگه حاکم یا نفر بعدی ربات باشه، نوبتش رو خودکار اجرا کن
      triggerBots(io, roomId);
    } catch (err) {
      emitError(socket, err.message, 'START_GAME_FAILED');
    }
  });

  socket.on('game:choose_hokm', async (data) => {
    try {
      const session = roomManager.getSession(socket.id);
      if (!session) {
        return emitError(socket, 'You are not in any room', 'NOT_IN_ROOM');
      }

      const { roomId, seat } = session;
      const { suit } = data || {};

      if (!suit) {
        return emitError(socket, 'suit is required', 'INVALID_PARAMS');
      }

      // نکته‌ی مهم (باگ قبلی): این خواندن+اعتبارسنجی+نوشتن بدون هیچ قفلی
      // مستقیم روی room.game انجام می‌شد - دقیقاً همون الگوی ناامنی که تو
      // room.service.js فیکس شد، ولی اینجا (و در game:play_card و در
      // botRunner.js) بازم تکرار شده بود. مثلاً اگه دقیقاً هم‌زمان ربات هم در
      // حال تصمیم‌گیری برای همین room بود (botRunner)، هر دو می‌تونستن همون
      // game state قدیمی رو بخونن و saveRoom آخری تغییرات اولی رو از بین ببره.
      // withRoomLock این رو با اجرای کل عملیات روی تازه‌ترین state، پشت قفل
      // همین room، می‌بنده.
      const room = await withRoomLock(roomId, async () => {
        const freshRoom = await getRoom(roomId);
        if (!freshRoom || !freshRoom.game) {
          throw new GameActionError('No active game in this room', 'NO_GAME');
        }

        const engine = HokmMatchEngine.fromJSON(freshRoom.game);

        if (engine.roundEngine.phase !== PHASES.HOKM_SELECTION) {
          throw new GameActionError('Not in hokm selection phase', 'WRONG_PHASE');
        }

        if (seat !== engine.roundEngine.hakemSeat) {
          throw new GameActionError('Only the hakem can choose hokm', 'NOT_HAKEM');
        }

        engine.chooseHokm(seat, suit);
        const previousStartedAt = freshRoom.game.startedAt;
        freshRoom.game = engine.toJSON();
        freshRoom.game.startedAt = previousStartedAt; // حفظ زمان شروع match برای محاسبه‌ی duration
        await saveRoom(freshRoom);
        return freshRoom;
      });

      // Broadcast hokm chosen
      const sockets = roomManager.getRoomSockets(roomId);
      for (const sid of sockets) {
        const sio = io.sockets.sockets.get(sid);
        if (sio) {
          sio.emit('game:hokm_chosen', { hokmSuit: suit });
        }
      }

      broadcastGameState(io, roomId, room);

      // نوبت بعد از انتخاب حکم ممکنه مال یک ربات باشه
      triggerBots(io, roomId);
    } catch (err) {
      emitError(socket, err.message, err.code || 'CHOOSE_HOKM_FAILED');
    }
  });

  socket.on('game:play_card', async (data) => {
    try {
      const session = roomManager.getSession(socket.id);
      if (!session) {
        return emitError(socket, 'You are not in any room', 'NOT_IN_ROOM');
      }

      const { roomId, seat } = session;
      const { cardId } = data || {};

      if (!cardId) {
        return emitError(socket, 'cardId is required', 'INVALID_PARAMS');
      }

      // مرحله‌ی ۱ (پشت قفل room): اعتبارسنجی + زدن کارت + ذخیره - همه روی
      // تازه‌ترین state. نکته‌ی مهم (باگ قبلی): این مرحله قبلاً بدون قفل بود؛
      // اگه دقیقاً هم‌زمان botRunner هم داشت برای همین room تصمیم می‌گرفت (یا
      // یک بازیکن دیگه هم‌زمان قطع می‌شد)، هر دو می‌تونستن روی همون game state
      // قدیمی کار کنن و saveRoom آخری تغییرات اولی رو پاک کنه.
      const { room, engine, result, card } = await withRoomLock(roomId, async () => {
        const freshRoom = await getRoom(roomId);
        if (!freshRoom || !freshRoom.game) {
          throw new GameActionError('No active game in this room', 'NO_GAME');
        }

        const freshEngine = HokmMatchEngine.fromJSON(freshRoom.game);

        if (freshEngine.roundEngine.phase !== PHASES.PLAYING) {
          throw new GameActionError('Game is not in playing phase', 'WRONG_PHASE');
        }
        if (seat !== freshEngine.roundEngine.turnSeat) {
          throw new GameActionError('It is not your turn', 'NOT_YOUR_TURN');
        }

        const hand = freshEngine.roundEngine.hands[seat];
        const foundCard = hand.find((c) => c.id === cardId);
        if (!foundCard) {
          throw new GameActionError('Card not found in your hand', 'CARD_NOT_IN_HAND');
        }

        const playResult = freshEngine.playCard(seat, foundCard);

        // Save updated state (startedAt حفظ می‌شه - برای محاسبه‌ی duration بازی رنک لازمه)
        const previousStartedAt = freshRoom.game.startedAt;
        freshRoom.game = freshEngine.toJSON();
        freshRoom.game.startedAt = previousStartedAt;
        await saveRoom(freshRoom);

        return { room: freshRoom, engine: freshEngine, result: playResult, card: foundCard };
      });

      const sockets = roomManager.getRoomSockets(roomId);
      const emitToRoom = (event, payload) => {
        for (const sid of sockets) {
          const sio = io.sockets.sockets.get(sid);
          if (sio) sio.emit(event, payload);
        }
      };

      // Broadcast the card play to all
      emitToRoom('game:card_played', { seat, card });

      // اگه دست (trick) کامل شده، قبل از اعلام نتیجه‌اش کمی صبر کن تا کلاینت‌ها
      // فرصت داشته باشن کارت چهارم (آخرین کارت این دست) رو واقعاً روی صفحه ببینن.
      // این تاخیرها عمداً بیرون قفلن - فقط برای فاصله‌گذاری broadcast هستن و
      // به state تازه‌ای نیاز ندارن (روی نتیجه‌ی از قبل محاسبه‌شده‌ی result/engine کار می‌کنن).
      if (result.trickComplete) {
        await wait(CARD_PLAYED_TO_TRICK_RESULT_DELAY_MS);

        const lastTrick = engine.roundEngine.trickHistory[engine.roundEngine.trickHistory.length - 1];
        emitToRoom('game:trick_result', {
          winningSeat: result.trickWinnerSeat,
          winningCard: lastTrick.winningCard,
          tricksWon: result.roundOver ? engine.roundHistory[engine.roundHistory.length - 1].tricksWon : engine.roundEngine.scoreState.tricksWon,
        });

        // یک مکث دیگه قبل از state جدید، تا انیمیشن جمع‌کردن کارت‌های دست
        // (سمت کلاینت) فرصت اجرا شدن داشته باشه قبل از این‌که میز خالی بشه.
        await wait(TRICK_RESULT_TO_STATE_DELAY_MS);
      }

      // If round is over, broadcast round result (نتیجه‌ی همون دوری که الان تموم شد)
      if (result.roundOver) {
        const finishedRoundResult = engine.roundHistory[engine.roundHistory.length - 1];
        emitToRoom('game:round_over', {
          ...finishedRoundResult,
          setsWon: result.setsWon,
          matchOver: result.matchOver,
        });
      }

      // Broadcast updated game state to each player (میز خالی‌شده / دست بعدی)
      broadcastGameState(io, roomId, room);

      if (result.matchOver) {
        // نهایی‌سازی مشترک (رنک/پاداش سکه/امتیاز کلن/ویس پایان بازی) - همون
        // تابعی که botRunner.js هم وقتی ربات کارت پایانی match رو می‌زنه صدا
        // می‌زنه، تا رفتار دو مسیر کاملاً یکسان بمونه. نگاه کن matchFinalizer.js.
        await finalizeMatchOver(io, roomId, room.game, result);
        return;
      }

      if (result.roundOver) {
        // دور تموم شده ولی بازی ادامه داره - ویس‌چت برای ۱۰ ثانیه باز می‌شه
        // (مستقل از NEXT_ROUND_DELAY_MS پایین‌تر که فقط شروع خودکار دور بعدی
        // رو کنترل می‌کنه - یعنی حتی اگه دور بعدی زودتر از ۱۰ ثانیه شروع بشه،
        // پنجره‌ی ویس تا پایان همون ۱۰ ثانیه باز می‌مونه).
        openVoiceWindowAndNotify(io, roomId, 'BETWEEN_ROUNDS', VOICE_WINDOW_BETWEEN_ROUNDS_MS);

        // بعد از یک مکث کوتاه (وقت دیدن نتیجه‌ی دور)، دور بعدی رو خودکار شروع کن.
        await wait(NEXT_ROUND_DELAY_MS);

        // مرحله‌ی ۳ (پشت قفل room): دور بعدی رو روی تازه‌ترین state شروع می‌کنیم.
        // چک «آیا از قبل شروع شده؟» حالا واقعاً race-free است (قبلاً بین این
        // چک و saveRoom یک بازه‌ی بدون قفل بود).
        const outcome = await withRoomLock(roomId, async () => {
          const freshRoom = await getRoom(roomId);
          if (!freshRoom || !freshRoom.game) return { stop: true };
          const freshEngine = HokmMatchEngine.fromJSON(freshRoom.game);

          if (freshEngine.roundEngine.phase !== PHASES.ROUND_OVER) {
            return { alreadyStarted: true };
          }

          const previousStartedAt = freshRoom.game.startedAt;
          const { hakemSeat, revealSequence } = freshEngine.startNextRound();
          freshRoom.game = freshEngine.toJSON();
          freshRoom.game.lastRevealSequence = revealSequence;
          freshRoom.game.startedAt = previousStartedAt; // زمان شروع کل match حفظ می‌شه (نه شروع دور)
          await saveRoom(freshRoom);

          return { started: true, hakemSeat, revealSequence, roundNumber: freshEngine.roundNumber, room: freshRoom };
        });

        if (outcome.stop) return;
        if (outcome.alreadyStarted) {
          triggerBots(io, roomId);
          return;
        }

        emitToRoom('game:started', {
          hakemSeat: outcome.hakemSeat,
          revealSequence: outcome.revealSequence,
          roundNumber: outcome.roundNumber,
        });
        broadcastGameState(io, roomId, outcome.room);

        triggerBots(io, roomId);
        return;
      }

      // نوبت بعدی (اگه دور تموم نشده باشه) ممکنه مال یک ربات باشه
      triggerBots(io, roomId);
    } catch (err) {
      emitError(socket, err.message, err.code || 'PLAY_CARD_FAILED');
    }
  });

  // =========================================================================
  // Tutorial Events (فاز ۱۵ — آموزش داخل‌برنامه‌ای حکم ۴ نفره)
  //
  // این بخش عمداً هیچ‌کدوم از room.service.js/gameState.repository.js (Redis)
  // رو استفاده نمی‌کنه - آموزش تک‌نفره‌ست (کاربر + ۳ ربات ساکت اسکریپت‌شده)
  // و یک session کاملاً in-memory (نگاه کن به tutorialSessionManager.js) براش
  // کافیه. enforcement (فقط اکشن مرحله‌ی جاری قبول می‌شه) داخل خودِ
  // TutorialEngine انجام می‌شه؛ این هندلرها فقط لایه‌ی نازک انتقال به سوکت‌ان.
  // =========================================================================

  socket.on('tutorial:start', () => {
    try {
      // اگه کاربر از قبل یک آموزش نیمه‌کاره داشته، از اول شروعش می‌کنیم -
      // آموزش چیزی نیست که «پیشرفتش» قابل ازدست‌رفتن باشه.
      const engine = tutorialSessionManager.startSession(socket.id);
      socket.emit('tutorial:state', engine.getPlayerView());
    } catch (err) {
      emitError(socket, err.message, 'TUTORIAL_START_FAILED');
    }
  });

  socket.on('tutorial:next_step', () => {
    try {
      const engine = tutorialSessionManager.getSession(socket.id);
      if (!engine) {
        return emitError(socket, 'No active tutorial session', 'TUTORIAL_NOT_STARTED');
      }

      engine.acknowledgeIntro();
      socket.emit('tutorial:state', engine.getPlayerView());
    } catch (err) {
      emitError(socket, err.message, err.code || 'TUTORIAL_ACTION_FAILED');
    }
  });

  socket.on('tutorial:choose_hokm', async (data) => {
    try {
      const engine = tutorialSessionManager.getSession(socket.id);
      if (!engine) {
        return emitError(socket, 'No active tutorial session', 'TUTORIAL_NOT_STARTED');
      }

      const { suit } = data || {};
      if (!suit) {
        return emitError(socket, 'suit is required', 'INVALID_PARAMS');
      }

      engine.chooseHokm(TUTORIAL_USER_SEAT, suit);
      socket.emit('tutorial:state', engine.getPlayerView());

      // بعد از انتخاب حکم، اولین نوبت (اگه مال ربات باشه) رو خودکار اجرا کن
      await runTutorialBotTurnsThenEmit(socket, engine);
    } catch (err) {
      emitError(socket, err.message, err.code || 'TUTORIAL_ACTION_FAILED');
    }
  });

  socket.on('tutorial:play_card', async (data) => {
    try {
      const engine = tutorialSessionManager.getSession(socket.id);
      if (!engine) {
        return emitError(socket, 'No active tutorial session', 'TUTORIAL_NOT_STARTED');
      }

      const { cardId } = data || {};
      if (!cardId) {
        return emitError(socket, 'cardId is required', 'INVALID_PARAMS');
      }

      const result = engine.playCard(TUTORIAL_USER_SEAT, cardId);
      socket.emit('tutorial:card_played', {
        seat: result.seat,
        card: result.card,
        trickComplete: result.trickComplete,
        trickJustCompleted: result.trickJustCompleted,
      });
      socket.emit('tutorial:state', engine.getPlayerView());

      // بعد از کارتِ کاربر، نوبت‌های پیاپیِ ربات‌های ساکت رو خودکار اجرا کن
      await runTutorialBotTurnsThenEmit(socket, engine);
    } catch (err) {
      emitError(socket, err.message, err.code || 'TUTORIAL_ACTION_FAILED');
    }
  });

  socket.on('tutorial:exit', () => {
    tutorialSessionManager.endSession(socket.id);
  });

  // =========================================================================
  // Reconnect support
  // =========================================================================

  socket.on('room:reconnect', async (data) => {
    try {
      const { roomId } = data || {};
      if (!roomId) {
        return emitError(socket, 'roomId is required', 'INVALID_PARAMS');
      }

      // Verify user has a seat in this room
      const room = await getRoom(roomId);
      if (!room) {
        return emitError(socket, 'Room not found', 'ROOM_NOT_FOUND');
      }

      const seat = room.seats.find((s) => s.userId === userId);
      if (!seat) {
        return emitError(socket, 'You have no seat in this room', 'NO_SEAT');
      }

      // بازیکن قبل از تموم شدن تایمر برگشته - جلوی جایگزینی با ربات رو بگیر
      clearDisconnectTimer(roomId, seat.seat);

      roomManager.trackSession(socket.id, roomId, seat.seat, userId);
      socket.join(roomId);

      // Send current room state
      socket.emit('room:state', { room, yourSeat: seat.seat });

      // If game is in progress, send game state too
      if (room.game) {
        const engine = HokmMatchEngine.fromJSON(room.game);
        socket.emit('game:state', engine.getPlayerView(seat.seat));
      }

      // اگه پنجره‌ی ویس این room همین الان باز باشه (مثلاً LOBBY، یا وسط یک
      // BETWEEN_ROUNDS/MATCH_OVER که هنوز تموم نشده)، باید صریحاً برای همین
      // کلاینتِ تازه‌reconnect‌شده هم voice:window_open رو دوباره بفرستیم -
      // چون broadcast اولیه‌ی voice:window_open (که موقع باز شدن اصلی پنجره
      // رفته بود) قبل از reconnect این سوکت اتفاق افتاده و دیگه هرگز به این
      // socket.id جدید نمی‌رسه. بدون این، کاربری که وسط یک قطعی کوتاه شبکه
      // reconnect می‌کنه، نوار ویس‌چتش تا وقتی یک رویداد بعدی (round_over/
      // match_over دیگه) trigger بشه مخفی می‌مونه، حتی اگه پنجره‌ی فعلی هنوز
      // کاملاً باز باشه. remainingMs (نه durationMs اولیه) استفاده می‌شه تا
      // شمارش‌معکوس سمت کلاینت هم درست باشه، نه از نو شروع‌شده.
      const voiceWindowInfo = voiceService.getWindowInfo(roomId);
      if (voiceWindowInfo.open) {
        socket.emit('voice:window_open', {
          roomId,
          reason: voiceWindowInfo.reason,
          durationMs: voiceWindowInfo.remainingMs,
        });
        socket.emit('voice:participants', {
          roomId,
          participants: voiceService.listParticipants(roomId),
        });
      }

      // Notify others
      broadcastRoomState(io, roomId, room);
    } catch (err) {
      emitError(socket, err.message, 'RECONNECT_FAILED');
    }
  });

  // =========================================================================
  // Disconnect handling
  // =========================================================================

  socket.on('disconnect', (reason) => {
    roomManager.untrackUserConnection(userId, socket.id);
    // اگه این سوکت یک session آموزش in-memory داشته، پاکش کن - وگرنه
    // tutorialSessionManager برای سوکت‌های قطع‌شده تا ابد نگهش می‌داشت.
    tutorialSessionManager.endSession(socket.id);

    // اگه بازیکن تو صف matchmaking بوده (نه تو یک room)، با قطع اتصال از هر دو
    // صف خارجش می‌کنیم - وگرنه یک "روح" تو صف می‌مونه که هیچ‌وقت سوکتی نداره
    // تا matchmaking:match_found رو دریافت کنه، و در عمل صف رو برای بقیه هم مسدود می‌کنه.
    matchmakingService.leaveAllQueues({ userId }).catch((err) => {
      console.error(`[Matchmaking] خطا در خروج خودکار از صف بعد از قطع اتصال (${userId}):`, err);
    });

    const session = roomManager.removeSession(socket.id);
    if (session) {
      const { roomId, seat } = session;
      console.log(`[Socket] Player ${userId} disconnected from room ${roomId} (${reason})`);
      handleVoiceLeave(io, roomId, userId);

      // یک getRoom مشترک برای هر دو مصرف زیر (broadcast + چک IN_PROGRESS برای
      // تایمر reconnect) - قبلاً این دو تا جدا-جدا room رو از Redis می‌خوندن
      // (یکی خودِ broadcastRoomState داخلی، یکی این‌جا صریح)، درحالی‌که هیچ
      // نوشتنی بین‌شون نبود که نیاز به دو تا خواندن مجزا داشته باشه.
      getRoom(roomId)
        .then((room) => {
          broadcastRoomState(io, roomId, room);

          // اگه بازی در حال اجراست، یک تایمر ۶۰ ثانیه‌ای برای بازگشت بازیکن شروع کن؛
          // اگه برنگشت (room:reconnect صدا زده نشد)، بسته به mode روم یا صندلی‌اش
          // با ربات پر می‌شه (CASUAL/AI/PRIVATE) یا بازی فوری با باخت تیمش تموم
          // می‌شه (RANKED) - جزئیات در handlePlayerAbsence.
          if (!room || room.status !== 'IN_PROGRESS') return;

          clearDisconnectTimer(roomId, seat);
          const key = disconnectTimerKey(roomId, seat);
          const handle = setTimeout(async () => {
            disconnectTimers.delete(key);
            try {
              // اگه بازیکن در همین فاصله از یک socket دیگه وصل شده باشه، دیگه کاری لازم نیست
              if (roomManager.isUserInRoom(userId, roomId)) return;

              await handlePlayerAbsence(io, roomId, seat);
            } catch (err) {
              console.error(`[Socket] خطا در پردازش غیبت بازیکن (room ${roomId}, seat ${seat}):`, err);
            }
          }, RECONNECT_TIMEOUT_MS);

          disconnectTimers.set(key, handle);
        })
        .catch((err) => {
          // نکته: قبلاً این promise chain اصلاً catch نداشت - یک خطای Redis
          // دقیقاً همینجا می‌تونست به یک unhandled promise rejection بی‌صدا تبدیل بشه.
          console.error(`[Socket] خطا در خواندن room بعد از قطع اتصال (room ${roomId}):`, err);
        });
    } else {
      console.log(`[Socket] User disconnected: ${username} (${reason})`);
    }
  });
}

module.exports = handleSocket;
module.exports.startMatchmakingLoop = startMatchmakingLoop;
module.exports.stopMatchmakingLoop = stopMatchmakingLoop;