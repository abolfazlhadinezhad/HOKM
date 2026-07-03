// کوئری‌های آزمایشی برای بررسی صحت روابط بین جداول
// اجرا بعد از seed: node prisma/test-queries.js

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('========================================');
  console.log('تست ۱: گرفتن کاربر همراه با پروفایل و کیف‌پول');
  console.log('========================================');
  const userWithDetails = await prisma.user.findUnique({
    where: { username: 'ali_hokm' },
    include: {
      profile: true,
      currencyWallet: true,
    },
  });
  console.log(JSON.stringify(userWithDetails, null, 2));

  console.log('\n========================================');
  console.log('تست ۲: لیدربرد فصل فعلی برای بازی حکم (بر اساس ELO)');
  console.log('========================================');
  const activeSeason = await prisma.season.findFirst({ where: { isActive: true } });
  const leaderboard = await prisma.userRank.findMany({
    where: { seasonId: activeSeason.id, gameType: 'HOKM' },
    orderBy: { eloScore: 'desc' },
    include: { user: { select: { username: true } } },
  });
  leaderboard.forEach((r, i) => {
    console.log(`${i + 1}. ${r.user.username} - ELO: ${r.eloScore} (${r.tier})`);
  });

  console.log('\n========================================');
  console.log('تست ۳: نتیجه‌ی کامل یه بازی با همه‌ی بازیکن‌ها');
  console.log('========================================');
  const gameResult = await prisma.gameResult.findFirst({
    include: {
      players: { include: { user: { select: { username: true } } } },
      gameSession: true,
    },
  });
  console.log(`بازی: ${gameResult.gameType} | تیم برنده: ${gameResult.winningTeam}`);
  gameResult.players.forEach((p) => {
    console.log(`  - ${p.user.username}: تیم ${p.team}, برنده=${p.isWinner}, ELO تغییر=${p.eloChange}`);
  });

  console.log('\n========================================');
  console.log('تست ۴: اعضای کلن به همراه نقش‌ها');
  console.log('========================================');
  const clan = await prisma.clan.findFirst({
    include: { members: { include: { user: { select: { username: true } } } } },
  });
  console.log(`کلن: ${clan.name} [${clan.tag}]`);
  clan.members.forEach((m) => {
    console.log(`  - ${m.user.username}: ${m.role}`);
  });

  console.log('\n========================================');
  console.log('تست ۵: موجودی اقلام کاربر (Inventory)');
  console.log('========================================');
  const inventory = await prisma.userInventoryItem.findMany({
    where: { user: { username: 'ali_hokm' } },
    include: { shopItem: true },
  });
  inventory.forEach((i) => {
    console.log(`  - ${i.shopItem.name} (${i.shopItem.category})`);
  });

  console.log('\n========================================');
  console.log('تست ۶: تاریخچه‌ی تراکنش‌های سکه/الماس یه کاربر');
  console.log('========================================');
  const transactions = await prisma.currencyTransaction.findMany({
    where: { user: { username: 'ali_hokm' } },
    orderBy: { createdAt: 'desc' },
  });
  transactions.forEach((t) => {
    console.log(`  - ${t.type}: ${t.amount} ${t.currencyType} (موجودی بعد: ${t.balanceAfter})`);
  });

  console.log('\n========================================');
  console.log('تست ۷: پیشرفت دستاوردهای یه کاربر');
  console.log('========================================');
  const achievements = await prisma.userAchievement.findMany({
    where: { user: { username: 'reza_king' } },
    include: { achievement: true },
  });
  achievements.forEach((a) => {
    console.log(`  - ${a.achievement.title}: ${a.progress}/${a.achievement.targetValue} (کامل=${a.isCompleted})`);
  });

  console.log('\n========================================');
  console.log('تست ۸: لیست دوستان یه کاربر (هر دو طرف رابطه)');
  console.log('========================================');
  const user1 = await prisma.user.findUnique({ where: { username: 'ali_hokm' } });
  const friendships = await prisma.friendship.findMany({
    where: { OR: [{ userAId: user1.id }, { userBId: user1.id }] },
    include: {
      userA: { select: { username: true } },
      userB: { select: { username: true } },
    },
  });
  friendships.forEach((f) => {
    const friendName = f.userAId === user1.id ? f.userB.username : f.userA.username;
    console.log(`  - دوست با: ${friendName}`);
  });

  console.log('\n✅ همه‌ی کوئری‌های آزمایشی با موفقیت اجرا شدن.');
}

main()
  .catch((e) => {
    console.error('❌ خطا در اجرای کوئری‌ها:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
