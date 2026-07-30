// ابزار کمکی برای «چیدن» یک دیل کاملاً ثابت (غیررندوم) برای موتور واقعی بازی.
//
// dealer.js (dealToFindHakem / dealFullHands) همیشه از createShuffledDeck(rng)
// استفاده می‌کنه که خودش یک shuffle نوع Fisher-Yates با تابع rng قابل‌تزریقه.
// به‌جای این‌که منطق dealer.js/deck.js رو برای آموزش دوباره‌نویسی کنیم (و خطر
// ناهم‌خوانی با موتور واقعی بازی رو به جون بخریم)، همون shuffle واقعی رو نگه
// می‌داریم و فقط یک تابع rng می‌سازیم که خروجی shuffle رو دقیقاً برابر با
// ترتیب دلخواه ما می‌کنه.
//
// تکنیک: Fisher-Yates از i=n-1 تا i=1 میره و هر بار result[i] رو با
// result[j] (j = یک اندیس تصادفی بین ۰ و i) عوض می‌کنه. اگه بخوایم در پایان
// یک ترتیب دقیق و از پیش مشخص داشته باشیم، کافیه در هر قدم i، ببینیم کارتِ
// «هدف» برای موقعیت i الان کجای آرایه‌ی در حال کار نشسته (که همون j هست) و
// swap رو واقعاً انجام بدیم - دقیقاً همون کاری که Fisher-Yates با یک rng()
// مناسب انجام می‌داد. این یعنی هیچ فرضی درباره‌ی پیاده‌سازی shuffle نمی‌کنیم؛
// فقط rng ای می‌سازیم که با پیاده‌سازی *واقعی* شبیه‌سازی می‌شه.

const { createOrderedDeck } = require('../deck');

/**
 * با توجه به ترتیب نهایی دلخواه (آرایه‌ای از id کارت‌ها، طول ۵۲)، دنباله‌ای
 * از مقادیر rng() می‌سازه که وقتی به shuffle() داده بشه (که createShuffledDeck
 * درونش صدا می‌زنه)، دقیقاً همون ترتیب رو تولید کنه.
 *
 * @param {string[]} desiredFinalOrderIds - دقیقاً ۵۲ id یکتا (مثل 'A_SPADES')
 * @returns {number[]} دنباله‌ی مقادیر rng() (هرکدوم بین ۰ و ۱)
 */
function solveRngSequenceForOrder(desiredFinalOrderIds) {
  const orderedDeck = createOrderedDeck();
  const working = orderedDeck.map((c) => c.id);
  const n = working.length;

  if (desiredFinalOrderIds.length !== n) {
    throw new Error(`ترتیب هدف باید دقیقاً ${n} کارت داشته باشه، نه ${desiredFinalOrderIds.length}`);
  }

  const jSequence = [];
  for (let i = n - 1; i > 0; i -= 1) {
    const desiredCard = desiredFinalOrderIds[i];
    const j = working.indexOf(desiredCard);
    if (j === -1) {
      throw new Error(`کارت «${desiredCard}» تو دسته‌ی در حال کار پیدا نشد`);
    }
    if (j > i) {
      // این یعنی ترتیب هدف قابل‌دستیابی با Fisher-Yates استاندارد نیست (نباید پیش بیاد اگه desiredFinalOrderIds یک permutation معتبر از ۵۲ کارت باشه)
      throw new Error(`ناسازگاری داخلی: j(${j}) > i(${i}) برای کارت ${desiredCard}`);
    }
    jSequence.push(j);
    const tmp = working[i];
    working[i] = working[j];
    working[j] = tmp;
  }

  // تبدیل هر j به یک مقدار rng() که Math.floor(rng() * (i+1)) === j بشه.
  // وسط بازه رو انتخاب می‌کنیم تا از خطای floating-point در مرز بازه در امان باشیم.
  const rngValues = [];
  let idx = 0;
  for (let i = n - 1; i > 0; i -= 1) {
    const j = jSequence[idx];
    idx += 1;
    rngValues.push((j + 0.5) / (i + 1));
  }
  return rngValues;
}

/**
 * یک تابع rng می‌سازه که مقادیر داده‌شده رو به‌ترتیب برمی‌گردونه. اگه بیشتر
 * از طول آرایه صداش بزنیم، خطا می‌ده (تا هر ناهم‌خوانی احتمالی بین طرح
 * آموزش و منطق واقعی dealer.js فوراً معلوم بشه، نه این‌که بی‌صدا Math.random
 * واقعی صدا بخوره و دیل رندوم/غیرقابل‌پیش‌بینی بشه).
 *
 * @param {number[]} values
 * @returns {Function}
 */
function makeSequenceRng(values) {
  let i = 0;
  return () => {
    if (i >= values.length) {
      throw new Error('دنباله‌ی rng آموزش تموم شد - این یعنی طرح آموزش با منطق دیل ناهم‌خوانی داره');
    }
    const v = values[i];
    i += 1;
    return v;
  };
}

/**
 * یک rng ترکیبی می‌سازه که ابتدا دنباله‌ی مربوط به «پخش برای پیدا کردن حاکم»
 * رو برمی‌گردونه و بعدش دنباله‌ی مربوط به «پخش ۵+۸ کارتی» رو - همون دو
 * فراخوانی rng ای که HokmRoundEngine.dealForHakem() به ترتیب انجام می‌ده
 * (یک بار برای dealToFindHakem، یک بار برای dealInitialFive). chooseHokm()
 * دیگه خودش هیچ rng ای مصرف نمی‌کنه.
 *
 * @param {number[]} findHakemSequence
 * @param {number[]} fullHandsSequence
 */
function makeTutorialRng(findHakemSequence, fullHandsSequence) {
  const combined = [...findHakemSequence, ...fullHandsSequence];
  return makeSequenceRng(combined);
}

module.exports = {
  solveRngSequenceForOrder,
  makeSequenceRng,
  makeTutorialRng,
};
