// اجرای خودکار نوبت ربات‌ها روی سرور
// بعد از هر اکشن واقعی (شروع بازی، انتخاب حکم، بازی کارت)، این ماژول چک می‌کنه
// آیا نوبت بعدی مال یک seat رباتیه؛ اگه بله، خودش تصمیم می‌گیره و اکشن رو اجرا
// می‌کنه، بعد دوباره broadcast می‌کنه - این چرخه تا وقتی نوبت به یک بازیکن واقعی
// برسه یا بازی/دور تموم بشه ادامه پیدا می‌کنه.
//
// نکته‌ی همزمانی (concurrency): چون Node.js تک‌رشته‌ایه و هر await باعث برگشت به
// event loop می‌شه، از یک قفل ساده‌ی درون‌حافظه‌ای (processingRooms) استفاده می‌کنیم
// تا برای یک roomId مشخص، دو زنجیره‌ی اجرای ربات هم‌زمان راه نیفته (مثلاً وقتی هم
// یک بازیکن کارت می‌زنه و هم تایمر disconnect تقریباً هم‌زمان seat رو با ربات پر می‌کنه).

const { getRoom, saveRoom } = require('../services/gameState.repository');
const { HokmRoundEngine, PHASES } = require('../game/hokm');
const { decideHokmSuit, decideCardPlay } = require('../game/hokm/bot');
const roomManager = require('./roomManager');

// حداقل/حداکثر تاخیر مصنوعی (میلی‌ثانیه) قبل از اکشن ربات - برای این‌که رفتار ربات
// آنی و رباتیک به نظر نرسه و کلاینت‌ها هم فرصت رندر انیمیشن‌های قبلی رو داشته باشن.
const BOT_MIN_DELAY_MS = 600;
const BOT_MAX_DELAY_MS = 1400;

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
  const MAX_ITERATIONS = 60; // محافظ در برابر حلقه‌ی بی‌نهایت (بیشتر از تعداد کل کارت‌های یک دور)
  let iterations = 0;

  while (iterations < MAX_ITERATIONS) {
    iterations += 1;

    const room = await getRoom(roomId);
    if (!room || !room.game) return;

    const engine = HokmRoundEngine.fromJSON(room.game);

    if (engine.phase === PHASES.HOKM_SELECTION) {
      if (!isBotSeat(room, engine.hakemSeat)) return; // نوبت بازیکن واقعیه

      await wait(randomDelay());

      const difficulty = getBotDifficulty(room, engine.hakemSeat);
      const suit = decideHokmSuit(engine, engine.hakemSeat, difficulty, room.game.lastRevealSequence || []);
      engine.chooseHokm(engine.hakemSeat, suit);

      room.game = engine.toJSON();
      await saveRoom(room);

      broadcastFns.emitToRoom(roomId, 'game:hokm_chosen', { hokmSuit: suit });
      broadcastFns.broadcastGameState(io, roomId);

      continue; // برو ببین بعد از این، نوبت کی هست (شاید بازم ربات باشه)
    }

    if (engine.phase === PHASES.PLAYING) {
      if (!isBotSeat(room, engine.turnSeat)) return; // نوبت بازیکن واقعیه

      await wait(randomDelay());

      const seat = engine.turnSeat;
      const difficulty = getBotDifficulty(room, seat);
      const card = decideCardPlay(engine, seat, difficulty);
      const result = engine.playCard(seat, card);

      room.game = engine.toJSON();
      await saveRoom(room);

      broadcastFns.emitToRoom(roomId, 'game:card_played', { seat, card });

      if (result.trickComplete) {
        const lastTrick = engine.trickHistory[engine.trickHistory.length - 1];
        broadcastFns.emitToRoom(roomId, 'game:trick_result', {
          winningSeat: result.trickWinnerSeat,
          winningCard: lastTrick.winningCard,
          tricksWon: engine.scoreState.tricksWon,
        });
      }

      if (result.roundOver) {
        broadcastFns.emitToRoom(roomId, 'game:round_over', engine.roundResult);
      }

      broadcastFns.broadcastGameState(io, roomId);

      if (result.roundOver) return; // دور تموم شد - چرخه رو متوقف کن

      continue;
    }

    // فاز HAKEM_SELECTION یا ROUND_OVER - کاری از دست ربات ساخته نیست
    return;
  }
}

module.exports = {
  scheduleBotTurnsIfNeeded,
  isBotSeat,
  getBotDifficulty,
};