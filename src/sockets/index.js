const { Server } = require('socket.io');
const authMiddleware = require('./authMiddleware');
const handleSocket = require('./socketHandler');
const voiceService = require('../services/voice.service');
const { getRoom } = require('../services/gameState.repository');

// چند دقیقه یک‌بار کافیه - تعداد room های هم‌زمان معمولاً کم و state ردیابی‌شده
// در voice.service سبکه، پس هزینه‌ی این sweep ناچیزه؛ در عوض جلوی تجمع
// نامحدود entry های یتیم در طول عمر یک سرور long-running رو می‌گیره.
const VOICE_STATE_SWEEP_INTERVAL_MS = 10 * 60 * 1000;

async function sweepOrphanedVoiceState() {
  const trackedRoomIds = voiceService.listTrackedRoomIds();
  for (const roomId of trackedRoomIds) {
    try {
      const room = await getRoom(roomId);
      if (!room) {
        voiceService.destroyVoiceRoom(roomId);
      }
    } catch (err) {
      // یک خطای موقتی Redis نباید کل sweep رو متوقف کنه - همون roomId دور بعد دوباره چک می‌شه
      console.error(`[VoiceSweep] خطا در بررسی room ${roomId}:`, err);
    }
  }
}

function setupSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: '*',
    },
  });

  // JWT authentication on every connection
  io.use(authMiddleware);

  // Route all events through socketHandler
  io.on('connection', (socket) => handleSocket(socket, io));

  // حلقه‌ی دوره‌ای matchmaking (هر چند ثانیه صف‌های CASUAL/RANKED رو چک می‌کنه
  // و در صورت پر شدن، بازیکنان رو خودکار وارد یک room جدید می‌کنه).
  handleSocket.startMatchmakingLoop(io);

  // sweep دوره‌ای برای پاک‌سازی state یتیم ویس‌چت (نگاه کن به توضیح بالا)
  const voiceSweepHandle = setInterval(() => {
    sweepOrphanedVoiceState().catch((err) => console.error('[VoiceSweep] خطای غیرمنتظره:', err));
  }, VOICE_STATE_SWEEP_INTERVAL_MS);
  voiceSweepHandle.unref?.(); // این interval نباید مانع خاموش‌شدن graceful پروسه بشه

  return io;
}

module.exports = setupSocket;