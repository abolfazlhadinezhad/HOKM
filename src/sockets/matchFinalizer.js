// نقطه‌ی مشترک «نهایی‌سازی پایان match» - چه بازیکن انسانی آخرین کارت رو
// زده باشه (socketHandler.js) چه ربات (botRunner.js)، دقیقاً همین یک تابع
// باید صدا زده بشه تا نتیجه یکسان باشه.
//
// نکته‌ی مهم (باگ قبلی): این منطق قبلاً فقط داخل game:play_card در
// socketHandler.js بود. وقتی ربات (نه بازیکن انسانی) کارتی می‌زد که match رو
// تموم می‌کرد، botRunner.js مسیر کاملاً جداگانه‌ای برای بستن room داشت که این
// بخش رو صدا نمی‌زد - یعنی applyRankedMatchResult/awardMatchRewards/
// awardWinToClans هیچ‌وقت اجرا نمی‌شدن و game:match_over بدون rankChanges/
// coinRewards/clanRewards می‌رفت، و پنجره‌ی ویس پایان بازی هم باز نمی‌شد.
// چون تو mode='AI' تقریباً همیشه، و در CASUAL/PRIVATE با صندلی ربات هم غالباً،
// همین ربات‌ها کارت آخر match رو می‌زنن، این یعنی بازیکن‌ها مرتب سکه/رنک/
// امتیاز کلن‌شون رو از دست می‌دادن. حالا هر دو فایل همین تابع رو صدا می‌زنن.

const { getRoom, saveRoom, withRoomLock } = require('../services/gameState.repository');
const roomManager = require('./roomManager');
const rankService = require('../services/rank.service');
const matchRewardService = require('../services/matchReward.service');
const clanWarService = require('../services/clanWar.service');
const voiceService = require('../services/voice.service');

const VOICE_WINDOW_AFTER_MATCH_MS = 30 * 1000;

function emitToRoom(io, roomId, event, payload) {
  const sockets = roomManager.getRoomSockets(roomId);
  for (const sid of sockets) {
    const sio = io.sockets.sockets.get(sid);
    if (sio) sio.emit(event, payload);
  }
}

/**
 * پنجره‌ی ویس رو برای پایان بازی باز می‌کنه و به کل room اطلاع می‌ده.
 * نسخه‌ی سبک‌شده‌ی openVoiceWindowAndNotify در socketHandler.js - فقط برای
 * حالت MATCH_OVER لازمه اینجا (BETWEEN_ROUNDS/LOBBY همچنان در socketHandler.js می‌مونن).
 */
function openMatchOverVoiceWindow(io, roomId) {
  voiceService.openVoiceWindow(roomId, 'MATCH_OVER', VOICE_WINDOW_AFTER_MATCH_MS, (evictedUserIds) => {
    for (const evictedUserId of evictedUserIds) {
      emitToRoom(io, roomId, 'voice:peer_left', { roomId, userId: evictedUserId });
    }
    emitToRoom(io, roomId, 'voice:window_closed', { roomId });
  });

  emitToRoom(io, roomId, 'voice:window_open', {
    roomId,
    reason: 'MATCH_OVER',
    durationMs: VOICE_WINDOW_AFTER_MATCH_MS,
  });
}

/**
 * بعد از این‌که یک match (چه با کارت بازیکن انسانی، چه با کارت ربات) تموم
 * می‌شه، این تابع باید صدا زده بشه: room رو FINISHED می‌کنه، رنک/پاداش
 * سکه/امتیاز کلن رو ثبت می‌کنه، game:match_over رو با اطلاعات کامل به کل
 * room اطلاع می‌ده، و پنجره‌ی ویس پایان بازی رو باز می‌کنه.
 *
 * @param {object} io - نمونه‌ی Socket.IO server
 * @param {string} roomId
 * @param {object} finishedGameSnapshot - room.game نهایی (خروجی engine.toJSON() +
 *   startedAt) که باید authoritative ذخیره بشه - از قبل از هر تاخیر/wait محاسبه شده.
 * @param {object} result - خروجی engine.playCard(...) شامل matchWinningTeam/setsWon
 */
async function finalizeMatchOver(io, roomId, finishedGameSnapshot, result) {
  // room رو تازه می‌خونیم و فقط status/game رو روش اعمال می‌کنیم - نه این‌که
  // یک آبجکت room قدیمی (از قبل از تاخیرهای broadcast) رو کورکورانه دوباره
  // ذخیره کنیم (که می‌تونست تغییرات هم‌زمان دیگه‌ای مثل جایگزینی ربات یک
  // seat غایب رو از بین ببره).
  const finalization = await withRoomLock(roomId, async () => {
    const freshRoom = await getRoom(roomId);
    if (!freshRoom) return null;

    // A stale client event, a duplicate Socket.IO delivery, and the bot and
    // human completion paths can all reach this function for the same room.
    // Once FINISHED is persisted, the side effects below must run exactly once.
    if (freshRoom.status === 'FINISHED') {
      return { room: freshRoom, duplicate: true };
    }

    freshRoom.status = 'FINISHED';
    freshRoom.game = finishedGameSnapshot; // نتیجه‌ی نهایی بازی - authoritative
    await saveRoom(freshRoom);
    return { room: freshRoom, duplicate: false };
  });
  if (!finalization || finalization.duplicate) return;

  const effectiveRoom = finalization.room || { game: finishedGameSnapshot, seats: [], mode: undefined };

  // این سه سرویس (رنک، پاداش سکه، امتیاز کلن) کاملاً مستقلن - هرکدوم روی
  // جدول‌های کاملاً جدا (UserRank/GameResult، CurrencyWallet، ClanWeeklyScore)
  // کار می‌کنن و هیچ‌کدوم خروجی اون یکی رو نمی‌خونه؛ هرکدوم هم از قبل catch
  // مستقل خودشو داره (خطای یکی نباید مانع بقیه یا مانع emit پایانی بشه).
  // نکته‌ی کارایی (باگ قبلی): قبلاً این سه تا کاملاً پشت‌سرهم await می‌شدن -
  // یعنی هر match_over، مجموع تاخیر هر سه سرویس (که هرکدوم خودشون چند
  // round-trip جدا به Postgres دارن) رو قبل از رسیدن game:match_over به
  // بازیکنان کامل می‌کشید. چون این دقیقاً پایان *هر* بازی‌ایه که اجرا می‌شه،
  // این یکی از پرتکرارترین و محسوس‌ترین نقاط تاخیر کل بک‌اند بود. با اجرای
  // هم‌زمان (Promise.all)، کل این مرحله فقط به‌اندازه‌ی کندترین سرویس طول
  // می‌کشه، نه مجموع سه‌تا.
  const durationSeconds = effectiveRoom.game?.startedAt
    ? Math.round((Date.now() - new Date(effectiveRoom.game.startedAt).getTime()) / 1000)
    : undefined;

  const [rankOutcome, rewardOutcome, clanOutcome] = await Promise.all([
    // اگه بازی RANKED بوده، امتیاز ELO/لیگ بازیکنان انسانی رو به‌روزرسانی کن و
    // نتیجه رو در دیتابیس ثبت کن. این باید قبل از emit باشه تا اگه کلاینت
    // بلافاصله بعد از match_over درخواست رتبه‌ی جدید رو بزنه، آماده باشه.
    effectiveRoom.mode === 'RANKED'
      ? rankService
          .applyRankedMatchResult({
            roomId,
            seats: effectiveRoom.seats,
            winningTeam: result.matchWinningTeam,
            setsWon: result.setsWon,
            durationSeconds,
          })
          .then((applied) => applied.playerResults)
          .catch((err) => {
            // خطای ثبت رتبه نباید مانع اطلاع بازیکنان از پایان بازی بشه - فقط
            // لاگ می‌کنیم و game:match_over رو بدون rankChanges می‌فرستیم.
            console.error(`[Rank] خطا در ثبت نتیجه‌ی رنک برای room ${roomId}:`, err);
            return null;
          })
      : Promise.resolve(null),

    // پاداش سکه به همه‌ی بازیکنان انسانی (برنده بیشتر، بازنده کمتر) - برای هر
    // mode (CASUAL/RANKED/PRIVATE/AI)، نه فقط RANKED.
    matchRewardService
      .awardMatchRewards({
        roomId,
        mode: effectiveRoom.mode,
        seats: effectiveRoom.seats,
        winningTeam: result.matchWinningTeam,
      })
      .catch((err) => {
        console.error(`[MatchReward] خطا در واریز پاداش پایان بازی برای room ${roomId}:`, err);
        return null;
      }),

    // اگه بازیکن(های) تیم برنده عضو یک کلن باشن، به امتیاز هفتگی کلن‌شون اضافه
    // می‌شه (نسخه‌ی ساده‌ی Clan Wars). این فقط برای پایان طبیعی بازی حساب
    // می‌شه، نه برای بازی‌های رهاشده (handlePlayerAbsence) - چون باخت خودکار
    // تیم مقابل به‌خاطر ترک بازیکن یک "برد" واقعی نیست.
    clanWarService
      .awardWinToClans({
        seats: effectiveRoom.seats,
        winningTeam: result.matchWinningTeam,
        mode: effectiveRoom.mode,
      })
      .catch((err) => {
        console.error(`[ClanWar] خطا در ثبت امتیاز هفتگی کلن برای room ${roomId}:`, err);
        return null;
      }),
  ]);

  const rankResults = rankOutcome;
  const coinRewards = rewardOutcome;
  const clanRewards = clanOutcome;

  emitToRoom(io, roomId, 'game:match_over', {
    winningTeam: result.matchWinningTeam,
    setsWon: result.setsWon,
    rankChanges: rankResults, // null اگه بازی RANKED نبوده یا ثبت رتبه خطا داد
    coinRewards, // پاداش سکه‌ی هر بازیکن انسانی - همیشه (برای هر mode) محاسبه می‌شه
    clanRewards, // آرایه‌ی کلن‌هایی که امتیاز هفتگی گرفتن (خالی اگه کسی عضو کلن نبود)
  });

  // بعد از پایان کل بازی، ویس‌چت برای ۳۰ ثانیه باز می‌شه - بعدش خودش خودکار
  // بسته می‌شه.
  openMatchOverVoiceWindow(io, roomId);
}

module.exports = {
  finalizeMatchOver,
};
