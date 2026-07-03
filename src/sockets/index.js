const { Server } = require('socket.io');

/**
 * راه‌اندازی پایه‌ی Socket.IO روی سرور HTTP
 * فعلاً فقط اتصال و یه رویداد تست - منطق بازی تو فاز ۵ اضافه می‌شه
 */
function setupSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: '*', // فعلاً باز، بعداً محدود می‌شه
    },
  });

  io.on('connection', (socket) => {
    console.log(`🔌 کلاینت وصل شد: ${socket.id}`);

    // رویداد تست ساده - کلاینت پیام می‌فرسته، سرور همون رو پس می‌فرسته
    socket.on('ping_test', (data) => {
      console.log(`📩 پیام تست از ${socket.id}:`, data);
      socket.emit('pong_test', { received: data, serverTime: new Date().toISOString() });
    });

    socket.on('disconnect', (reason) => {
      console.log(`🔌 کلاینت قطع شد: ${socket.id} (دلیل: ${reason})`);
    });

    // رویدادهای آینده از همینجا اضافه می‌شن (فاز ۵):
    // socket.on('join_room', ...)
    // socket.on('play_card', ...)
    // socket.on('choose_hokm', ...)
  });

  return io;
}

module.exports = setupSocket;
