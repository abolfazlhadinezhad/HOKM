// سرویس Matchmaking - صف‌بندی خودکار بازیکنان برای CASUAL و RANKED
// (فاز تکمیلی روی فاز ۹؛ چیزی که قبلاً نبود: بازیکن‌ها مجبور بودن roomId/کد
// دعوت رو دستی به هم بدن، حتی برای CASUAL و RANKED).
//
// طراحی:
//  - صف CASUAL: یک لیست ساده‌ی FIFO در Redis (RPUSH/LPOP). اولین ۴ نفری که
//    صف رو پر کنن، بدون در نظر گرفتن امتیاز جفت می‌شن - سرعت مهم‌تر از توازنه.
//  - صف RANKED: یک Sorted Set در Redis با score=eloScore. هر tick (هر ۲ ثانیه،
//    از طریق startMatchmakingLoop) صف رو می‌خونه و بازیکن‌هایی که فاصله‌ی
//    ELOشون از هم کمتر از یک "پنجره‌ی جست‌وجو" باشه رو گروه‌های ۴تایی می‌کنه.
//    این پنجره با گذشت زمان صف بزرگ‌تر می‌شه (تا کسی برای همیشه معطل نمونه).
//
// این فایل فقط مسئول matchmaking خالصه (کی با کی جفت می‌شه) - ساخت واقعی
// room و اطلاع‌رسانی به سوکت‌ها بر عهده‌ی socketHandler.js هست که این توابع
// رو صدا می‌زنه.

const redis = require('../config/redis');
const roomService = require('./room.service');
const rankService = require('./rank.service');

const CASUAL_QUEUE_KEY = 'hokm:matchmaking:casual';
const RANKED_QUEUE_KEY = 'hokm:matchmaking:ranked'; // Sorted Set: member=userId, score=eloScore
const RANKED_QUEUE_META_KEY = 'hokm:matchmaking:ranked:meta'; // Hash: userId -> JSON{displayName, joinedAt}
const CASUAL_QUEUE_META_KEY = 'hokm:matchmaking:casual:meta'; // Hash: userId -> JSON{displayName, joinedAt}

const PLAYERS_PER_MATCH = 4;

// پنجره‌ی جست‌وجوی اولیه‌ی ELO (بازیکنانی که امتیازشون حداکثر این مقدار با
// هم فرق داره، هم‌گروه می‌شن) و نرخ گسترش اون به‌ازای هر ثانیه‌ی انتظار در صف.
// مثال: بعد از ۳۰ ثانیه انتظار، پنجره از ۱۰۰ به ۱۰۰+۳۰*20=۷۰۰ می‌رسه.
const RANKED_INITIAL_ELO_WINDOW = 100;
const RANKED_ELO_WINDOW_GROWTH_PER_SECOND = 20;
const RANKED_MAX_ELO_WINDOW = 1000; // سقف - بعد از این دیگه عملاً محدودیتی نیست

class MatchmakingError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'MatchmakingError';
    this.statusCode = statusCode;
  }
}

// ----------------------------------------------------------------------------
// صف CASUAL (FIFO ساده)
// ----------------------------------------------------------------------------

/**
 * بازیکن رو به انتهای صف CASUAL اضافه می‌کنه. اگه از قبل تو صف باشه، بی‌اثره (idempotent).
 */
async function joinCasualQueue({ userId, displayName }) {
  // نکته‌ی مهم (باگ قبلی): چک‌کردن «تو صفی؟» (hexists) و اضافه‌کردن به صف
  // (rpush/hset) دو round-trip جدا به Redis بودن. اگه دو تا join_queue برای
  // همون userId خیلی نزدیک به هم برسن (مثلاً دوبار کلیک سریع دکمه، یک event
  // تکراری از کلاینت، یا رقابت بین reconnect و یک join جدید)، هر دو ممکن بود
  // hexists رو قبل از این‌که اولی hset بزنه صدا بزنن و هر دو false ببینن - در
  // نتیجه همون userId دوبار وارد لیست FIFO می‌شد. بعداً وقتی matchmaking این
  // ۴ نفر رو pop می‌کرد، همون بازیکن با خودش تو یک room جفت می‌شد (دو صندلی
  // برای یک نفر - دقیقاً همون چیزی که تو اسکرین‌شات دیده می‌شه).
  //
  // HSETNX این مشکل رو حل می‌کنه چون خودِ Redis این عملیات رو اتمیک اجرا
  // می‌کنه: فقط اگه field از قبل نبوده ستش می‌کنه و 1 برمی‌گردونه؛ اگه بوده،
  // بدون تغییر 0 برمی‌گردونه. یعنی «چک» و «رزرو کردن» یک عملیات واحدن، نه دوتا.
  const metaValue = JSON.stringify({ displayName: displayName || null, joinedAt: Date.now() });
  const claimed = await redis.hsetnx(CASUAL_QUEUE_META_KEY, userId, metaValue);
  if (!claimed) return { alreadyQueued: true };

  await redis.rpush(CASUAL_QUEUE_KEY, userId);
  return { alreadyQueued: false };
}

/**
 * بازیکن رو از صف CASUAL خارج می‌کنه (کاربر صریحاً انصراف داده، یا قطع شده).
 */
async function leaveCasualQueue({ userId }) {
  const multi = redis.multi();
  multi.lrem(CASUAL_QUEUE_KEY, 0, userId);
  multi.hdel(CASUAL_QUEUE_META_KEY, userId);
  await multi.exec();
}

/**
 * اگه صف CASUAL حداقل ۴ نفر داشته باشه، اولین ۴ نفر رو (به‌ترتیب ورود) بیرون
 * می‌کشه و یک room جدید با mode='CASUAL' براشون می‌سازه. اگه کمتر از ۴ نفر
 * باشه، چیزی برنمی‌گردونه (null) - صف دست‌نخورده می‌مونه.
 *
 * @returns {Promise<{room: object, userIds: string[]}|null>}
 */
async function tryFormCasualMatch() {
  const queueLength = await redis.llen(CASUAL_QUEUE_KEY);
  if (queueLength < PLAYERS_PER_MATCH) return null;

  // اتمی: چهار نفر اول رو از صف pop می‌کنیم. بین llen بالا و اینجا تئوریاً
  // race ممکنه (دو instance هم‌زمان)، پس دوباره طول واقعی pop‌شده رو چک می‌کنیم.
  //
  // محافظتی اضافه: اگه به هر دلیلی (مثلاً داده‌ی باقی‌مونده از قبل فیکس شدن
  // race مربوط به joinCasualQueue) همون userId بیش از یک بار تو لیست باشه،
  // اینجا نادیده‌ش می‌گیریم و pop رو ادامه می‌دیم تا ۴ نفر یکتا پیدا بشه -
  // وگرنه یک room با دو صندلی برای یک نفر ساخته می‌شد (همون باگی که یک
  // بازیکن رو دوبار روی میز نشون می‌داد).
  const userIds = [];
  const seenUserIds = new Set();
  while (userIds.length < PLAYERS_PER_MATCH) {
    const userId = await redis.lpop(CASUAL_QUEUE_KEY);
    if (!userId) break;
    if (seenUserIds.has(userId)) continue; // تکراری - دور بریز و برو سراغ نفر بعدی
    seenUserIds.add(userId);
    userIds.push(userId);
  }

  if (userIds.length < PLAYERS_PER_MATCH) {
    // کافی نبود (race با یک instance دیگه) - هر چی pop کردیم رو برگردون به جلوی صف
    if (userIds.length > 0) {
      await redis.lpush(CASUAL_QUEUE_KEY, ...userIds.reverse());
    }
    return null;
  }

  const metaEntries = await redis.hmget(CASUAL_QUEUE_META_KEY, ...userIds);
  await redis.hdel(CASUAL_QUEUE_META_KEY, ...userIds);

  const seatAssignments = userIds.map((userId, index) => {
    const meta = metaEntries[index] ? JSON.parse(metaEntries[index]) : {};
    return { userId, displayName: meta.displayName || null };
  });

  const room = await roomService.createRoomInternal({ mode: 'CASUAL', seatAssignments });
  return { room, userIds };
}

// ----------------------------------------------------------------------------
// صف RANKED (بر اساس ELO فصل جاری)
// ----------------------------------------------------------------------------

/**
 * بازیکن رو به صف RANKED اضافه می‌کنه؛ امتیاز ELO فعلی‌اش (فصل جاری) رو
 * می‌خونه و به‌عنوان score تو Sorted Set ذخیره می‌کنه.
 */
async function joinRankedQueue({ userId, displayName }) {
  const rankSummary = await rankService.getUserRankSummary({ userId });
  const eloScore = rankSummary.eloScore;

  // همون فیکس joinCasualQueue: چک («تو صفی؟») و رزرو باید یک عملیات اتمیک
  // باشن، نه hexists جدا از hset. صف RANKED خودش یک Sorted Set هست که ذاتاً
  // عضو تکراری نداره، ولی بدون این فیکس بازم ممکن بود دو تا join همزمان هر
  // دو از getUserRankSummary/hset رد بشن (کار اضافه، نه دیتای خراب) - این‌جوری
  // درست‌تر و هم‌الگو با CASUAL می‌مونه.
  const metaValue = JSON.stringify({ displayName: displayName || null, joinedAt: Date.now(), eloScore });
  const claimed = await redis.hsetnx(RANKED_QUEUE_META_KEY, userId, metaValue);
  if (!claimed) return { alreadyQueued: true };

  await redis.zadd(RANKED_QUEUE_KEY, eloScore, userId);
  return { alreadyQueued: false, eloScore };
}

/**
 * بازیکن رو از صف RANKED خارج می‌کنه.
 */
async function leaveRankedQueue({ userId }) {
  const multi = redis.multi();
  multi.zrem(RANKED_QUEUE_KEY, userId);
  multi.hdel(RANKED_QUEUE_META_KEY, userId);
  await multi.exec();
}

/**
 * پنجره‌ی مجاز اختلاف ELO رو بر اساس مدت‌زمان انتظار (ثانیه) محاسبه می‌کنه.
 */
function eloWindowForWaitSeconds(waitSeconds) {
  const window = RANKED_INITIAL_ELO_WINDOW + waitSeconds * RANKED_ELO_WINDOW_GROWTH_PER_SECOND;
  return Math.min(window, RANKED_MAX_ELO_WINDOW);
}

/**
 * صف RANKED رو برای یک گروه‌ ۴نفره‌ی قابل‌جفت‌شدن بررسی می‌کنه. منطق: قدیمی‌ترین
 * بازیکن صف (کسی که بیشتر از همه منتظره) رو مبنا می‌گیریم، پنجره‌ی ELO مجازش
 * رو بر اساس مدت انتظارش حساب می‌کنیم، و نزدیک‌ترین ۳ بازیکن دیگه (از نظر ELO)
 * که داخل این پنجره باشن رو باهاش جفت می‌کنیم. اگه به هر دلیل کافی نبود، آخرین
 * نفرها (بیشترین انتظار) رو دوباره امتحان می‌کنیم تا کسی گیر صف نمونه.
 *
 * @returns {Promise<{room: object, userIds: string[]}|null>}
 */
async function tryFormRankedMatch() {
  const totalQueued = await redis.zcard(RANKED_QUEUE_KEY);
  if (totalQueued < PLAYERS_PER_MATCH) return null;

  // همه‌ی بازیکنان صف رو با score (ELO) می‌خونیم [member, score, member, score, ...]
  const raw = await redis.zrange(RANKED_QUEUE_KEY, 0, -1, 'WITHSCORES');
  const entries = [];
  for (let i = 0; i < raw.length; i += 2) {
    entries.push({ userId: raw[i], eloScore: Number(raw[i + 1]) });
  }

  const metaEntries = await redis.hmget(RANKED_QUEUE_META_KEY, ...entries.map((e) => e.userId));
  entries.forEach((entry, index) => {
    const meta = metaEntries[index] ? JSON.parse(metaEntries[index]) : {};
    entry.joinedAt = meta.joinedAt || Date.now();
  });

  // مرتب‌سازی بر اساس قدیمی‌ترین اول - به کسی که بیشتر منتظره اولویت جفت‌شدن می‌دیم.
  entries.sort((a, b) => a.joinedAt - b.joinedAt);

  for (const anchor of entries) {
    const waitSeconds = (Date.now() - anchor.joinedAt) / 1000;
    const window = eloWindowForWaitSeconds(waitSeconds);

    const candidates = entries
      .filter((e) => e.userId !== anchor.userId && Math.abs(e.eloScore - anchor.eloScore) <= window)
      .sort((a, b) => Math.abs(a.eloScore - anchor.eloScore) - Math.abs(b.eloScore - anchor.eloScore));

    if (candidates.length < PLAYERS_PER_MATCH - 1) continue; // برای این anchor کافی نیست، anchor بعدی رو امتحان کن

    const group = [anchor, ...candidates.slice(0, PLAYERS_PER_MATCH - 1)];
    const userIds = group.map((g) => g.userId);

    // اتمی‌سازی خوش‌بینانه: همه‌ی این ۴ نفر رو از صف حذف می‌کنیم. اگه یکی‌شون
    // در همین فاصله توسط یک instance دیگه حذف شده باشه (race)، zrem صفر
    // برمی‌گردونه براش - در اون صورت match رو کنسل می‌کنیم و از اول تلاش می‌کنیم.
    const removedCounts = await Promise.all(userIds.map((id) => redis.zrem(RANKED_QUEUE_KEY, id)));
    const allRemoved = removedCounts.every((count) => count === 1);

    if (!allRemoved) {
      // بازگردوندن کسانی که واقعاً حذف شدن (تا از صف گم نشن) و تلاش مجدد در tick بعدی
      const toRestore = userIds.filter((_, idx) => removedCounts[idx] === 1);
      if (toRestore.length > 0) {
        const restoreEntries = group.filter((g) => toRestore.includes(g.userId));
        const multi = redis.multi();
        restoreEntries.forEach((g) => multi.zadd(RANKED_QUEUE_KEY, g.eloScore, g.userId));
        await multi.exec();
      }
      continue;
    }

    const groupMetaEntries = await redis.hmget(RANKED_QUEUE_META_KEY, ...userIds);
    await redis.hdel(RANKED_QUEUE_META_KEY, ...userIds);

    const seatAssignments = userIds.map((userId, index) => {
      const meta = groupMetaEntries[index] ? JSON.parse(groupMetaEntries[index]) : {};
      return { userId, displayName: meta.displayName || null };
    });

    const room = await roomService.createRoomInternal({ mode: 'RANKED', seatAssignments });
    return { room, userIds };
  }

  return null;
}

// ----------------------------------------------------------------------------
// وضعیت صف (برای نمایش «مدت انتظار» و امثال آن در کلاینت)
// ----------------------------------------------------------------------------

async function getQueueStatus({ userId, queueType }) {
  if (queueType === 'RANKED') {
    const meta = await redis.hget(RANKED_QUEUE_META_KEY, userId);
    if (!meta) return null;
    const parsed = JSON.parse(meta);
    const position = await rankedQueuePosition(userId);
    return {
      queueType: 'RANKED',
      joinedAt: parsed.joinedAt,
      waitSeconds: Math.round((Date.now() - parsed.joinedAt) / 1000),
      eloScore: parsed.eloScore,
      position,
      totalQueued: await redis.zcard(RANKED_QUEUE_KEY),
    };
  }

  const meta = await redis.hget(CASUAL_QUEUE_META_KEY, userId);
  if (!meta) return null;
  const parsed = JSON.parse(meta);
  const allIds = await redis.lrange(CASUAL_QUEUE_KEY, 0, -1);
  const position = allIds.indexOf(userId);
  return {
    queueType: 'CASUAL',
    joinedAt: parsed.joinedAt,
    waitSeconds: Math.round((Date.now() - parsed.joinedAt) / 1000),
    position: position === -1 ? null : position + 1,
    totalQueued: allIds.length,
  };
}

async function rankedQueuePosition(userId) {
  const rank = await redis.zrank(RANKED_QUEUE_KEY, userId); // 0-based بر اساس ELO صعودی، نه زمان صف
  return rank === null ? null : rank + 1;
}

/**
 * بازیکن رو از هر دو صف (احتیاطی) خارج می‌کنه - مثلاً موقع قطع اتصال سوکت،
 * چون نمی‌دونیم دقیقاً تو کدوم صف بوده.
 */
async function leaveAllQueues({ userId }) {
  await Promise.all([leaveCasualQueue({ userId }), leaveRankedQueue({ userId })]);
}

module.exports = {
  MatchmakingError,
  CASUAL_QUEUE_KEY,
  RANKED_QUEUE_KEY,
  PLAYERS_PER_MATCH,
  joinCasualQueue,
  leaveCasualQueue,
  tryFormCasualMatch,
  joinRankedQueue,
  leaveRankedQueue,
  tryFormRankedMatch,
  eloWindowForWaitSeconds,
  getQueueStatus,
  leaveAllQueues,
};