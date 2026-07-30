// از روی SCRIPTED_HANDS (در script.js)، دو ترتیب دقیق دسته‌ی کارت لازم برای
// دو فراخوانی rng ای که HokmRoundEngine.dealForHakem() امروز انجام می‌ده رو
// می‌سازه:
//   ۱) dealToFindHakem: پخش تکی از seat شروع (۰) تا وقتی یکی آس بیاره
//   ۲) dealInitialFive: یک دک ۵۲تایی که ۲۰ کارت اولش (۵ تا هر seat) دست
//      اولیه‌ی هر seat رو می‌سازه و ۳۲ کارت باقیمونده‌ش (که در chooseHokm
//      توسط dealRemaining، بدون فراخوانی rng جدید، مصرف می‌شه) ۸ کارت بعدی
//      هر seat رو تشکیل می‌ده - در مجموع دقیقاً SCRIPTED_HANDS.
//
// نکته‌ی مهم: chooseHokm() دیگه هیچ rng ای صدا نمی‌زنه (بر خلاف قبل که
// dealFullHands یک شافل کاملاً جدید بود) - چون dealRemaining فقط از ادامه‌ی
// همون دکی که dealInitialFive برگردونده استفاده می‌کنه. پس کل دنباله‌ی rng ی
// که یک دور تولید می‌کنه، منحصراً توسط dealForHakem مصرف می‌شه.
//
// این فایل خودش هیچ فرض جدیدی درباره‌ی قوانین بازی نمی‌کنه - فقط دو حالت
// پخش رو با توجه به کد واقعی dealer.js (که هر دو از این‌جا: /game/hokm/dealer.js
// می‌فرستن) بازتولید می‌کنه تا خروجیشون دقیقاً منطبق با SCRIPTED_HANDS بشه.

const { PLAYERS_COUNT, CARDS_PER_PLAYER } = require('../constants');
const { nextSeat } = require('../turnOrder');
const { solveRngSequenceForOrder, makeTutorialRng } = require('./dealRigger');
const { SCRIPTED_HANDS, USER_SEAT, allCardIds } = require('./script');

const FIND_HAKEM_START_SEAT = 0; // مطابق پارامتر startSeat که در تمام room های عادی هم استفاده می‌شه

/**
 * ترتیب دسته برای مرحله‌ی «پخش برای پیدا کردن حاکم» - چون فقط لازمه seat 0
 * اولین آس رو بگیره، ساده‌ترین حالت اینه که همون اولین کارتِ پخش‌شده (که به
 * seat 0 می‌رسه) آس باشه؛ باقی ترتیب دسته اهمیتی نداره چون پخش با همون اولین
 * آس متوقف می‌شه.
 */
function buildFindHakemDeckOrder() {
  const rest = allCardIds().filter((id) => id !== 'A_SPADES');
  return ['A_SPADES', ...rest];
}

/**
 * ترتیب دسته‌ی ۵۲تایی برای مرحله‌ی دومِ dealForHakem: dealInitialFive
 * (که بعداً با dealRemaining در chooseHokm تکمیل می‌شه). این دو تابع با هم
 * دقیقاً معادل یک پخش دور-به-دورِ کامل از nextSeat(hakemSeat) هستن - همون
 * چیزی که قبلاً dealFullHands به‌تنهایی انجام می‌داد - پس ساختن این ترتیب
 * دقیقاً همون الگوریتم قبلیه، با این تفاوت که حالا در یک فراخوانی rng واحد
 * (داخل dealForHakem) مصرف می‌شه، نه در یک فراخوانی جدا داخل chooseHokm.
 */
function buildFullHandsDeckOrder(hakemSeat) {
  const startSeat = nextSeat(hakemSeat);
  const seatPointer = { 0: 0, 1: 0, 2: 0, 3: 0 };
  const deckOrder = [];

  for (let round = 0; round < CARDS_PER_PLAYER; round += 1) {
    for (let offset = 0; offset < PLAYERS_COUNT; offset += 1) {
      const seat = (startSeat + offset) % PLAYERS_COUNT;
      const cardId = SCRIPTED_HANDS[seat][seatPointer[seat]];
      seatPointer[seat] += 1;
      deckOrder.push(cardId);
    }
  }

  return deckOrder;
}

/**
 * تابع rng ی که، وقتی به یک HokmRoundEngine جدید داده بشه، تضمین می‌کنه:
 *   - dealForHakem() → seat 0 (USER_SEAT) حاکم بشه، و همون‌جا دقیقاً
 *     SCRIPTED_HANDS به هر seat برسه (۵ کارت اول فوری، ۸ تای بعد پس از
 *     chooseHokm - بدون نیاز به rng بیشتر)
 *   - chooseHokm(0, 'SPADES') → دیگه هیچ rng ای مصرف نمی‌کنه
 *
 * @returns {Function} rng قابل‌تزریق به new HokmRoundEngine({ rng })
 */
function buildTutorialRng() {
  const findHakemOrder = buildFindHakemDeckOrder();
  const findHakemSequence = solveRngSequenceForOrder(findHakemOrder);

  // hakemSeat همیشه USER_SEAT (۰) خواهد بود چون اولین کارت پخش‌شده آسه و
  // پخش از seat 0 شروع می‌شه.
  const fullHandsOrder = buildFullHandsDeckOrder(USER_SEAT);
  const fullHandsSequence = solveRngSequenceForOrder(fullHandsOrder);

  return makeTutorialRng(findHakemSequence, fullHandsSequence);
}

module.exports = {
  FIND_HAKEM_START_SEAT,
  buildFindHakemDeckOrder,
  buildFullHandsDeckOrder,
  buildTutorialRng,
};
