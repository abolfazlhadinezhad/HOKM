// از روی SCRIPTED_HANDS (در script.js)، دو ترتیب دقیق دسته‌ی کارت لازم برای
// دو مرحله‌ی پخش موتور واقعی بازی رو می‌سازه:
//   ۱) dealForHakem: پخش تکی از seat شروع (۰) تا وقتی یکی آس بیاره
//   ۲) dealFullHands (داخل chooseHokm): پخش کامل ۱۳ کارتی از nextSeat(hakemSeat)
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
 * ترتیب دسته برای مرحله‌ی «پخش کامل ۱۳ کارتی». پخش این مرحله از
 * nextSeat(hakemSeat) شروع می‌شه و به‌صورت چرخشی (seat به seat) یک کارت در
 * میان به هر seat می‌ده - دقیقاً مثل حلقه‌ی dealFullHands در dealer.js.
 * برای این‌که هر seat دقیقاً همون ۱۳ کارتِ SCRIPTED_HANDS[seat] رو بگیره،
 * باید دسته رو با همون ترتیب دور-به-دور «باز» بچینیم.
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
 *   - dealForHakem() → seat 0 (USER_SEAT) حاکم بشه
 *   - chooseHokm(0, 'SPADES') → دقیقاً SCRIPTED_HANDS به هر seat برسه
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
