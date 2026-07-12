require('dotenv').config();

const http = require('http');
const createApp = require('./app');
const setupSocket = require('./sockets');
const prisma = require('./config/prisma');
const redis = require('./config/redis');
const handleSocket = require('./sockets/socketHandler');

const PORT = process.env.PORT || 3000;

async function startServer() {
  const app = createApp();
  const httpServer = http.createServer(app);

  // راه‌اندازی Socket.IO روی همون HTTP server
  setupSocket(httpServer);

  httpServer.listen(PORT, () => {
    console.log(`🚀 سرور روی پورت ${PORT} در حال اجراست`);
    console.log(`   http://localhost:${PORT}`);
    console.log(`   Health check: http://localhost:${PORT}/api/health`);
  });

  // خاموشی تمیز - قطع اتصال دیتابیس و Redis قبل از بسته‌شدن پروسه
  const gracefulShutdown = async (signal) => {
    console.log(`\n${signal} دریافت شد. در حال خاموشی تمیز...`);
    handleSocket.stopMatchmakingLoop();
    httpServer.close(async () => {
      await prisma.$disconnect();
      redis.disconnect();
      console.log('✅ سرور با موفقیت خاموش شد.');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('❌ خطا در راه‌اندازی سرور:', err);
  process.exit(1);
});