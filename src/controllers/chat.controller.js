// کنترلر endpoint های چت - فاز ۱۱
// ارسال واقعی پیام‌ها (زنده) از طریق سوکت انجام می‌شه (رجوع کن به socketHandler.js
// رویدادهای chat:direct_send / chat:clan_send / chat:game_send). این کنترلر
// فقط برای خوندن تاریخچه‌ست - وقتی کاربر یک صفحه‌ی چت رو باز می‌کنه و باید
// پیام‌های قبلی رو ببینه، قبل از این‌که سوکت به‌روزرسانی‌های جدید رو استریم کنه.

const chatService = require('../services/chat.service');
const clanService = require('../services/clan.service');

/**
 * GET /api/chat/direct/:otherUserId?limit=&before=
 */
async function getDirectHistoryHandler(req, res, next) {
  try {
    const limit = parseInt(req.query.limit, 10) || undefined;
    const messages = await chatService.getDirectHistory({
      userId: req.user.id,
      otherUserId: req.params.otherUserId,
      limit,
      before: req.query.before,
    });
    return res.status(200).json({ messages });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/chat/direct - لیست مکالمات اخیر کاربر جاری
 */
async function listRecentConversationsHandler(req, res, next) {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 30, 100);
    const conversations = await chatService.listRecentDirectConversations({ userId: req.user.id, limit });
    return res.status(200).json({ conversations });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/chat/clan/:clanId?limit=&before=
 */
async function getClanHistoryHandler(req, res, next) {
  try {
    // چت کلن خصوصیه - فقط عضو همون کلن حق خوندن تاریخچه رو داره. همون قیدی
    // که سمت سوکت (sendClanMessage) رعایت می‌شه، اینجا هم برای مسیر خواندن
    // باید اعمال بشه، وگرنه هر کاربر لاگین‌شده‌ای با دونستن clanId می‌تونست
    // چت خصوصی هر کلنی رو بخونه.
    const membership = await clanService.getMyClan({ userId: req.user.id });
    if (!membership || membership.id !== req.params.clanId) {
      return res.status(403).json({ error: 'عضو این کلن نیستی' });
    }

    const limit = parseInt(req.query.limit, 10) || undefined;
    const messages = await chatService.getClanHistory({
      clanId: req.params.clanId,
      limit,
      before: req.query.before,
    });
    return res.status(200).json({ messages });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getDirectHistoryHandler,
  listRecentConversationsHandler,
  getClanHistoryHandler,
};