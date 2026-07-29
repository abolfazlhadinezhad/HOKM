// سناریوی ثابتِ آموزش داخل‌برنامه‌ای حکم ۴ نفره (فاز ۱۵).
//
// این فایل «طرح» کامل یک دورِ آموزشی رو نگه می‌داره: یک دیل کاملاً ثابت
// (نه رندوم) که کاربر (seat 0) رو حاکم می‌کنه و دستش رو طوری می‌چینه که
// بشه هر مرحله‌ی آموزشی (بردن با پیشتازی، باختن یک دست، مجبور به بریدن با
// حکم، برنده‌شدن دور) رو دقیقاً و به‌شکل قابل‌پیش‌بینی نشون داد.
//
// نکته‌ی مهم: این فایل هیچ رندومی تولید نمی‌کنه و از هیچ Math.random ای
// استفاده نمی‌کنه. صحت کامل این سناریو (قانونی‌بودن هر بازی، برنده‌ی هر
// دست، و پایان دور دقیقاً در دست نهم) با اجرای واقعی روی HokmRoundEngine
// تست و تأیید شده - نگاه کن به __tests__/tutorial.script.test.js.

const { RANKS, SUITS } = require('../constants');

const TUTORIAL_HOKM_SUIT = 'SPADES';
const USER_SEAT = 0;

/**
 * دست هر ۴ نفر (seat 0 تا 3)، هرکدوم دقیقاً ۱۳ کارت. seat 0 (کاربر) و seat 2
 * هم‌تیمی‌ان؛ seat 1 و seat 3 هم‌تیمی‌ان (طبق TEAM_OF_SEAT معمول بازی).
 *
 * ترتیب داخل هر آرایه مهم نیست (فقط مجموعه‌ی کارت‌ها مهمه) - ترتیب واقعی
 * بازی‌کردن از روی TRICK_PLAN پایین‌تر مشخص می‌شه.
 */
const SCRIPTED_HANDS = {
  0: ['A_HEARTS', '3_DIAMONDS', '2_SPADES', 'A_SPADES', 'Q_DIAMONDS', '5_HEARTS', '9_SPADES', '7_SPADES', '10_SPADES', 'J_SPADES', 'Q_SPADES', '5_DIAMONDS', '6_DIAMONDS'],
  1: ['2_HEARTS', 'K_DIAMONDS', 'A_CLUBS', '3_SPADES', '7_DIAMONDS', '6_HEARTS', '10_HEARTS', '8_SPADES', 'J_HEARTS', 'Q_HEARTS', '4_CLUBS', '5_CLUBS', '6_CLUBS'],
  2: ['3_HEARTS', '4_DIAMONDS', '2_CLUBS', '4_SPADES', '8_DIAMONDS', '7_HEARTS', 'K_HEARTS', 'K_SPADES', '10_DIAMONDS', 'J_DIAMONDS', 'A_DIAMONDS', '7_CLUBS', '8_CLUBS'],
  3: ['4_HEARTS', '2_DIAMONDS', '3_CLUBS', '5_SPADES', '9_DIAMONDS', '8_HEARTS', '9_HEARTS', '6_SPADES', '9_CLUBS', '10_CLUBS', 'J_CLUBS', 'Q_CLUBS', 'K_CLUBS'],
};

/**
 * طرح دقیق ۹ دست (trick) که این دور آموزشی رو تشکیل می‌دن. هر ورودی:
 *   - leader: seat ای که این دست رو شروع می‌کنه (باید با turnSeat واقعی موتور برابر باشه)
 *   - plays: ترتیب دقیق seat+card برای این دست (۴ نفر، به ترتیب نوبت)
 *   - teach: کلید پیام آموزشی که باید *قبل* از اجرای اکشن کاربر نشون داده بشه
 *
 * بازیکن واقعی فقط seat 0 (USER_SEAT) هست؛ بقیه‌ی seat ها «ربات ساکت»ان که
 * دقیقاً همون کارتی که اینجا نوشته شده رو بازی می‌کنن - نه بر اساس هیچ
 * منطق تصمیم‌گیری واقعی.
 */
const TRICK_PLAN = [
  {
    // دست ۱: کاربر با آس دل شروع می‌کنه و می‌بره - نمونه‌ی «شروع دست و بردن با کارت قوی»
    leader: 0,
    plays: [
      { seat: 0, cardId: 'A_HEARTS' },
      { seat: 1, cardId: '2_HEARTS' },
      { seat: 2, cardId: '3_HEARTS' },
      { seat: 3, cardId: '4_HEARTS' },
    ],
    teachKey: 'LEAD_AND_WIN',
    expectedWinnerSeat: 0,
  },
  {
    // دست ۲: کاربر با خشت پایین شروع می‌کنه، حریف با شاه می‌بره - نمونه‌ی «باختن یک دست»
    leader: 0,
    plays: [
      { seat: 0, cardId: '3_DIAMONDS' },
      { seat: 1, cardId: 'K_DIAMONDS' },
      { seat: 2, cardId: '4_DIAMONDS' },
      { seat: 3, cardId: '2_DIAMONDS' },
    ],
    teachKey: 'LOSE_TRICK',
    expectedWinnerSeat: 1,
  },
  {
    // دست ۳: حریف با آس گشنیز شروع می‌کنه؛ کاربر گشنیز نداره (void) و با حکم می‌بره
    leader: 1,
    plays: [
      { seat: 1, cardId: 'A_CLUBS' },
      { seat: 2, cardId: '2_CLUBS' },
      { seat: 3, cardId: '3_CLUBS' },
      { seat: 0, cardId: '2_SPADES' },
    ],
    teachKey: 'VOID_AND_TRUMP',
    expectedWinnerSeat: 0,
  },
  {
    // دست ۴: کاربر خودش با حکم (پیک) شروع می‌کنه و می‌بره
    leader: 0,
    plays: [
      { seat: 0, cardId: 'A_SPADES' },
      { seat: 1, cardId: '3_SPADES' },
      { seat: 2, cardId: '4_SPADES' },
      { seat: 3, cardId: '5_SPADES' },
    ],
    teachKey: 'LEAD_TRUMP',
    expectedWinnerSeat: 0,
  },
  {
    // دست ۵: کاربر با خشت قوی شروع می‌کنه و می‌بره
    leader: 0,
    plays: [
      { seat: 0, cardId: 'Q_DIAMONDS' },
      { seat: 1, cardId: '7_DIAMONDS' },
      { seat: 2, cardId: '8_DIAMONDS' },
      { seat: 3, cardId: '9_DIAMONDS' },
    ],
    teachKey: 'LEAD_AND_WIN',
    expectedWinnerSeat: 0,
  },
  {
    // دست ۶: کاربر شروع می‌کنه ولی حریف (seat 3) با دل قوی‌تر می‌بره
    leader: 0,
    plays: [
      { seat: 0, cardId: '5_HEARTS' },
      { seat: 1, cardId: '6_HEARTS' },
      { seat: 2, cardId: '7_HEARTS' },
      { seat: 3, cardId: '8_HEARTS' },
    ],
    teachKey: 'LOSE_TRICK',
    expectedWinnerSeat: 3,
  },
  {
    // دست ۷: حریف شروع می‌کنه، هم‌تیمی کاربر (seat 2) با شاه دل می‌بره
    leader: 3,
    plays: [
      { seat: 3, cardId: '9_HEARTS' },
      { seat: 0, cardId: '9_SPADES' },
      { seat: 1, cardId: '10_HEARTS' },
      { seat: 2, cardId: 'K_HEARTS' },
    ],
    teachKey: 'TEAMMATE_WINS',
    expectedWinnerSeat: 0,
  },
  {
    // دست ۸: کاربر شروع می‌کنه، هم‌تیمی‌اش با شاه پیک می‌بره
    leader: 0,
    plays: [
      { seat: 0, cardId: 'Q_SPADES' },
      { seat: 1, cardId: '8_SPADES' },
      { seat: 2, cardId: 'K_SPADES' },
      { seat: 3, cardId: '6_SPADES' },
    ],
    teachKey: 'TEAMMATE_WINS',
    expectedWinnerSeat: 2,
  },
  {
    // دست ۹ (آخر): هم‌تیمی کاربر با آس خشت می‌بره - تیم کاربر به ۷ دست می‌رسه و دور تموم می‌شه
    leader: 2,
    plays: [
      { seat: 2, cardId: 'A_DIAMONDS' },
      { seat: 3, cardId: '9_CLUBS' },
      { seat: 0, cardId: '5_DIAMONDS' },
      { seat: 1, cardId: '4_CLUBS' },
    ],
    teachKey: 'ROUND_OVER',
    expectedWinnerSeat: 2,
  },
];

/**
 * پیام‌های آموزشی فارسی هر مرحله. این‌ها به شکل «چرا این اکشن انجام می‌شه»
 * هستن - کوتاه و مستقیم، دقیقاً کنار همون اکشنی که قراره کاربر انجام بده.
 */
const STEP_MESSAGES = {
  INTRO: 'به آموزش حکم ۴ نفره خوش اومدی! این یک دست واقعی‌ه که از قبل چیده شده تا قدم‌به‌قدم یاد بگیری. حریف‌های تو فعلاً فقط برای نمایش، کارت‌های از پیش تعیین‌شده بازی می‌کنن.',
  HAKEM_INTRO: 'اولین کارتی که پخش شد آس بود و به تو رسید - پس تو «حاکم» این دور شدی. حاکم کسیه که خال حکم (خال برتر) رو انتخاب می‌کنه.',
  CHOOSE_HOKM: 'حالا باید خال حکم رو انتخاب کنی. خال پیک رو انتخاب کن - کارت‌های این خال از هر خال دیگه‌ای قوی‌ترن.',
  LEAD_AND_WIN: 'تو اولین بازیکنی هستی که کارت می‌زنه (شروع‌کننده‌ی این دست). چون هیچ‌کس حکم نمی‌زنه، بالاترین کارت همون خال، این دست رو می‌بره. آس دل رو بزن.',
  LOSE_TRICK: 'این‌بار یک کارت پایین می‌زنیم تا ببینی چه اتفاقی می‌افته وقتی حریف کارت قوی‌تری از همون خال داره. کارتی که خواستیم رو بزن.',
  VOID_AND_TRUMP: 'حریف گشنیز زد ولی تو گشنیز نداری (به این می‌گن «کور» بودن تو یک خال). وقتی خالی نداشته باشی، می‌تونی به‌جاش حکم بزنی و دست رو ببری. حکم (پیک) رو بزن.',
  LEAD_TRUMP: 'این‌بار خودت حکم می‌زنی. چون حکم از همه‌چیز قوی‌تره، این دست رو می‌بری مگر کسی حکم بالاتر بزنه.',
  TEAMMATE_WINS: 'این‌بار هم‌تیمی‌ت (روبه‌روت نشسته) این دست رو برد. یادت باشه: کافیه یکی از اعضای تیمت دست رو ببره - تو مجبور نیستی هر دست رو خودت ببری.',
  ROUND_OVER: 'همین الان تیم تو به ۷ دست رسید و این دور تموم شد! تو حکم استاندارد، اولین تیمی که به ۷ دست برسه، برنده‌ی دوره.',
  FINISHED: 'آموزش تموم شد. حالا آماده‌ای که یک بازی واقعی رو با حریف‌های واقعی یا ربات‌های هوشمند شروع کنی.',
};

/**
 * فهرست id همه‌ی ۵۲ کارت به ترتیب طبیعی (برای اعتبارسنجی/تست).
 */
function allCardIds() {
  const ids = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      ids.push(`${rank}_${suit}`);
    }
  }
  return ids;
}

module.exports = {
  TUTORIAL_HOKM_SUIT,
  USER_SEAT,
  SCRIPTED_HANDS,
  TRICK_PLAN,
  STEP_MESSAGES,
  allCardIds,
};
