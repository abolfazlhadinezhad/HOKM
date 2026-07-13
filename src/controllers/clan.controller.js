// کنترلر endpoint های کلن - فاز ۱۱ (اجتماعی و کلن)
// مدیریت کلن (ساخت/جست‌وجو/عضویت/خروج/نقش‌ها) از clan.service.js، و لیدربرد/
// امتیاز هفتگی (نسخه‌ی ساده‌ی Clan Wars) از clanWar.service.js.
// چت کلن اینجا نیست - رجوع کن به chat.controller.js (تاریخچه) و
// socketHandler.js رویداد chat:clan_send (ارسال زنده).

const clanService = require('../services/clan.service');
const clanWarService = require('../services/clanWar.service');

/**
 * POST /api/clans
 * body: { name, tag, description? }
 */
async function createClanHandler(req, res, next) {
  try {
    const { name, tag, description } = req.body || {};
    const clan = await clanService.createClan({ creatorUserId: req.user.id, name, tag, description });
    return res.status(201).json({ clan });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/clans?query=&limit=
 * جست‌وجوی کلن‌ها (برای صفحه‌ی "پیوستن به کلن")
 */
async function searchClansHandler(req, res, next) {
  try {
    const { query, limit } = req.query || {};
    const clans = await clanService.searchClans({ query, limit: limit ? parseInt(limit, 10) : undefined });
    return res.status(200).json({ clans });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/clans/me
 * کلن فعلی کاربر جاری (یا null اگه عضو هیچ کلنی نیست)
 */
async function getMyClanHandler(req, res, next) {
  try {
    const clan = await clanService.getMyClan({ userId: req.user.id });
    return res.status(200).json({ clan });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/clans/:clanId
 * جزئیات کامل یک کلن (شامل لیست اعضا)
 */
async function getClanDetailsHandler(req, res, next) {
  try {
    const clan = await clanService.getClanDetails({ clanId: req.params.clanId });
    return res.status(200).json({ clan });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/clans/:clanId/join
 */
async function joinClanHandler(req, res, next) {
  try {
    const membership = await clanService.joinClan({ userId: req.user.id, clanId: req.params.clanId });
    return res.status(200).json({ membership });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/clans/leave
 * خروج از کلن فعلی کاربر جاری
 */
async function leaveClanHandler(req, res, next) {
  try {
    const result = await clanService.leaveClan({ userId: req.user.id });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/clans/members/:targetUserId/kick
 * فقط رهبر کلن جاری کاربر مجازه
 */
async function kickMemberHandler(req, res, next) {
  try {
    await clanService.kickMember({ leaderId: req.user.id, targetUserId: req.params.targetUserId });
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/clans/members/:targetUserId/role
 * body: { role } - فقط DEPUTY یا MEMBER
 */
async function setMemberRoleHandler(req, res, next) {
  try {
    const { role } = req.body || {};
    if (!role) {
      return res.status(400).json({ error: 'role الزامیه' });
    }
    const membership = await clanService.setMemberRole({
      leaderId: req.user.id,
      targetUserId: req.params.targetUserId,
      role,
    });
    return res.status(200).json({ membership });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/clans/leadership/transfer
 * body: { newLeaderUserId }
 */
async function transferLeadershipHandler(req, res, next) {
  try {
    const { newLeaderUserId } = req.body || {};
    if (!newLeaderUserId) {
      return res.status(400).json({ error: 'newLeaderUserId الزامیه' });
    }
    await clanService.transferLeadership({ leaderId: req.user.id, newLeaderUserId });
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/clans/leaderboard/weekly
 * لیدربرد هفتگی کلن‌ها (هفته‌ی جاری، پیش‌فرض)
 */
async function getWeeklyLeaderboardHandler(req, res, next) {
  try {
    const { limit } = req.query || {};
    const leaderboard = await clanWarService.getWeeklyLeaderboard({
      limit: limit ? parseInt(limit, 10) : undefined,
    });
    return res.status(200).json(leaderboard);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/clans/:clanId/weekly-score
 * امتیاز هفتگی جاری یک کلن مشخص
 */
async function getClanWeeklyScoreHandler(req, res, next) {
  try {
    const score = await clanWarService.getClanWeeklyScore({ clanId: req.params.clanId });
    return res.status(200).json(score);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createClanHandler,
  searchClansHandler,
  getMyClanHandler,
  getClanDetailsHandler,
  joinClanHandler,
  leaveClanHandler,
  kickMemberHandler,
  setMemberRoleHandler,
  transferLeadershipHandler,
  getWeeklyLeaderboardHandler,
  getClanWeeklyScoreHandler,
};