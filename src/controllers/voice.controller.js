// کنترلر endpoint های ویس‌چت - فاز ۱۲
// خودِ signaling (join/leave/offer/answer/ICE candidate) کاملاً از طریق سوکت
// انجام می‌شه (رجوع کن به socketHandler.js، رویدادهای voice:*). این کنترلر
// فقط یک endpoint REST داره: گرفتن پیکربندی ICE servers - که کلاینت می‌تونه
// حتی قبل از اتصال سوکت (مثلاً هنگام بالا آمدن اپ) از سرور بخونه.

const voiceService = require('../services/voice.service');

/**
 * GET /api/voice/ice-servers
 */
function getIceServersHandler(req, res) {
  return res.status(200).json({ iceServers: voiceService.getIceServers() });
}

module.exports = {
  getIceServersHandler,
};
