// نقطه‌ی ورود ماژول منطق بازی حکم - فاز ۴

const constants = require('./constants');
const deck = require('./deck');
const dealer = require('./dealer');
const hokmSelection = require('./hokmSelection');
const trickRules = require('./trickRules');
const scoring = require('./scoring');
const turnOrder = require('./turnOrder');
const { HokmRoundEngine, PHASES, GameStateError } = require('./gameEngine');
const { HokmMatchEngine, MATCH_PHASES, SETS_TO_WIN_MATCH } = require('./matchEngine');
const bot = require('./bot');
const tutorial = require('./tutorial');

module.exports = {
  ...constants,
  ...deck,
  ...dealer,
  ...hokmSelection,
  ...trickRules,
  ...scoring,
  ...turnOrder,
  HokmRoundEngine,
  PHASES,
  GameStateError,
  HokmMatchEngine,
  MATCH_PHASES,
  SETS_TO_WIN_MATCH,
  bot,
  tutorial,
};
