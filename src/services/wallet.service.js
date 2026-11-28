// سرویس کیف‌پول - فاز ۱۰ (اقتصاد و شاپ)
// مسئولیت: مدیریت موجودی سکه (Soft Currency) و الماس (Hard Currency) هر کاربر،
// و ثبت هر تغییر موجودی به‌عنوان یک CurrencyTransaction (برای audit/تاریخچه).
//
// اصل طراحی مهم: هیچ‌جای دیگه‌ی کد نباید مستقیم CurrencyWallet رو update کنه.
// همه‌ی سرویس‌های دیگه (dailyReward، shop، payment، پاداش پایان بازی در
// socketHandler) باید فقط از credit()/debit() اینجا استفاده کنن، چون این دو
// تابع تضمین می‌کنن که تغییر موجودی و ثبت تراکنش همیشه با هم و اتمی (در یک
// prisma.$transaction) انجام بشه - در غیر این صورت امکان داره موجودی و
// تاریخچه‌ی تراکنش‌ها از هم جدا بیفتن (مثلاً به‌خاطر کرش سرور وسط کار).

const prisma = require('../config/prisma');

class WalletError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'WalletError';
    this.statusCode = statusCode;
  }
}

const CURRENCY_FIELD = {
  COIN: 'coinBalance',
  GEM: 'gemBalance',
};

function assertValidCurrency(currencyType) {
  if (!CURRENCY_FIELD[currencyType]) {
    throw new WalletError(`نوع ارز نامعتبره: ${currencyType}`);
  }
}

/**
 * کیف‌پول کاربر رو برمی‌گردونه؛ اگه وجود نداشته باشه با موجودی صفر می‌سازه.
 */
async function getOrCreateWallet(userId, client = prisma) {
  return client.currencyWallet.upsert({
    where: { userId },
    update: {},
    create: { userId, coinBalance: 0, gemBalance: 0 },
  });
}

/**
 * موجودی کاربر رو برای نمایش در UI برمی‌گردونه (شکل ساده‌شده).
 */
async function getWalletSummary(userId) {
  const wallet = await getOrCreateWallet(userId);
  return {
    coinBalance: wallet.coinBalance,
    gemBalance: wallet.gemBalance,
    updatedAt: wallet.updatedAt,
  };
}

/**
 * مقدار مشخصی از یک ارز رو به کیف‌پول کاربر اضافه می‌کنه و یک CurrencyTransaction
 * ثبت می‌کنه. amount باید مثبت باشه (برای کسر از debit استفاده کن).
 *
 * @param {object} params
 * @param {string} params.userId
 * @param {'COIN'|'GEM'} params.currencyType
 * @param {number} params.amount - باید > 0 باشه
 * @param {string} params.type - یکی از مقادیر enum TransactionType (مثلاً 'EARN_DAILY_LOGIN')
 * @param {object} [params.metadata] - جزئیات اضافه برای ثبت در metadataJson
 * @param {import('@prisma/client').Prisma.TransactionClient} [params.tx] - اگه از قبل داخل یک transaction دیگه‌ای هستیم
 */
async function credit({ userId, currencyType, amount, type, metadata }, tx) {
  assertValidCurrency(currencyType);
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new WalletError('مقدار credit باید یک عدد صحیح مثبت باشه');
  }

  // Keep the balance change and its audit row in the same database transaction.
  if (!tx) {
    return prisma.$transaction((transactionClient) =>
      credit({ userId, currencyType, amount, type, metadata }, transactionClient),
    );
  }

  const client = tx;
  const field = CURRENCY_FIELD[currencyType];

  const wallet = await client.currencyWallet.upsert({
    where: { userId },
    update: { [field]: { increment: amount } },
    create: { userId, coinBalance: 0, gemBalance: 0, [field]: amount },
  });

  const transaction = await client.currencyTransaction.create({
    data: {
      userId,
      currencyType,
      amount,
      type,
      balanceAfter: wallet[field],
      metadataJson: metadata || undefined,
    },
  });

  return { wallet, transaction };
}

/**
 * مقدار مشخصی از یک ارز رو از کیف‌پول کاربر کسر می‌کنه. اگه موجودی کافی نباشه
 * WalletError (402 - Payment Required) پرتاب می‌کنه و هیچ تغییری اعمال نمی‌شه.
 *
 * @param {object} params - همون پارامترهای credit (amount همچنان باید > 0 باشه؛
 *   خودِ این تابع علامت منفی رو داخلی مدیریت می‌کنه)
 */
async function debit({ userId, currencyType, amount, type, metadata }, tx) {
  assertValidCurrency(currencyType);
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new WalletError('مقدار debit باید یک عدد صحیح مثبت باشه');
  }

  // Keep the balance change and its audit row in the same database transaction.
  if (!tx) {
    return prisma.$transaction((transactionClient) =>
      debit({ userId, currencyType, amount, type, metadata }, transactionClient),
    );
  }

  const client = tx;
  const field = CURRENCY_FIELD[currencyType];

  // موجودی رو با یک read اولیه چک می‌کنیم تا خطای واضح بدیم؛ ولی کسر واقعی
  // رو با یک شرط اتمی (updateMany با where روی موجودی کافی) انجام می‌دیم تا
  // در برابر race condition (دو درخواست هم‌زمان) هم درست کار کنه - اگه بین
  // چک اولیه و update موجودی توسط یک درخواست دیگه کم شده باشه، updateMany
  // چیزی رو تغییر نمی‌ده (count=0) و ما خطای موجودی ناکافی می‌دیم.
  const wallet = await getOrCreateWallet(userId, client);
  if (wallet[field] < amount) {
    throw new WalletError('موجودی کافی نیست', 402);
  }

  const updateResult = await client.currencyWallet.updateMany({
    where: { userId, [field]: { gte: amount } },
    data: { [field]: { decrement: amount } },
  });

  if (updateResult.count === 0) {
    throw new WalletError('موجودی کافی نیست', 402);
  }

  const updatedWallet = await client.currencyWallet.findUnique({ where: { userId } });

  const transaction = await client.currencyTransaction.create({
    data: {
      userId,
      currencyType,
      amount: -amount, // در تاریخچه با علامت منفی ثبت می‌شه (برداشت)
      type,
      balanceAfter: updatedWallet[field],
      metadataJson: metadata || undefined,
    },
  });

  return { wallet: updatedWallet, transaction };
}

/**
 * تاریخچه‌ی تراکنش‌های کاربر (صفحه‌بندی‌شده، جدیدترین اول).
 */
async function getTransactionHistory({ userId, limit = 50, offset = 0 }) {
  const [transactions, total] = await Promise.all([
    prisma.currencyTransaction.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      skip: offset,
      take: limit,
    }),
    prisma.currencyTransaction.count({ where: { userId } }),
  ]);

  return { transactions, total, limit, offset };
}

module.exports = {
  WalletError,
  getOrCreateWallet,
  getWalletSummary,
  credit,
  debit,
  getTransactionHistory,
};
