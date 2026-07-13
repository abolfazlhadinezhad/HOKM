// کنترلر endpoint های کلن - فاز ۱۱

const clanService = require('../services/clan.service');
const clanWarService = require('../services/clanWar.service');

/**
 * POST /api/clans
 * body: { name, tag, description }
 */
async function createClanHandler(req, res, next) {
  try {
    const { name, tag, description } = req.body || {};
    const clan = await clanService.createClan({ creatorUserId: req.user.id, name, tag, description });
    return res.status(201).json(clan);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/clans/search?q=
 */
async function searchClansHandler(req, res, next) {
  try {
    const query = req.query.q || '';
    const limit = Math.min(parseInt(req.query.limit, 10) || 20, 50);
    const clans = await clanService.searchClans({ query, limit });
    return res.status(200).json({ clans });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/clans/me - کلن فعلی کاربر لاگین‌شده (یا null)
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
 */
async function getClanDetailsHandler(req, res, next) {
  try {
    const clan = await clanService.getClanDetails({ clanId: req.params.clanId });
    return res.status(200).json(clan);
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/clans/:clanId/join
 */
async function joinClanHandler(req, res, next) {
  try {
    await clanService.joinClan({ userId: req.user.id, clanId: req.params.clanId });
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/clans/leave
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
 * body: { role: 'DEPUTY' | 'MEMBER' }
 */
async function setMemberRoleHandler(req, res, next) {
  try {
    const { role } = req.body || {};
    const updated = await clanService.setMemberRole({
      leaderId: req.user.id,
      targetUserId: req.params.targetUserId,
      role,
    });
    return res.status(200).json(updated);
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/clans/members/:targetUserId/transfer-leadership
 */
async function transferLeadershipHandler(req, res, next) {
  try {
    await clanService.transferLeadership({ leaderId: req.user.id, newLeaderUserId: req.params.targetUserId });
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/clans/leaderboard/weekly - لیدربرد هفتگی کلن‌ها (نسخه‌ی ساده‌ی Clan Wars)
 */
async function getWeeklyLeaderboardHandler(req, res, next) {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const leaderboard = await clanWarService.getWeeklyLeaderboard({ limit });
    return res.status(200).json(leaderboard);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/clans/:clanId/weekly-score - امتیاز هفتگی جاری یک کلن خاص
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
