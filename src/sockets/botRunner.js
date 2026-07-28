// اجرای خودکار نوبت ربات‌ها روی سرور
// بعد از هر اکشن واقعی (شروع بازی، انتخاب حکم، بازی کارت)، این ماژول چک می‌کنه
// آیا نوبت بعدی مال یک seat رباتیه؛ اگه بله، خودش تصمیم می‌گیره و اکشن رو اجرا
// می‌کنه، بعد دوباره broadcast می‌کنه - این چرخه تا وقتی نوبت به یک بازیکن واقعی
// برسه یا بازی/دور تموم بشه ادامه پیدا می‌کنه.
//
// نکته‌ی همزمانی (concurrency): چون Node.js تک‌رشته‌ایه و هر await باعث برگشت به
// event loop می‌شه، از یک قفل ساده‌ی درون‌حافظه‌ای (processingRooms) استفاده می‌کنیم
// تا برای یک roomId مشخص، دو زنجیره‌ی اجرای ربات هم‌زمان راه نیفته. این فقط یک
// بهینه‌سازی (جلوگیری از کار تکراری) هست، نه تنها خط دفاعی: محافظت واقعی از
// withRoomLock (قفل واقعی روی Redis، مشترک با room.service.js و socketHandler.js)
// میاد - هر تصمیم واقعی ربات (کدوم حکم، کدوم کارت) و ذخیره‌ش، دقیقاً قبل از
// نوشتن، پشت همون قفل روی تازه‌ترین state انجام می‌شه. بدون این، اگه ربات درست
// وسط «فکرکردن» (تاخیر مصنوعی) بود و هم‌زمان یک بازیکن دیگه قطع/جایگزین ربات
// می‌شد یا خودِ بازیکن انسانیِ نوبت کارتش رو می‌زد، saveRoom ربات (که روی یک
// snapshot قدیمی کار می‌کرد) می‌تونست بی‌سروصدا اون تغییر رو از بین ببره.

const { getRoom, saveRoom, withRoomLock } = require('../services/gameState.repository');
const { HokmMatchEngine, PHASES } = require('../game/hokm');
const { decideHokmSuit, decideCardPlay } = require('../game/hokm/bot');
const roomManager = require('./roomManager');
const { finalizeMatchOver } = require('./matchFinalizer');

// حداقل/حداکثر تاخیر مصنوعی (میلی‌ثانیه) قبل از اکشن ربات - برای این‌که رفتار ربات
// آنی و رباتیک به نظر نرسه و کلاینت‌ها هم فرصت رندر انیمیشن‌های قبلی رو داشته باشن.
const BOT_MIN_DELAY_MS = 600;
const BOT_MAX_DELAY_MS = 1400;

// همون فاصله‌های زمانی‌ای که socketHandler.js برای اکشن بازیکن انسانی استفاده
// می‌کنه - تا کارت آخر هر دست (trick) هم وقتی ربات می‌زنه واقعاً روی صفحه دیده بشه.
const CARD_PLAYED_TO_TRICK_RESULT_DELAY_MS = 500;
const TRICK_RESULT_TO_STATE_DELAY_MS = 500;
const NEXT_ROUND_DELAY_MS = 1000;

// roomId هایی که الان یک چرخه‌ی پردازش ربات براشون در حال اجراست
const processingRooms = new Set();

function randomDelay() {
  return BOT_MIN_DELAY_MS + Math.random() * (BOT_MAX_DELAY_MS - BOT_MIN_DELAY_MS);
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * آیا seat مشخص‌شده در room فعلی، متعلق به یک ربات است؟
 */
function isBotSeat(room, seat) {
  const seatInfo = room.seats.find((s) => s.seat === seat);
  return Boolean(seatInfo && seatInfo.isBot);
}

function getBotDifficulty(room, seat) {
  const seatInfo = room.seats.find((s) => s.seat === seat);
  return (seatInfo && seatInfo.botDifficulty) || 'MEDIUM';
}

/**
 * نقطه‌ی ورود اصلی - بعد از هر broadcast مهم صدا زده می‌شه. اگه لازم باشه،
 * یک یا چند نوبت متوالی ربات رو پشت‌سرهم اجرا می‌کنه.
 *
 * @param {object} io - نمونه‌ی Socket.IO server
 * @param {string} roomId
 * @param {object} broadcastFns - توابع broadcast از socketHandler (برای جلوگیری از circular import)
 * @param {Function} broadcastFns.broadcastGameState
 * @param {Function} broadcastFns.broadcastRoomState
 * @param {Function} broadcastFns.emitToRoom - (roomId, event, payload) => void
 */
async function scheduleBotTurnsIfNeeded(io, roomId, broadcastFns) {
  if (processingRooms.has(roomId)) {
    return; // یک چرخه‌ی دیگه از قبل در حال اجراست - از تکرار جلوگیری کن
  }

  processingRooms.add(roomId);
  try {
    await runBotTurnLoop(io, roomId, broadcastFns);
  } finally {
    processingRooms.delete(roomId);
  }
}

/**
 * حلقه‌ی داخلی: تا وقتی نوبت جاری مال یک ربات باشه، یکی‌یکی اکشن‌ها رو اجرا می‌کنه.
 */
async function runBotTurnLoop(io, roomId, broadcastFns) {
  // محافظ در برابر حلقه‌ی بی‌نهایت. قبلاً این حلقه فقط یک دور (round) رو مدیریت
  // می‌کرد (حداکثر ۱۳ کارت × ۴ نفر ≈ ۵۲ اکشن)، ولی حالا که بعد از پایان یک دور
  // (اگه بازی هنوز تموم نشده) خودش با startNextRound ادامه می‌ده، در حالت نادر
  // «هر ۴ صندلی ربات» ممکنه لازم باشه چند دور پشت‌سرهم رو رد کنه تا یک تیم به
  // ۷ ست برسه؛ بنابراین این محدودیت رو سخاوتمندانه بالا نگه می‌داریم.
  const MAX_ITERATIONS = 700;
  let iterations = 0;

  while (iterations < MAX_ITERATIONS) {
    iterations += 1;

    // خواندن سبک و بدون قفل - فقط برای این‌که بفهمیم اصلاً نوبت رباته یا نه،
    // و اگه هست چقدر «فکر کردن» صبر کنیم. این snapshot ممکنه موقع تصمیم واقعی
    // (پایین‌تر) دیگه تازه نباشه - برای همین دوباره inside قفل چک می‌شه.
    const peek = await getRoom(roomId);
    if (!peek || !peek.game) return;
    const peekEngine = HokmMatchEngine.fromJSON(peek.game);

    if (peekEngine.roundEngine.phase === PHASES.HOKM_SELECTION) {
      if (!isBotSeat(peek, peekEngine.roundEngine.hakemSeat)) return; // نوبت بازیکن واقعیه

      await wait(randomDelay());

      // تصمیم واقعی + ذخیره، پشت قفل room و روی تازه‌ترین state (نه peek بالا).
      const outcome = await withRoomLock(roomId, async () => {
        const room = await getRoom(roomId);
        if (!room || !room.game) return { stop: true };
        const engine = HokmMatchEngine.fromJSON(room.game);

        // دوباره چک: تو فاصله‌ی «فکرکردن» بالا ممکنه فاز عوض شده باشه یا همون
        // seat دیگه رباتی نباشه (مثلاً بازیکن دقیقاً همون لحظه وصل شد).
        if (engine.roundEngine.phase !== PHASES.HOKM_SELECTION || !isBotSeat(room, engine.roundEngine.hakemSeat)) {
          return { skip: true };
        }

        const hakemSeat = engine.roundEngine.hakemSeat;
        const difficulty = getBotDifficulty(room, hakemSeat);
        const suit = decideHokmSuit(engine.roundEngine, hakemSeat, difficulty, room.game.lastRevealSequence || []);
        engine.chooseHokm(hakemSeat, suit);

        // نکته‌ی مهم (باگ قبلی): engine.toJSON() هیچ‌وقت startedAt رو برنمی‌گردونه
        // (این فیلد جزو state خودِ موتور نیست - فقط تو room.game نگه‌داری می‌شه).
        // بدون این حفظ صریح، هر بار که ربات تصمیم می‌گرفت، startedAt بی‌صدا از
        // room.game پاک می‌شد و محاسبه‌ی duration بازی (برای رنک) اشتباه می‌شد.
        const previousStartedAt = room.game.startedAt;
        room.game = engine.toJSON();
        room.game.startedAt = previousStartedAt;
        await saveRoom(room);
        return { suit, room };
      });

      if (outcome.stop) return;
      if (outcome.skip) continue;

      broadcastFns.emitToRoom(roomId, 'game:hokm_chosen', { hokmSuit: outcome.suit });
      broadcastFns.broadcastGameState(io, roomId, outcome.room);

      continue; // برو ببین بعد از این، نوبت کی هست (شاید بازم ربات باشه)
    }

    if (peekEngine.roundEngine.phase === PHASES.PLAYING) {
      if (!isBotSeat(peek, peekEngine.roundEngine.turnSeat)) return; // نوبت بازیکن واقعیه

      await wait(randomDelay());

      const playOutcome = await withRoomLock(roomId, async () => {
        const room = await getRoom(roomId);
        if (!room || !room.game) return { stop: true };
        const engine = HokmMatchEngine.fromJSON(room.game);

        if (engine.roundEngine.phase !== PHASES.PLAYING || !isBotSeat(room, engine.roundEngine.turnSeat)) {
          return { skip: true };
        }

        const seat = engine.roundEngine.turnSeat;
        const difficulty = getBotDifficulty(room, seat);
        const card = decideCardPlay(engine.roundEngine, seat, difficulty);
        const result = engine.playCard(seat, card);

        // startedAt رو حفظ کن - نگاه کن به توضیح مشابه بالاتر (HOKM_SELECTION)
        const previousStartedAt = room.game.startedAt;
        room.game = engine.toJSON();
        room.game.startedAt = previousStartedAt;
        await saveRoom(room);
        return { seat, card, result, engine, room };
      });

      if (playOutcome.stop) return;
      if (playOutcome.skip) continue;

      const { seat, card, result, engine, room } = playOutcome;

      broadcastFns.emitToRoom(roomId, 'game:card_played', { seat, card });

      // همون فاصله‌ی زمانی‌ای که socketHandler.js برای اکشن انسانی می‌ذاره؛ وگرنه
      // وقتی ربات آخرین کارت یک دست رو می‌زنه، همه‌ی رویدادها بی‌فاصله می‌رسن و
      // کلاینت اصلاً فرصت نمایش کارت چهارم رو پیدا نمی‌کنه. این تاخیرها عمداً
      // بیرون قفلن - روی نتیجه‌ی از قبل محاسبه‌شده کار می‌کنن، نیازی به state تازه ندارن.
      if (result.trickComplete) {
        await wait(CARD_PLAYED_TO_TRICK_RESULT_DELAY_MS);

        const lastTrick = engine.roundEngine.trickHistory[engine.roundEngine.trickHistory.length - 1];
        broadcastFns.emitToRoom(roomId, 'game:trick_result', {
          winningSeat: result.trickWinnerSeat,
          winningCard: lastTrick.winningCard,
          tricksWon: result.roundOver ? engine.roundHistory[engine.roundHistory.length - 1].tricksWon : engine.roundEngine.scoreState.tricksWon,
        });

        await wait(TRICK_RESULT_TO_STATE_DELAY_MS);
      }

      if (result.roundOver) {
        const finishedRoundResult = engine.roundHistory[engine.roundHistory.length - 1];
        broadcastFns.emitToRoom(roomId, 'game:round_over', {
          ...finishedRoundResult,
          setsWon: result.setsWon,
          matchOver: result.matchOver,
        });
      }

      broadcastFns.broadcastGameState(io, roomId, room);

      if (result.matchOver) {
        // نکته‌ی مهم (باگ قبلی): اینجا قبلاً فقط game:match_over ساده (بدون
        // rankChanges/coinRewards/clanRewards) emit می‌شد و room بدون صدا زدن
        // rankService/matchRewardService/clanWarService یا باز کردن پنجره‌ی
        // ویس پایان بازی FINISHED می‌شد - یعنی هر وقت ربات (نه بازیکن انسانی)
        // کارت پایانی match رو می‌زد (که در mode='AI' تقریباً همیشه همینه)،
        // بازیکنان انسانی هیچ سکه/رنک/امتیاز کلنی نمی‌گرفتن. حالا دقیقاً همون
        // finalizeMatchOver ای که socketHandler.js صدا می‌زنه استفاده می‌شه.
        await finalizeMatchOver(io, roomId, room.game, result);
        return; // بازی کاملاً تموم شد
      }

      if (result.roundOver) {
        // دور تموم شده ولی بازی ادامه داره - بعد از مکث کوتاه، دور بعدی رو خودکار شروع کن.
        await wait(NEXT_ROUND_DELAY_MS);

        const roundOutcome = await withRoomLock(roomId, async () => {
          const freshRoom = await getRoom(roomId);
          if (!freshRoom || !freshRoom.game) return { stop: true };
          const freshEngine = HokmMatchEngine.fromJSON(freshRoom.game);

          if (freshEngine.roundEngine.phase !== PHASES.ROUND_OVER) {
            return { alreadyStarted: true }; // یکی دیگه (مثلاً race با socketHandler) از قبل دور جدید رو شروع کرده
          }

          const { hakemSeat, revealSequence } = freshEngine.startNextRound();
          // startedAt رو حفظ کن (زمان شروع کل match، نه شروع این دور) - نگاه
          // کن به توضیح مشابه بالاتر (HOKM_SELECTION)
          const previousStartedAt = freshRoom.game.startedAt;
          freshRoom.game = freshEngine.toJSON();
          freshRoom.game.lastRevealSequence = revealSequence;
          freshRoom.game.startedAt = previousStartedAt;
          await saveRoom(freshRoom);
          return { started: true, hakemSeat, revealSequence, roundNumber: freshEngine.roundNumber, room: freshRoom };
        });

        if (roundOutcome.stop) return;
        if (roundOutcome.alreadyStarted) continue;

        broadcastFns.emitToRoom(roomId, 'game:started', {
          hakemSeat: roundOutcome.hakemSeat,
          revealSequence: roundOutcome.revealSequence,
          roundNumber: roundOutcome.roundNumber,
        });
        broadcastFns.broadcastGameState(io, roomId, roundOutcome.room);

        continue; // شاید حاکم دور جدید هم ربات باشه
      }

      continue;
    }

    // فاز ROUND_OVER (که الان دیگه به‌ندرت پیش میاد چون خودمون بالاتر هندلش می‌کنیم)
    // یا هر فاز ناشناخته‌ی دیگه - کاری از دست ربات ساخته نیست
    return;
  }
}

module.exports = {
  scheduleBotTurnsIfNeeded,
  isBotSeat,
  getBotDifficulty,
};