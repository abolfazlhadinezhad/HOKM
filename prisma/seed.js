// اسکریپت وارد کردن داده‌ی نمونه (seed) برای تست دیتابیس
// اجرا: node prisma/seed.js

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('شروع وارد کردن داده‌ی نمونه...');

  // ---- کاربران نمونه ----
  const user1 = await prisma.user.create({
    data: {
      phoneNumber: '+989120000001',
      username: 'ali_hokm',
      profile: {
        create: { displayName: 'علی', bio: 'عاشق حکم!' },
      },
      currencyWallet: {
        create: { coinBalance: 1000, gemBalance: 10 },
      },
    },
  });

  const user2 = await prisma.user.create({
    data: {
      phoneNumber: '+989120000002',
      username: 'sara_pro',
      profile: {
        create: { displayName: 'سارا' },
      },
      currencyWallet: {
        create: { coinBalance: 500, gemBalance: 0 },
      },
    },
  });

  const user3 = await prisma.user.create({
    data: {
      phoneNumber: '+989120000003',
      username: 'reza_king',
      profile: { create: { displayName: 'رضا' } },
      currencyWallet: { create: { coinBalance: 2000, gemBalance: 50 } },
    },
  });

  const user4 = await prisma.user.create({
    data: {
      phoneNumber: '+989120000004',
      username: 'niloofar',
      profile: { create: { displayName: 'نیلوفر' } },
      currencyWallet: { create: { coinBalance: 750, gemBalance: 5 } },
    },
  });

  console.log('۴ کاربر نمونه ساخته شد.');

  // ---- فصل نمونه ----
  const season1 = await prisma.season.create({
    data: {
      name: 'فصل ۱ - تابستان ۱۴۰۵',
      startDate: new Date('2026-06-21'),
      endDate: new Date('2026-09-21'),
      isActive: true,
    },
  });

  // ---- رنک نمونه برای هر کاربر در بازی حکم ----
  for (const [user, elo, tier] of [
    [user1, 1200, 'SILVER'],
    [user2, 1000, 'BRONZE'],
    [user3, 1800, 'DIAMOND'],
    [user4, 1050, 'BRONZE'],
  ]) {
    await prisma.userRank.create({
      data: {
        userId: user.id,
        seasonId: season1.id,
        gameType: 'HOKM',
        eloScore: elo,
        tier: tier,
        gamesPlayed: 20,
        gamesWon: 10,
      },
    });
  }

  console.log('فصل و رنک‌های نمونه ساخته شد.');

  // ---- آیتم‌های شاپ نمونه ----
  const cardBack = await prisma.shopItem.create({
    data: {
      name: 'پشت کارت طلایی',
      category: 'CARD_BACK',
      priceCoin: 300,
      description: 'یه طرح شیک طلایی برای پشت کارت‌هات',
    },
  });

  await prisma.shopItem.create({
    data: {
      name: 'پشت کارت سنتی ایرانی',
      category: 'CARD_BACK',
      priceCoin: 450,
      description: 'طرح تذهیب سنتی برای پشت کارت‌ها',
    },
  });

  const tableTheme = await prisma.shopItem.create({
    data: {
      name: 'میز چوبی سنتی',
      category: 'TABLE_THEME',
      priceCoin: 500,
    },
  });

  await prisma.shopItem.create({
    data: {
      name: 'میز مخملی سبز',
      category: 'TABLE_THEME',
      priceCoin: 500,
      description: 'همون حس میزهای کازینو',
    },
  });

  const avatarFrame = await prisma.shopItem.create({
    data: {
      name: 'قاب الماسی',
      category: 'AVATAR_FRAME',
      priceGem: 20,
    },
  });

  await prisma.shopItem.create({
    data: {
      name: 'آواتار شاه',
      category: 'AVATAR',
      priceCoin: 800,
      priceGem: 15, // هم با سکه هم با الماس قابل‌خریده - کاربر انتخاب می‌کنه
    },
  });

  await prisma.shopItem.create({
    data: {
      name: 'آواتار وزیر',
      category: 'AVATAR',
      priceCoin: 600,
    },
  });

  console.log('۷ آیتم شاپ نمونه ساخته شد.');

  // ---- بسته‌های الماس نمونه (برای درگاه پرداخت زرین‌پال - فاز ۱۰) ----
  await prisma.gemPackage.createMany({
    data: [
      { name: 'بسته‌ی کوچک', gemAmount: 50, priceToman: 25000, sortOrder: 1 },
      { name: 'بسته‌ی متوسط', gemAmount: 120, priceToman: 50000, sortOrder: 2 },
      { name: 'بسته‌ی بزرگ', gemAmount: 300, priceToman: 110000, sortOrder: 3 },
      { name: 'بسته‌ی ویژه', gemAmount: 700, priceToman: 240000, sortOrder: 4 },
    ],
  });

  console.log('۴ بسته‌ی الماس نمونه ساخته شد.');

  // ---- خرید نمونه ----
  await prisma.userInventoryItem.create({
    data: {
      userId: user1.id,
      shopItemId: cardBack.id,
      source: 'PURCHASE',
    },
  });

  await prisma.currencyTransaction.create({
    data: {
      userId: user1.id,
      currencyType: 'COIN',
      amount: -300,
      type: 'SPEND_SHOP',
      balanceAfter: 700,
      metadataJson: { shopItemId: cardBack.id },
    },
  });

  console.log('تراکنش و خرید نمونه ساخته شد.');

  // ---- کلن نمونه ----
  const clan1 = await prisma.clan.create({
    data: {
      name: 'شیرهای حکم',
      tag: 'LOH',
      description: 'کلنی برای حرفه‌ای‌های حکم',
      members: {
        create: [
          { userId: user3.id, role: 'LEADER' },
          { userId: user1.id, role: 'MEMBER' },
        ],
      },
    },
  });

  console.log('کلن نمونه ساخته شد.');

  // ---- دستاورد نمونه ----
  const achievement1 = await prisma.achievement.create({
    data: {
      key: 'WIN_100_HOKM',
      title: '۱۰۰ بازی حکم بردن',
      description: 'صد بار برنده‌ی بازی حکم بشو',
      targetValue: 100,
      rewardCoin: 1000,
      rewardGem: 5,
    },
  });

  await prisma.userAchievement.create({
    data: {
      userId: user3.id,
      achievementId: achievement1.id,
      progress: 45,
      isCompleted: false,
    },
  });

  console.log('دستاورد نمونه ساخته شد.');

  // ---- بازی نمونه (یه GameSession کامل با ۴ بازیکن) ----
  const gameSession1 = await prisma.gameSession.create({
    data: {
      gameType: 'HOKM',
      playerCount: 'FOUR',
      mode: 'RANKED',
      status: 'FINISHED',
      startedAt: new Date(Date.now() - 3600 * 1000),
      endedAt: new Date(),
      participants: {
        create: [
          { userId: user1.id, seatPosition: 0 },
          { userId: user2.id, seatPosition: 1 },
          { userId: user3.id, seatPosition: 2 },
          { userId: user4.id, seatPosition: 3 },
        ],
      },
    },
  });

  const gameResult1 = await prisma.gameResult.create({
    data: {
      gameSessionId: gameSession1.id,
      gameType: 'HOKM',
      winningTeam: 0,
      finalScoreJson: { team0: 13, team1: 8 },
      durationSeconds: 1800,
      players: {
        create: [
          { userId: user1.id, team: 0, isWinner: true, scoreEarned: 25, eloChange: 15 },
          { userId: user3.id, team: 0, isWinner: true, scoreEarned: 25, eloChange: 15 },
          { userId: user2.id, team: 1, isWinner: false, scoreEarned: 5, eloChange: -12 },
          { userId: user4.id, team: 1, isWinner: false, scoreEarned: 5, eloChange: -12 },
        ],
      },
    },
  });

  console.log('یه بازی نمونه‌ی کامل حکم ساخته شد.');

  // ---- درخواست دوستی نمونه ----
  await prisma.friendRequest.create({
    data: {
      senderId: user2.id,
      receiverId: user1.id,
      status: 'PENDING',
    },
  });

  await prisma.friendship.create({
    data: {
      userAId: user1.id,
      userBId: user3.id,
    },
  });

  console.log('درخواست دوستی و دوستی نمونه ساخته شد.');

  console.log('\n✅ تمام داده‌های نمونه با موفقیت وارد شدن.');
}

main()
  .catch((e) => {
    console.error('❌ خطا در وارد کردن داده‌ی نمونه:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
