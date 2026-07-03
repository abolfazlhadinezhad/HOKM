// singleton برای PrismaClient - هیچ‌وقت جای دیگه‌ای new PrismaClient() نساز
// این جلوی مشکل "too many connections" رو موقع hot-reload توسعه می‌گیره

const { PrismaClient } = require('@prisma/client');

const globalForPrisma = global;

const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

module.exports = prisma;
