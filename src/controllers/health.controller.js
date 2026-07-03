const prisma = require('../config/prisma');
const redis = require('../config/redis');

/**
 * بررسی سلامت کلی سرور: خودش، دیتابیس، و Redis
 */
async function healthCheck(req, res) {
  const status = {
    server: 'ok',
    database: 'unknown',
    redis: 'unknown',
    timestamp: new Date().toISOString(),
  };

  // تست دیتابیس با یه کوئری ساده
  try {
    await prisma.$queryRaw`SELECT 1`;
    status.database = 'ok';
  } catch (err) {
    status.database = 'error';
    status.databaseError = err.message;
  }

  // تست Redis با ping
  try {
    const pong = await redis.ping();
    status.redis = pong === 'PONG' ? 'ok' : 'error';
  } catch (err) {
    status.redis = 'error';
    status.redisError = err.message;
  }

  const isHealthy = status.database === 'ok' && status.redis === 'ok';
  res.status(isHealthy ? 200 : 503).json(status);
}

module.exports = { healthCheck };
