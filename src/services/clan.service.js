// سرویس کلن - فاز ۱۱ (اجتماعی و کلن)
// مسئولیت: ساخت/جست‌وجو/عضویت/خروج از کلن، مدیریت نقش‌ها (LEADER/DEPUTY/MEMBER)،
// و انتقال/انحلال رهبری. ClanWar/ClanWeeklyScore (نبرد و امتیاز هفتگی) در
// clanWar.service.js جداگانه پیاده شدن.
//
// قید مهم schema: هر کاربر حداکثر عضو یک کلن می‌تونه باشه (ClanMember.userId
// @unique) - همه‌ی توابع این فایل این محدودیت رو رعایت می‌کنن.

const prisma = require('../config/prisma');

class ClanError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'ClanError';
    this.statusCode = statusCode;
  }
}

const CLAN_NAME_MIN_LENGTH = 3;
const CLAN_NAME_MAX_LENGTH = 30;
const CLAN_TAG_MIN_LENGTH = 2;
const CLAN_TAG_MAX_LENGTH = 6;

function validateClanNameAndTag(name, tag) {
  if (!name || name.trim().length < CLAN_NAME_MIN_LENGTH || name.trim().length > CLAN_NAME_MAX_LENGTH) {
    throw new ClanError(`نام کلن باید بین ${CLAN_NAME_MIN_LENGTH} تا ${CLAN_NAME_MAX_LENGTH} کاراکتر باشه`);
  }
  if (!tag || tag.trim().length < CLAN_TAG_MIN_LENGTH || tag.trim().length > CLAN_TAG_MAX_LENGTH) {
    throw new ClanError(`مخفف کلن باید بین ${CLAN_TAG_MIN_LENGTH} تا ${CLAN_TAG_MAX_LENGTH} کاراکتر باشه`);
  }
}

/**
 * کلن جدید می‌سازه و سازنده رو به‌عنوان LEADER اولین عضوش می‌کنه. اگه
 * سازنده از قبل عضو یک کلن دیگه باشه، خطا می‌ده (باید اول ترکش کنه).
 */
async function createClan({ creatorUserId, name, tag, description }) {
  validateClanNameAndTag(name, tag);

  const existingMembership = await prisma.clanMember.findUnique({ where: { userId: creatorUserId } });
  if (existingMembership) {
    throw new ClanError('برای ساخت کلن جدید، اول باید از کلن فعلی خارج بشی', 409);
  }

  const normalizedTag = tag.trim().toUpperCase();

  try {
    return await prisma.$transaction(async (tx) => {
      const clan = await tx.clan.create({
        data: {
          name: name.trim(),
          tag: normalizedTag,
          description: description?.trim() || null,
        },
      });

      await tx.clanMember.create({
        data: { clanId: clan.id, userId: creatorUserId, role: 'LEADER' },
      });

      return clan;
    });
  } catch (err) {
    if (err.code === 'P2002') {
      // نقض یکتایی name یا tag
      throw new ClanError('نام یا مخفف این کلن قبلاً استفاده شده', 409);
    }
    throw err;
  }
}

/**
 * جست‌وجوی کلن‌ها با نام یا تگ (برای صفحه‌ی "پیوستن به کلن").
 */
async function searchClans({ query, limit = 20 }) {
  const clans = await prisma.clan.findMany({
    where: query
      ? {
          OR: [
            { name: { contains: query, mode: 'insensitive' } },
            { tag: { contains: query, mode: 'insensitive' } },
          ],
        }
      : undefined,
    orderBy: { createdAt: 'desc' },
    take: Math.min(limit, 50),
    include: { _count: { select: { members: true } } },
  });

  return clans.map((c) => ({
    id: c.id,
    name: c.name,
    tag: c.tag,
    description: c.description,
    avatarUrl: c.avatarUrl,
    capacity: c.capacity,
    memberCount: c._count.members,
  }));
}

/**
 * جزئیات کامل یک کلن (شامل لیست اعضا) رو برمی‌گردونه.
 */
async function getClanDetails({ clanId }) {
  const clan = await prisma.clan.findUnique({
    where: { id: clanId },
    include: {
      members: {
        orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
        include: { user: { select: { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } } } },
      },
    },
  });
  if (!clan) {
    throw new ClanError('کلن پیدا نشد', 404);
  }

  return {
    id: clan.id,
    name: clan.name,
    tag: clan.tag,
    description: clan.description,
    avatarUrl: clan.avatarUrl,
    capacity: clan.capacity,
    createdAt: clan.createdAt,
    members: clan.members.map((m) => ({
      userId: m.userId,
      username: m.user.username,
      displayName: m.user.profile?.displayName || m.user.username,
      avatarUrl: m.user.profile?.avatarUrl || null,
      role: m.role,
      joinedAt: m.joinedAt,
    })),
  };
}

/**
 * کلن فعلی یک کاربر رو برمی‌گردونه (یا null اگه عضو هیچ کلنی نیست) - برای
 * نوار پروفایل/منو که باید بدونه دکمه‌ی "کلن من" رو نشون بده یا "پیوستن به کلن".
 */
/**
 * فقط لیست userId های اعضای یک کلن رو برمی‌گردونه - بدون join به User/Profile.
 * برای مسیرهای پرتکراری مثل broadcast چت کلن (emitToClanMembers در
 * socketHandler.js) که فقط برای مسیریابی سوکت به userId نیاز دارن، نه به
 * username/avatar/displayName هر عضو - استفاده از getClanDetails اونجا یک
 * کوئری چندین برابر سنگین‌تر از چیزی بود که واقعاً لازم بود.
 */
async function getClanMemberIds({ clanId }) {
  const members = await prisma.clanMember.findMany({
    where: { clanId },
    select: { userId: true },
  });
  return members.map((m) => m.userId);
}

async function getMyClan({ userId }) {
  const membership = await prisma.clanMember.findUnique({
    where: { userId },
    include: { clan: true },
  });
  if (!membership) return null;

  return { ...membership.clan, myRole: membership.role };
}

/**
 * پیوستن به یک کلن (فعلاً بدون تایید رهبر - عضویت باز؛ محدودیت capacity رعایت می‌شه).
 */
async function joinClan({ userId, clanId }) {
  const existingMembership = await prisma.clanMember.findUnique({ where: { userId } });
  if (existingMembership) {
    throw new ClanError('اول باید از کلن فعلی خارج بشی', 409);
  }

  const clan = await prisma.clan.findUnique({
    where: { id: clanId },
    include: { _count: { select: { members: true } } },
  });
  if (!clan) {
    throw new ClanError('کلن پیدا نشد', 404);
  }
  if (clan._count.members >= clan.capacity) {
    throw new ClanError('این کلن پره', 409);
  }

  return prisma.clanMember.create({
    data: { clanId, userId, role: 'MEMBER' },
  });
}

/**
 * خروج از کلن. اگه رهبر (LEADER) بخواد خارج بشه و عضو دیگه‌ای مونده باشه،
 * رهبری باید قبلش صریحاً منتقل بشه (transferLeadership) - این تابع مستقیم
 * اجازه‌ی خروج رهبر با بقیه‌ی اعضا رو نمی‌ده، تا کلن هیچ‌وقت بدون رهبر نمونه.
 * اگه رهبر آخرین عضو باقی‌مانده باشه، خروجش کل کلن رو منحل می‌کنه.
 */
async function leaveClan({ userId }) {
  const membership = await prisma.clanMember.findUnique({ where: { userId } });
  if (!membership) {
    throw new ClanError('عضو هیچ کلنی نیستی', 404);
  }

  if (membership.role === 'LEADER') {
    const otherMembersCount = await prisma.clanMember.count({
      where: { clanId: membership.clanId, userId: { not: userId } },
    });

    if (otherMembersCount === 0) {
      // آخرین عضو - کل کلن منحل می‌شه
      await prisma.clan.delete({ where: { id: membership.clanId } });
      return { disbanded: true };
    }

    throw new ClanError('قبل از خروج، رهبری کلن رو به یکی دیگه منتقل کن', 409);
  }

  await prisma.clanMember.delete({ where: { userId } });
  return { disbanded: false };
}

/**
 * رهبر یک عضو دیگه رو اخراج می‌کنه.
 */
async function kickMember({ leaderId, targetUserId }) {
  const leaderMembership = await prisma.clanMember.findUnique({ where: { userId: leaderId } });
  if (!leaderMembership || leaderMembership.role !== 'LEADER') {
    throw new ClanError('فقط رهبر کلن می‌تونه عضو اخراج کنه', 403);
  }
  if (leaderId === targetUserId) {
    throw new ClanError('نمی‌تونی خودت رو اخراج کنی - از گزینه‌ی خروج استفاده کن');
  }

  const targetMembership = await prisma.clanMember.findUnique({ where: { userId: targetUserId } });
  if (!targetMembership || targetMembership.clanId !== leaderMembership.clanId) {
    throw new ClanError('این کاربر عضو کلن تو نیست', 404);
  }

  await prisma.clanMember.delete({ where: { userId: targetUserId } });
}

/**
 * رهبر نقش یک عضو دیگه رو تغییر می‌ده (مثلاً ارتقا به DEPUTY). برای انتقال
 * خودِ رهبری از transferLeadership استفاده کن.
 */
async function setMemberRole({ leaderId, targetUserId, role }) {
  if (!['DEPUTY', 'MEMBER'].includes(role)) {
    throw new ClanError('نقش نامعتبره - فقط DEPUTY یا MEMBER قابل‌تنظیم دستی هستن');
  }

  const leaderMembership = await prisma.clanMember.findUnique({ where: { userId: leaderId } });
  if (!leaderMembership || leaderMembership.role !== 'LEADER') {
    throw new ClanError('فقط رهبر کلن می‌تونه نقش تغییر بده', 403);
  }

  const targetMembership = await prisma.clanMember.findUnique({ where: { userId: targetUserId } });
  if (!targetMembership || targetMembership.clanId !== leaderMembership.clanId) {
    throw new ClanError('این کاربر عضو کلن تو نیست', 404);
  }

  return prisma.clanMember.update({ where: { userId: targetUserId }, data: { role } });
}

/**
 * رهبری کلن رو به یک عضو دیگه منتقل می‌کنه؛ رهبر قبلی به MEMBER تنزل پیدا می‌کنه.
 */
async function transferLeadership({ leaderId, newLeaderUserId }) {
  const leaderMembership = await prisma.clanMember.findUnique({ where: { userId: leaderId } });
  if (!leaderMembership || leaderMembership.role !== 'LEADER') {
    throw new ClanError('فقط رهبر فعلی می‌تونه رهبری رو منتقل کنه', 403);
  }
  if (leaderId === newLeaderUserId) {
    throw new ClanError('از قبل رهبر هستی');
  }

  const targetMembership = await prisma.clanMember.findUnique({ where: { userId: newLeaderUserId } });
  if (!targetMembership || targetMembership.clanId !== leaderMembership.clanId) {
    throw new ClanError('این کاربر عضو کلن تو نیست', 404);
  }

  await prisma.$transaction([
    prisma.clanMember.update({ where: { userId: newLeaderUserId }, data: { role: 'LEADER' } }),
    prisma.clanMember.update({ where: { userId: leaderId }, data: { role: 'MEMBER' } }),
  ]);
}

module.exports = {
  ClanError,
  createClan,
  searchClans,
  getClanDetails,
  getClanMemberIds,
  getMyClan,
  joinClan,
  leaveClan,
  kickMember,
  setMemberRole,
  transferLeadership,
};
