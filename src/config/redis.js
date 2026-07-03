// اتصال به Redis - برای state زنده‌ی بازی (فاز ۴ به بعد) و کش

const Redis = require('ioredis');

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

const redis = new Redis(redisUrl, {
  maxRetriesPerRequest: 3,
  retryStrategy(times) {
    // تلاش مجدد با فاصله‌ی افزایشی، حداکثر ۲ ثانیه
    return Math.min(times * 100, 2000);
  },
});

redis.on('connect', () => {
  console.log('✅ Redis وصل شد');
});

redis.on('error', (err) => {
  console.error('❌ خطای اتصال Redis:', err.message);
});

module.exports = redis;
