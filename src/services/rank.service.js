// سرویس رنک و امتیازدهی - فاز ۹
// مسئولیت: محاسبه‌ی ELO تیمی، تعیین لیگ (Tier) بر اساس امتیاز، مدیریت فصل
// (Season) جاری، و ثبت نتیجه‌ی بازی‌های RANKED در دیتابیس (GameResult +
// UserRank). فقط بازی‌های RANKED روی امتیاز اثر می‌ذارن - CASUAL و AI هرگز
// این سرویس رو صدا نمی‌زنن.

const prisma = require('../config/prisma');

// ----------------------------------------------------------------------------
// تنظیمات فرمول ELO
// ----------------------------------------------------------------------------

const DEFAULT_ELO = 1000;
const K_FACTOR = 32; // ضریب حساسیت تغییر امتیاز به ازای هر بازی

// در حکم تیم برنده/بازنده مشخصه (نه امتیاز عددی مثل شطرنج)، پس امتیاز واقعی
// (S) همیشه ۱ برای برنده و ۰ برای بازنده‌ست.
const SCORE_WIN = 1;
const SCORE_LOSS = 0;

// ----------------------------------------------------------------------------
// تنظیمات لیگ (Tier)
// ----------------------------------------------------------------------------

// آستانه‌ی حداقل امتیاز برای هر لیگ - بر اساس ترتیب enum RankTier در schema.prisma
const TIER_THRESHOLDS = [
  { tier: 'MASTER', min: 1800 },
  { tier: 'DIAMOND', min: 1500 },
  { tier: 'GOLD', min: 1250 },
  { tier: 'SILVER', min: 1100 },
  { tier: 'BRONZE', min: -Infinity },
];

/**
 * امتیاز ELO رو به یکی از لیگ‌های BRONZE..MASTER نگاشت می‌کنه.
 */
function tierForElo(eloScore) {
  const found = TIER_THRESHOLDS.find((t) => eloScore >= t.min);
  return found ? found.tier : 'BRONZE';
}

/**
 * احتمال برد مورد انتظار طرف A در برابر B، طبق فرمول استاندارد ELO.
 */
function expectedScore(ratingA, ratingB) {
  return 1 / (1 + 10 ** ((ratingB - ratingA) / 400));
}

/**
 * تغییر امتیاز ELO یک تیم رو نسبت به تیم مقابل حساب می‌کنه.
 * @param {number} teamRating - میانگین امتیاز تیم خودی (یا امتیاز فردی، بسته به مدل)
 * @param {number} opponentRating - میانگین امتیاز تیم حریف
 * @param {boolean} didWin
 * @returns {number} مقدار تغییر (می‌تونه منفی باشه) - گرد شده به عدد صحیح
 */
function calculateEloChange(teamRating, opponentRating, didWin) {
  const expected = expectedScore(teamRating, opponentRating);
  const actual = didWin ? SCORE_WIN : SCORE_LOSS;
  return Math.round(K_FACTOR * (actual - expected));
}

// ----------------------------------------------------------------------------
// مدیریت فصل (Season)
// ----------------------------------------------------------------------------

// کش درون‌حافظه‌ای فصل فعال - نکته‌ی کارایی: getActiveSeason یک مسیر بسیار
// پرتکراره (هر پیوستن به صف RANKED، هر ثبت نتیجه‌ی بازی رنک، هر لیدربرد) ولی
// خودِ فصل فعال عملاً هیچ‌وقت عوض نمی‌شه مگر با rotateSeason (یک اکشن دستی/
// cron که هر ~۹۰ روز یک‌بار اتفاق می‌افته). بدون کش، این یعنی یک کوئری کامل
// Postgres برای دیتایی که ۹۹.۹۹٪ وقت‌ها هیچ فرقی با چند ثانیه پیش نداره. یک
// TTL کوتاه (نه کش بی‌نهایت) عمداً انتخاب شده تا اگه چند instance جدا از این
// سرویس روی چند process اجرا بشن و rotateSeason از یکی‌شون صدا زده بشه، بقیه
// حداکثر بعد از همین TTL کوتاه با فصل جدید هماهنگ بشن - نه این‌که برای همیشه
// عقب بمونن. invalidateActiveSeasonCache هم صراحتاً بعد از rotateSeason صدا
// زده می‌شه تا instance ای که خودش rotate کرده حتی همون TTL کوتاه رو هم صبر نکنه.
const ACTIVE_SEASON_CACHE_TTL_MS = 30 * 1000;
let activeSeasonCache = { season: null, expiresAt: 0 };

function invalidateActiveSeasonCache() {
  activeSeasonCache = { season: null, expiresAt: 0 };
}

/**
 * فصل جاری (isActive=true) رو برمی‌گردونه. اگه هیچ فصل فعالی وجود نداشته
 * باشه (مثلاً اولین اجرای سرور)، یک فصل پیش‌فرض ۹۰ روزه می‌سازه.
 */
async function getActiveSeason() {
  if (activeSeasonCache.season && Date.now() < activeSeasonCache.expiresAt) {
    return activeSeasonCache.season;
  }

  let season = await prisma.season.findFirst({ where: { isActive: true } });
  if (!season) {
    const startDate = new Date();
    const endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + 90);

    season = await prisma.season.create({
      data: {
        name: `فصل ${await nextSeasonNumber()}`,
        startDate,
        endDate,
        isActive: true,
      },
    });
  }

  activeSeasonCache = { season, expiresAt: Date.now() + ACTIVE_SEASON_CACHE_TTL_MS };
  return season;
}

async function nextSeasonNumber() {
  const count = await prisma.season.count();
  return count + 1;
}

/**
 * فصل جاری رو می‌بنده (isActive=false) و یک فصل جدید با تاریخ شروع الان
 * می‌سازه و فعالش می‌کنه. رتبه‌ی کاربران ریست نمی‌شه/پاک نمی‌شه (UserRank های
 * فصل قبلی برای آرشیو/تاریخچه باقی می‌مونن)، فقط فصل جدید از امتیاز پایه‌ی
 * DEFAULT_ELO برای همه شروع می‌شه چون UserRank هر کاربر per-season جداست.
 *
 * @param {object} [options]
 * @param {number} [options.durationDays=90]
 */
async function rotateSeason({ durationDays = 90 } = {}) {
  const current = await prisma.season.findFirst({ where: { isActive: true } });

  const startDate = new Date();
  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + durationDays);

  const newSeason = await prisma.$transaction(async (tx) => {
    if (current) {
      await tx.season.update({ where: { id: current.id }, data: { isActive: false } });
    }

    const seasonCount = await tx.season.count();
    return tx.season.create({
      data: {
        name: `فصل ${seasonCount + 1}`,
        startDate,
        endDate,
        isActive: true,
      },
    });
  });

  invalidateActiveSeasonCache();
  return newSeason;
}

/**
 * رکورد UserRank کاربر رو برای فصل/بازی مشخص برمی‌گردونه؛ اگه وجود نداره
 * با مقادیر پیش‌فرض می‌سازه (upsert).
 */
async function getOrCreateUserRank({ userId, seasonId, gameType = 'HOKM' }) {
  return prisma.userRank.upsert({
    where: { userId_seasonId_gameType: { userId, seasonId, gameType } },
    update: {},
    create: {
      userId,
      seasonId,
      gameType,
      eloScore: DEFAULT_ELO,
      tier: tierForElo(DEFAULT_ELO),
      gamesPlayed: 0,
      gamesWon: 0,
    },
  });
}

// ----------------------------------------------------------------------------
// اعمال نتیجه‌ی یک بازی RANKED تمام‌شده
// ----------------------------------------------------------------------------

/**
 * نتیجه‌ی یک match تمام‌شده‌ی RANKED رو پردازش می‌کنه:
 *  - GameSession/GameResult/GameResultPlayer در Postgres ثبت می‌کنه (تاریخچه)
 *  - UserRank هر ۴ بازیکن رو طبق فرمول ELO تیمی به‌روزرسانی می‌کنه
 *  - لیگ (tier) هر بازیکن رو بر اساس امتیاز جدید تنظیم می‌کنه
 *
 * فقط باید برای room.mode === 'RANKED' صدا زده بشه؛ بازیکن‌های bot (userId با
 * پیشوند bot:) از محاسبه‌ی امتیاز و ثبت رکورد حذف می‌شن - ربات‌ها رتبه ندارن.
 *
 * @param {object} params
 * @param {string} params.roomId
 * @param {Array<{seat:number, userId:string, displayName?:string, isBot?:boolean}>} params.seats
 * @param {number} params.winningTeam - ۰ یا ۱
 * @param {object} params.setsWon - مثلاً { 0: 7, 1: 4 }
 * @param {number} [params.durationSeconds]
 * @returns {Promise<{seasonId: string, playerResults: Array}>}
 */
async function applyRankedMatchResult({ roomId, seats, winningTeam, setsWon, durationSeconds }) {
  const humanSeats = seats.filter((s) => s.userId && !s.isBot);

  // بازی رنک باید هر ۴ صندلی انسان باشه؛ ولی اگه به هر دلیلی (بازیکن بعداً با
  // ربات جایگزین شده و از این تابع رد شده) انسانی نمونده، کاری برای رتبه‌بندی نیست.
  if (humanSeats.length === 0) {
    return { seasonId: null, playerResults: [] };
  }

  const season = await getActiveSeason();

  // میانگین امتیاز فعلی هر تیم (فقط از بین بازیکنان انسانی؛ اگه یک صندلی
  // ربات باشه از میانگین تیم خودش کنار گذاشته می‌شه چون ربات رتبه نداره -
  // در عمل بازی RANKED نباید اصلاً صندلی ربات داشته باشه).
  const fetchedRanks = await Promise.all(
    humanSeats.map((seat) => getOrCreateUserRank({ userId: seat.userId, seasonId: season.id })),
  );
  const ranksBySeat = new Map(humanSeats.map((seat, index) => [seat.seat, fetchedRanks[index]]));

  const teamAvgElo = { 0: 0, 1: 0 };
  for (const team of [0, 1]) {
    const teamSeats = seats.filter((s) => (s.seat % 2) === team && ranksBySeat.has(s.seat));
    const teamRanks = teamSeats.map((s) => ranksBySeat.get(s.seat));
    teamAvgElo[team] = teamRanks.length
      ? Math.round(teamRanks.reduce((sum, r) => sum + r.eloScore, 0) / teamRanks.length)
      : DEFAULT_ELO;
  }

  // ثبت تاریخچه‌ی بازی (GameSession + GameResult + GameResultPlayer)
  const gameSession = await prisma.gameSession.create({
    data: {
      gameType: 'HOKM',
      playerCount: 'FOUR',
      mode: 'RANKED',
      status: 'FINISHED',
      startedAt: new Date(Date.now() - (durationSeconds ? durationSeconds * 1000 : 0)),
      endedAt: new Date(),
      participants: {
        create: seats.map((s) => ({
          userId: s.isBot ? null : s.userId,
          isBot: !!s.isBot,
          botDifficulty: s.isBot ? s.botDifficulty || null : null,
          seatPosition: s.seat,
        })),
      },
    },
  });

  const gameResult = await prisma.gameResult.create({
    data: {
      gameSessionId: gameSession.id,
      gameType: 'HOKM',
      winningTeam,
      finalScoreJson: setsWon,
      durationSeconds: durationSeconds ?? null,
    },
  });

  const playerResults = await Promise.all(humanSeats.map(async (seat) => {
    const team = seat.seat % 2;
    const didWin = team === winningTeam;
    const rank = ranksBySeat.get(seat.seat);
    const opponentTeam = team === 0 ? 1 : 0;

    const eloChange = calculateEloChange(teamAvgElo[team], teamAvgElo[opponentTeam], didWin);
    const newElo = Math.max(0, rank.eloScore + eloChange);
    const newTier = tierForElo(newElo);

    const [updatedRank] = await Promise.all([
      prisma.userRank.update({
        where: { id: rank.id },
        data: {
          eloScore: newElo,
          tier: newTier,
          gamesPlayed: { increment: 1 },
          gamesWon: { increment: didWin ? 1 : 0 },
        },
      }),
      prisma.gameResultPlayer.create({
        data: {
          gameResultId: gameResult.id,
          userId: seat.userId,
          team,
          isWinner: didWin,
          scoreEarned: didWin ? 1 : 0,
          eloChange,
        },
      }),
    ]);

    return {
      userId: seat.userId,
      seat: seat.seat,
      team,
      didWin,
      eloBefore: rank.eloScore,
      eloAfter: newElo,
      eloChange,
      tierBefore: rank.tier,
      tierAfter: newTier,
      gamesPlayed: updatedRank.gamesPlayed,
      gamesWon: updatedRank.gamesWon,
    };
  }));

  return { seasonId: season.id, gameSessionId: gameSession.id, playerResults };
}

// ----------------------------------------------------------------------------
// خواندن اطلاعات رنک (برای API)
// ----------------------------------------------------------------------------

/**
 * رتبه/آمار کاربر مشخص رو در فصل جاری برمی‌گردونه (اگه بازی رنکی نکرده باشه،
 * رکورد پیش‌فرض ساخته می‌شه).
 */
async function getUserRankSummary({ userId, gameType = 'HOKM' }) {
  const season = await getActiveSeason();
  const rank = await getOrCreateUserRank({ userId, seasonId: season.id, gameType });
  const position = await getLeaderboardPosition({ userId, seasonId: season.id, gameType });

  return {
    season: { id: season.id, name: season.name, startDate: season.startDate, endDate: season.endDate },
    eloScore: rank.eloScore,
    tier: rank.tier,
    gamesPlayed: rank.gamesPlayed,
    gamesWon: rank.gamesWon,
    winRate: rank.gamesPlayed > 0 ? Number(((rank.gamesWon / rank.gamesPlayed) * 100).toFixed(1)) : 0,
    globalRank: position,
  };
}

/**
 * جایگاه کاربر در لیدربرد جهانی فصل جاری (۱-based)؛ اگه رکوردی نداشته باشه null.
 */
async function getLeaderboardPosition({ userId, seasonId, gameType = 'HOKM' }) {
  const rank = await prisma.userRank.findUnique({
    where: { userId_seasonId_gameType: { userId, seasonId, gameType } },
  });
  if (!rank) return null;

  const higherCount = await prisma.userRank.count({
    where: {
      seasonId,
      gameType,
      OR: [
        { eloScore: { gt: rank.eloScore } },
        { eloScore: rank.eloScore, id: { lt: rank.id } },
      ],
    },
  });

  return higherCount + 1;
}

/**
 * لیدربرد جهانی فصل جاری (صفحه‌بندی‌شده).
 * @param {object} params
 * @param {number} [params.limit=50]
 * @param {number} [params.offset=0]
 * @param {'HOKM'} [params.gameType]
 */
async function getGlobalLeaderboard({ limit = 50, offset = 0, gameType = 'HOKM' } = {}) {
  const season = await getActiveSeason();

  const entries = await prisma.userRank.findMany({
    where: { seasonId: season.id, gameType },
    orderBy: [{ eloScore: 'desc' }, { gamesWon: 'desc' }],
    skip: offset,
    take: limit,
    include: {
      user: { select: { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } } },
    },
  });

  return {
    season: { id: season.id, name: season.name },
    entries: entries.map((e, index) => ({
      rank: offset + index + 1,
      userId: e.userId,
      username: e.user.username,
      displayName: e.user.profile?.displayName || e.user.username,
      avatarUrl: e.user.profile?.avatarUrl || null,
      eloScore: e.eloScore,
      tier: e.tier,
      gamesPlayed: e.gamesPlayed,
      gamesWon: e.gamesWon,
    })),
  };
}

/**
 * لیدربرد محدود به لیست دوستان کاربر (فاز ۱۱ Friendship رو استفاده می‌کنه).
 * اگه سیستم دوستی هنوز کسی رو برنگردونه، فقط خود کاربر تو نتیجه‌ست.
 */
async function getFriendsLeaderboard({ userId, gameType = 'HOKM' }) {
  const season = await getActiveSeason();

  const friendships = await prisma.friendship.findMany({
    where: { OR: [{ userAId: userId }, { userBId: userId }] },
  });

  const friendIds = friendships.map((f) => (f.userAId === userId ? f.userBId : f.userAId));
  const userIds = [userId, ...friendIds];

  const entries = await prisma.userRank.findMany({
    where: { seasonId: season.id, gameType, userId: { in: userIds } },
    orderBy: [{ eloScore: 'desc' }],
    include: {
      user: { select: { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } } },
    },
  });

  return {
    season: { id: season.id, name: season.name },
    entries: entries.map((e, index) => ({
      rank: index + 1,
      userId: e.userId,
      username: e.user.username,
      displayName: e.user.profile?.displayName || e.user.username,
      avatarUrl: e.user.profile?.avatarUrl || null,
      eloScore: e.eloScore,
      tier: e.tier,
      gamesPlayed: e.gamesPlayed,
      gamesWon: e.gamesWon,
      isSelf: e.userId === userId,
    })),
  };
}

module.exports = {
  DEFAULT_ELO,
  K_FACTOR,
  TIER_THRESHOLDS,
  tierForElo,
  expectedScore,
  calculateEloChange,
  getActiveSeason,
  invalidateActiveSeasonCache,
  rotateSeason,
  getOrCreateUserRank,
  applyRankedMatchResult,
  getUserRankSummary,
  getLeaderboardPosition,
  getGlobalLeaderboard,
  getFriendsLeaderboard,
};
