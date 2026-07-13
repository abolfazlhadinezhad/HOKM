// سرویس امتیاز هفتگی کلن - فاز ۱۱ (نسخه‌ی ساده‌ی Clan Wars)
// مسئولیت: هر بار یکی از اعضای یک کلن یک بازی حکم رو می‌بره، چند امتیاز به
// کلنش تو هفته‌ی جاری اضافه می‌شه (awardWin، از socketHandler بعد از
// game:match_over صدا زده می‌شه). لیدربرد هفتگی کلن‌ها هم از همینجا خونده می‌شه.
//
// برخلاف ClanWar (نبرد مستقیم دو کلن که در schema فاز ۱ طراحی شده ولی هنوز
// منطقش پیاده نشده - برای فازهای بعدی/تورنمنت می‌مونه)، این یک رقابت جمعیه:
// هر کلن مستقل امتیاز جمع می‌کنه، نیازی به matching دو کلن با هم نیست.

const prisma = require('../config/prisma');

// امتیاز هر برد - بازی RANKED چون سخت‌تر و رقابتی‌تره امتیاز بیشتری می‌ده.
const WIN_SCORE_BY_MODE = {
  RANKED: 15,
  CASUAL: 10,
  PRIVATE: 10,
  AI: 0, // بازی با ربات به امتیاز کلن اضافه نمی‌کنه - رقابت واقعی نیست
};

/**
 * شروع هفته‌ی جاری (شنبه، نیمه‌شب UTC) رو برمی‌گردونه - مبنای گروه‌بندی
 * امتیاز هفتگی. جاوااسکریپت هفته رو از یکشنبه (0) شروع می‌کنه؛ برای گرفتن
 * شنبه (6) باید (day+1)%7 روز عقب بریم.
 */
function getCurrentWeekStart(now = new Date()) {
  const utcDay = now.getUTCDay(); // 0=یکشنبه .. 6=شنبه
  const daysSinceSaturday = (utcDay + 1) % 7;

  const weekStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  weekStart.setUTCDate(weekStart.getUTCDate() - daysSinceSaturday);
  return weekStart;
}

/**
 * وقتی یک بازی HOKM تموم می‌شه، به کلن هر عضو برنده (اگه عضو کلنی باشه) چند
 * امتیاز اضافه می‌کنه. بازیکنان بدون کلن یا bot ها (userId با پیشوند bot:)
 * نادیده گرفته می‌شن. اگه دو نفر از تیم برنده عضو یک کلن مشترک باشن، امتیاز
 * کلن دوبار اضافه می‌شه (هر عضو سهم خودش رو به کلن می‌ده - رفتار خواسته‌شده،
 * نه یک باگ: هر چی اعضای بیشتری از یک کلن با هم ببرن مشارکت بیشتری داشتن).
 *
 * @param {object} params
 * @param {Array<{seat:number, userId:string, isBot?:boolean}>} params.seats
 * @param {number} params.winningTeam - ۰ یا ۱
 * @param {'CASUAL'|'RANKED'|'PRIVATE'|'AI'} params.mode
 * @returns {Promise<Array<{clanId:string, clanName:string, scoreAdded:number, newScore:number}>>}
 */
async function awardWinToClans({ seats, winningTeam, mode }) {
  const scoreToAdd = WIN_SCORE_BY_MODE[mode] ?? 0;
  if (scoreToAdd <= 0) return [];

  const winningSeats = seats.filter((s) => s.seat % 2 === winningTeam && s.userId && !s.isBot);
  if (winningSeats.length === 0) return [];

  const memberships = await prisma.clanMember.findMany({
    where: { userId: { in: winningSeats.map((s) => s.userId) } },
    include: { clan: { select: { id: true, name: true } } },
  });
  if (memberships.length === 0) return [];

  const weekStart = getCurrentWeekStart();
  const results = [];

  // هر عضو برنده جدا پردازش می‌شه (نه گروه‌بندی بر اساس کلن) - طبق توضیح بالا
  // عمداً؛ ولی برای کم‌کردن round-trip به دیتابیس، تعداد امتیاز هر کلن رو اول جمع می‌زنیم.
  const scoreByClan = new Map(); // clanId -> { name, total }
  for (const membership of memberships) {
    const entry = scoreByClan.get(membership.clanId) || { name: membership.clan.name, total: 0 };
    entry.total += scoreToAdd;
    scoreByClan.set(membership.clanId, entry);
  }

  for (const [clanId, { name, total }] of scoreByClan.entries()) {
    const updated = await prisma.clanWeeklyScore.upsert({
      where: { clanId_weekStart: { clanId, weekStart } },
      update: { score: { increment: total } },
      create: { clanId, weekStart, score: total },
    });

    results.push({ clanId, clanName: name, scoreAdded: total, newScore: updated.score });
  }

  return results;
}

/**
 * لیدربرد هفتگی کلن‌ها (پیش‌فرض: هفته‌ی جاری).
 */
async function getWeeklyLeaderboard({ weekStart, limit = 50 } = {}) {
  const targetWeekStart = weekStart || getCurrentWeekStart();

  const entries = await prisma.clanWeeklyScore.findMany({
    where: { weekStart: targetWeekStart },
    orderBy: { score: 'desc' },
    take: Math.min(limit, 100),
    include: { clan: { select: { id: true, name: true, tag: true, avatarUrl: true } } },
  });

  return {
    weekStart: targetWeekStart,
    entries: entries.map((e, index) => ({
      rank: index + 1,
      clanId: e.clanId,
      name: e.clan.name,
      tag: e.clan.tag,
      avatarUrl: e.clan.avatarUrl,
      score: e.score,
    })),
  };
}

/**
 * امتیاز هفتگی جاری یک کلن مشخص (برای نمایش در صفحه‌ی خودِ کلن).
 */
async function getClanWeeklyScore({ clanId, weekStart } = {}) {
  const targetWeekStart = weekStart || getCurrentWeekStart();
  const entry = await prisma.clanWeeklyScore.findUnique({
    where: { clanId_weekStart: { clanId, weekStart: targetWeekStart } },
  });
  return { weekStart: targetWeekStart, score: entry?.score || 0 };
}

module.exports = {
  WIN_SCORE_BY_MODE,
  getCurrentWeekStart,
  awardWinToClans,
  getWeeklyLeaderboard,
  getClanWeeklyScore,
};
