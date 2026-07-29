// نگه‌دارنده‌ی in-memory جلسات آموزش داخل‌برنامه‌ای (فاز ۱۵).
//
// چرا این یک ماژول کاملاً جداست (نه استفاده از room.service.js/Redis):
// آموزش تک‌نفره (کاربر + ۳ ربات ساکت اسکریپت‌شده)، همیشه یک سناریوی کاملاً
// ثابته، و قطع‌شدن وسط آموزش هیچ اهمیتی نداره (کاربر می‌تونه از اول شروع
// کنه - چیزی برای «ازدست‌دادن پیشرفت واقعی» وجود نداره). بردن این حالت به
// زیرساخت Redis/room.service.js (که برای reconnect، ranked abandonment،
// جایگزینی ربات هنگام غیبت، matchmaking و امثالش طراحی شده) فقط پیچیدگی
// اضافه می‌کرد بدون فایده‌ی واقعی - و ریسک تداخل با اون منطق‌های حساس رو
// هم اضافه می‌کرد. یک Map ساده‌ی socketId → TutorialEngine کاملاً کافیه.

const { TutorialEngine } = require('../game/hokm/tutorial/tutorialEngine');

// socketId → TutorialEngine
const sessions = new Map();

function startSession(socketId) {
  const engine = new TutorialEngine();
  sessions.set(socketId, engine);
  return engine;
}

function getSession(socketId) {
  return sessions.get(socketId) || null;
}

function endSession(socketId) {
  sessions.delete(socketId);
}

module.exports = {
  startSession,
  getSession,
  endSession,
};
