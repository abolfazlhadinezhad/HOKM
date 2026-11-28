// تست‌های unit برای wallet.service.js (فاز ۱۰ - اقتصاد و شاپ)
// prisma به‌طور کامل mock می‌شه.

jest.mock('../config/prisma', () => ({
  $transaction: jest.fn(),
  currencyWallet: {
    upsert: jest.fn(),
    updateMany: jest.fn(),
    findUnique: jest.fn(),
  },
  currencyTransaction: {
    create: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
  },
}));

const prisma = require('../config/prisma');
const walletService = require('../services/wallet.service');

beforeEach(() => {
  jest.clearAllMocks();
  prisma.$transaction.mockImplementation((callback) => callback(prisma));
});

describe('wallet.service — getOrCreateWallet / getWalletSummary', () => {
  test('getWalletSummary فقط فیلدهای لازم رو برمی‌گردونه', async () => {
    prisma.currencyWallet.upsert.mockResolvedValue({
      id: 'w1', userId: 'u1', coinBalance: 100, gemBalance: 5, updatedAt: new Date('2026-01-01'),
    });

    const summary = await walletService.getWalletSummary('u1');
    expect(summary).toEqual({ coinBalance: 100, gemBalance: 5, updatedAt: new Date('2026-01-01') });
  });
});

describe('wallet.service — credit', () => {
  test('موجودی رو افزایش می‌ده و یک CurrencyTransaction مثبت ثبت می‌کنه', async () => {
    prisma.currencyWallet.upsert.mockResolvedValue({ userId: 'u1', coinBalance: 150, gemBalance: 0 });
    prisma.currencyTransaction.create.mockResolvedValue({ id: 'tx1', amount: 50 });

    const result = await walletService.credit({
      userId: 'u1', currencyType: 'COIN', amount: 50, type: 'EARN_DAILY_LOGIN',
    });

    expect(prisma.currencyWallet.upsert).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      update: { coinBalance: { increment: 50 } },
      create: { userId: 'u1', coinBalance: 50, gemBalance: 0 },
    });
    expect(prisma.currencyTransaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: 'u1', currencyType: 'COIN', amount: 50, type: 'EARN_DAILY_LOGIN', balanceAfter: 150 }),
    });
    expect(result.wallet.coinBalance).toBe(150);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  test('افزایش موجودی و ثبت تراکنش هر دو داخل همان transaction اجرا می‌شوند', async () => {
    let transactionOpen = false;
    prisma.$transaction.mockImplementation(async (callback) => {
      transactionOpen = true;
      try {
        return await callback(prisma);
      } finally {
        transactionOpen = false;
      }
    });
    prisma.currencyWallet.upsert.mockImplementation(async () => {
      expect(transactionOpen).toBe(true);
      return { userId: 'u1', coinBalance: 150, gemBalance: 0 };
    });
    prisma.currencyTransaction.create.mockImplementation(async () => {
      expect(transactionOpen).toBe(true);
      return { id: 'tx1', amount: 50 };
    });

    await walletService.credit({
      userId: 'u1', currencyType: 'COIN', amount: 50, type: 'EARN_DAILY_LOGIN',
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  test('amount غیرصحیح یا منفی رو رد می‌کنه', async () => {
    await expect(
      walletService.credit({ userId: 'u1', currencyType: 'COIN', amount: -10, type: 'EARN_DAILY_LOGIN' }),
    ).rejects.toThrow(/عدد صحیح مثبت/);
    await expect(
      walletService.credit({ userId: 'u1', currencyType: 'COIN', amount: 0, type: 'EARN_DAILY_LOGIN' }),
    ).rejects.toThrow(/عدد صحیح مثبت/);
  });

  test('نوع ارز نامعتبر رو رد می‌کنه', async () => {
    await expect(
      walletService.credit({ userId: 'u1', currencyType: 'GOLD_BAR', amount: 10, type: 'EARN_DAILY_LOGIN' }),
    ).rejects.toThrow(/نوع ارز نامعتبره/);
  });

  test('وقتی tx پاس داده بشه از client اون tx استفاده می‌کنه نه prisma عمومی', async () => {
    const txWallet = { upsert: jest.fn().mockResolvedValue({ userId: 'u1', coinBalance: 20 }) };
    const txTransaction = { create: jest.fn().mockResolvedValue({ id: 'tx-in-transaction' }) };
    const tx = { currencyWallet: txWallet, currencyTransaction: txTransaction };

    await walletService.credit({ userId: 'u1', currencyType: 'COIN', amount: 20, type: 'EARN_MATCH_REWARD' }, tx);

    expect(txWallet.upsert).toHaveBeenCalled();
    expect(txTransaction.create).toHaveBeenCalled();
    expect(prisma.currencyWallet.upsert).not.toHaveBeenCalled();
  });
});

describe('wallet.service — debit', () => {
  test('موجودی کافی: کسر می‌کنه و تراکنش منفی ثبت می‌کنه', async () => {
    prisma.currencyWallet.upsert.mockResolvedValue({ userId: 'u1', coinBalance: 100, gemBalance: 0 });
    prisma.currencyWallet.updateMany.mockResolvedValue({ count: 1 });
    prisma.currencyWallet.findUnique.mockResolvedValue({ userId: 'u1', coinBalance: 70, gemBalance: 0 });
    prisma.currencyTransaction.create.mockResolvedValue({ id: 'tx2' });

    const result = await walletService.debit({
      userId: 'u1', currencyType: 'COIN', amount: 30, type: 'SPEND_SHOP',
    });

    expect(prisma.currencyWallet.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', coinBalance: { gte: 30 } },
      data: { coinBalance: { decrement: 30 } },
    });
    expect(prisma.currencyTransaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ amount: -30, balanceAfter: 70, type: 'SPEND_SHOP' }),
    });
    expect(result.wallet.coinBalance).toBe(70);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  test('موجودی ناکافی (چک اولیه): WalletError با statusCode 402 پرتاب می‌کنه', async () => {
    prisma.currencyWallet.upsert.mockResolvedValue({ userId: 'u1', coinBalance: 10, gemBalance: 0 });

    await expect(
      walletService.debit({ userId: 'u1', currencyType: 'COIN', amount: 50, type: 'SPEND_SHOP' }),
    ).rejects.toMatchObject({ statusCode: 402 });

    expect(prisma.currencyWallet.updateMany).not.toHaveBeenCalled();
  });

  test('race condition: updateMany صفر رکورد تغییر می‌ده -> خطای موجودی ناکافی', async () => {
    // چک اولیه موجودی کافی نشون می‌ده، ولی یک درخواست هم‌زمان بین این دو مرحله موجودی رو کم کرده
    prisma.currencyWallet.upsert.mockResolvedValue({ userId: 'u1', coinBalance: 100, gemBalance: 0 });
    prisma.currencyWallet.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      walletService.debit({ userId: 'u1', currencyType: 'COIN', amount: 50, type: 'SPEND_SHOP' }),
    ).rejects.toMatchObject({ statusCode: 402 });
  });

  test('ساخت کیف‌پول، کسر موجودی و ثبت audit داخل همان transaction انجام می‌شود', async () => {
    let transactionOpen = false;
    prisma.$transaction.mockImplementation(async (callback) => {
      transactionOpen = true;
      try {
        return await callback(prisma);
      } finally {
        transactionOpen = false;
      }
    });
    prisma.currencyWallet.upsert.mockImplementation(async () => {
      expect(transactionOpen).toBe(true);
      return { userId: 'u1', coinBalance: 100, gemBalance: 0 };
    });
    prisma.currencyWallet.updateMany.mockImplementation(async () => {
      expect(transactionOpen).toBe(true);
      return { count: 1 };
    });
    prisma.currencyWallet.findUnique.mockImplementation(async () => {
      expect(transactionOpen).toBe(true);
      return { userId: 'u1', coinBalance: 70, gemBalance: 0 };
    });
    prisma.currencyTransaction.create.mockImplementation(async () => {
      expect(transactionOpen).toBe(true);
      return { id: 'tx2' };
    });

    await walletService.debit({
      userId: 'u1', currencyType: 'COIN', amount: 30, type: 'SPEND_SHOP',
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  test('amount غیرصحیح رو رد می‌کنه', async () => {
    await expect(
      walletService.debit({ userId: 'u1', currencyType: 'COIN', amount: -5, type: 'SPEND_SHOP' }),
    ).rejects.toThrow(/عدد صحیح مثبت/);
  });
});

describe('wallet.service — getTransactionHistory', () => {
  test('صفحه‌بندی و مرتب‌سازی نزولی بر اساس تاریخ رو اعمال می‌کنه', async () => {
    prisma.currencyTransaction.findMany.mockResolvedValue([{ id: 'tx1' }, { id: 'tx2' }]);
    prisma.currencyTransaction.count.mockResolvedValue(2);

    const result = await walletService.getTransactionHistory({ userId: 'u1', limit: 10, offset: 0 });

    expect(prisma.currencyTransaction.findMany).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      orderBy: { createdAt: 'desc' },
      skip: 0,
      take: 10,
    });
    expect(result.total).toBe(2);
  });
});
