// نقطه‌ی ورود ماژول آموزش داخل‌برنامه‌ای حکم ۴ نفره - فاز ۱۵

const script = require('./script');
const dealRigger = require('./dealRigger');
const dealPlan = require('./dealPlan');
const { TutorialEngine, TutorialActionError, TUTORIAL_STEPS } = require('./tutorialEngine');

module.exports = {
  ...script,
  ...dealRigger,
  ...dealPlan,
  TutorialEngine,
  TutorialActionError,
  TUTORIAL_STEPS,
};
