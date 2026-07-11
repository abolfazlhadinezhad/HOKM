// نقطه‌ی ورود ماژول ربات (AI) - فاز ۸

const handAnalysis = require('./handAnalysis');
const easyBot = require('./easyBot');
const mediumBot = require('./mediumBot');
const hardBot = require('./hardBot');
const botController = require('./botController');

module.exports = {
  handAnalysis,
  easyBot,
  mediumBot,
  hardBot,
  ...botController,
};
