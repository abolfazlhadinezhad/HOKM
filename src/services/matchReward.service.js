// سرویس پاداش سکه‌ی پایان بازی - فاز ۱۰
// مسئولیت: بعد از تمام‌شدن هر بازی (match_over)، به بازیکنان انسانی سکه
// بده. ربات‌ها (seat.isBot) و بازیکنی که خودش باعث رها‌شدن بازی شده هرگز
// پاداش نمی‌گیرن.
//
// مقادیر پاداش عمداً کوچیکن و بر اساس mode فرق دارن:
//  - RANKED/CASUAL: بازی واقعی در برابر بازیکنان دیگه - پاداش کامل.
//  - AI: چون حریف واقعی نیست و بازیکن می‌تونه به دلخواه سطح راحت رو انتخاب
//    کنه، پاداش کمتره تا از farm کردن سکه با بازی مکرر در برابر ربات
//    آسون جلوگیری بشه.
// بازنده هم مقدار کمی سکه می‌گیره (تشویق به تمام‌کردن بازی به‌جای رها کردن)،
// ولی همیشه کمتر از برنده.

const walletService = require('./wallet.service');

const REWARD_TABLE = {
  RANKED: { win: 40, loss: 15 },
  CASUAL: { win: 25, loss: 10 },
  PRIVATE: { win: 25, loss: 10 },
  AI: { win: 10, loss: 3 },
};

function rewardAmountFor(mode, didWin) {
  const table = REWARD_TABLE[mode] || REWARD_TABLE.CASUAL;
  return didWin ? table.win : table.loss;
}

/**
 * به همه‌ی بازیکنان انسانیِ یک بازی تمام‌شده سکه‌ی پاداش می‌ده.
 *
 * @param {object} params
 * @param {string} params.roomId
 * @param {'CASUAL'|'RANKED'|'PRIVATE'|'AI'} params.mode
 * @param {Array<{seat:number, userId:string|null, isBot?:boolean}>} params.seats
 * @param {number} params.winningTeam - ۰ یا ۱
 * @param {number} [params.abandonedSeat] - اگه بازی به‌خاطر قطع اتصال یک نفر
 *   تموم شده، seat اون بازیکن رو بده تا از پاداش (حتی اگه به‌طور فنی برنده
 *   حساب نشه) مستثنا بشه.
 * @returns {Promise<Array<{userId:string, seat:number, coinAwarded:number}>>}
 */
async function awardMatchRewards({ roomId, mode, seats, winningTeam, abandonedSeat }) {
  const humanSeats = seats.filter((s) => s.userId && !s.isBot && s.seat !== abandonedSeat);

  // نکته‌ی کارایی (باگ قبلی): این پاداش‌ها قبلاً یکی‌یکی (پشت‌سرهم) واریز
  // می‌شدن - هر بازیکن باید منتظر می‌موند تا نفر قبلیش کامل واریز بشه، درحالی
  // که هرکدوم روی کیف‌پول یک کاربر متفاوت کار می‌کنه (walletService.credit
  // خودش per-user اتمیکه، بدون تداخل بین ردیف‌های مختلف). موازی‌سازی این رو
  // برای یک بازی ۴نفره از ۴ round-trip پشت‌سرهم به ۱ batch هم‌زمان می‌رسونه.
  const settled = await Promise.allSettled(
    humanSeats.map(async (seat) => {
      const team = seat.seat % 2;
      const didWin = team === winningTeam;
      const coinAmount = rewardAmountFor(mode, didWin);

      const { wallet } = await walletService.credit({
        userId: seat.userId,
        currencyType: 'COIN',
        amount: coinAmount,
        type: 'EARN_MATCH_REWARD',
        metadata: { roomId, mode, didWin },
      });

      return { userId: seat.userId, seat: seat.seat, coinAwarded: coinAmount, coinBalance: wallet.coinBalance };
    }),
  );

  const results = [];
  settled.forEach((outcome, index) => {
    if (outcome.status === 'fulfilled') {
      results.push(outcome.value);
    } else {
      // خطای واریز پاداش نباید مانع اطلاع‌رسانی پایان بازی به بقیه بشه -
      // فقط لاگ می‌کنیم و برای این بازیکن نتیجه‌ای ثبت نمی‌کنیم (همون رفتار قبلی).
      const seat = humanSeats[index];
      console.error(`[MatchReward] خطا در واریز پاداش به کاربر ${seat.userId} (room ${roomId}):`, outcome.reason);
    }
  });

  return results;
}

module.exports = {
  REWARD_TABLE,
  rewardAmountFor,
  awardMatchRewards,
};
