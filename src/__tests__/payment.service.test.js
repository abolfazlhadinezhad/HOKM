// تست‌های unit برای payment.service.js (فاز ۱۰ - درگاه پرداخت زرین‌پال)
// global.fetch mock می‌شه (به‌جای فراخوانی واقعی زرین‌پال).

jest.mock('../config/prisma', () => ({
  gemPackage: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
  },
  paymentOrder: {
    create: jest.fn(),
    update: jest.fn(),
    findUnique: jest.fn(),
  },
  $transaction: jest.fn(),
}));

jest.mock('../services/wallet.service', () => ({
  credit: jest.fn(),
}));

const prisma = require('../config/prisma');
const walletService = require('../services/wallet.service');
const paymentService = require('../services/payment.service');

const ORIGINAL_ENV = process.env;

beforeEach(() => {
  jest.clearAllMocks();
  process.env = {
    ...ORIGINAL_ENV,
    ZARINPAL_MERCHANT_ID: 'test-merchant-id',
    ZARINPAL_SANDBOX: 'true',
    ZARINPAL_CALLBACK_URL: 'http://localhost:3000/api/payment/callback',
  };
  global.fetch = jest.fn();
});

afterEach(() => {
  process.env = ORIGINAL_ENV;
});

describe('payment.service — createPaymentRequest', () => {
  test('درخواست موفق: PaymentOrder ساخته می‌شه و authority/paymentUrl برمی‌گرده', async () => {

    prisma.gemPackage.findUnique.mockResolvedValue({
      id: 'pkg1', isActive: true, priceToman: 25000, gemAmount: 50, name: 'بسته‌ی کوچک',
    });
    prisma.paymentOrder.create.mockResolvedValue({ id: 'order1' });
    prisma.paymentOrder.update.mockResolvedValue({ id: 'order1', authority: 'S0000AUTHORITY' });

    global.fetch.mockResolvedValue({
      json: async () => ({ data: { code: 100, authority: 'S0000AUTHORITY' } }),
    });

    const result = await paymentService.createPaymentRequest({ userId: 'u1', gemPackageId: 'pkg1' });

    expect(global.fetch).toHaveBeenCalledWith(
      'https://sandbox.zarinpal.com/pg/v4/payment/request.json',
      expect.objectContaining({ method: 'POST' }),
    );
    const sentBody = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(sentBody.amount).toBe(250000); // تومان * ۱۰ = ریال
    expect(sentBody.merchant_id).toBe('test-merchant-id');

    expect(result.authority).toBe('S0000AUTHORITY');
    expect(result.paymentUrl).toBe('https://sandbox.zarinpal.com/pg/StartPay/S0000AUTHORITY');
  });

  test('بسته‌ی الماس پیدا نشد: خطای 404', async () => {
    prisma.gemPackage.findUnique.mockResolvedValue(null);

    await expect(
      paymentService.createPaymentRequest({ userId: 'u1', gemPackageId: 'not-exist' }),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('زرین‌پال کد خطا برمی‌گردونه: سفارش FAILED می‌شه و خطا پرتاب می‌شه', async () => {
    prisma.gemPackage.findUnique.mockResolvedValue({
      id: 'pkg1', isActive: true, priceToman: 25000, gemAmount: 50, name: 'بسته‌ی کوچک',
    });
    prisma.paymentOrder.create.mockResolvedValue({ id: 'order1' });

    global.fetch.mockResolvedValue({
      json: async () => ({ data: { code: -9 }, errors: { message: 'اعتبارسنجی ورودی‌ها ناموفق بود' } }),
    });

    await expect(
      paymentService.createPaymentRequest({ userId: 'u1', gemPackageId: 'pkg1' }),
    ).rejects.toMatchObject({ statusCode: 502 });

    expect(prisma.paymentOrder.update).toHaveBeenCalledWith({
      where: { id: 'order1' },
      data: { status: 'FAILED' },
    });
  });

  test('ZARINPAL_MERCHANT_ID تنظیم نشده: خطای 503 قبل از هر فراخوانی fetch', async () => {
    process.env.ZARINPAL_MERCHANT_ID = '';
    prisma.gemPackage.findUnique.mockResolvedValue({
      id: 'pkg1', isActive: true, priceToman: 25000, gemAmount: 50,
    });

    await expect(
      paymentService.createPaymentRequest({ userId: 'u1', gemPackageId: 'pkg1' }),
    ).rejects.toMatchObject({ statusCode: 503 });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe('payment.service — verifyPayment', () => {
  test('verify موفق: الماس واریز می‌شه و سفارش VERIFIED می‌شه', async () => {

    prisma.paymentOrder.findUnique.mockResolvedValue({
      id: 'order1', userId: 'u1', authority: 'S0000AUTHORITY', amountToman: 25000, gemAmount: 50, status: 'PENDING',
    });

    global.fetch.mockResolvedValue({
      json: async () => ({ data: { code: 100, ref_id: 123456789 } }),
    });

    prisma.$transaction.mockImplementation(async (fn) => {
      const tx = {
        paymentOrder: { update: jest.fn().mockResolvedValue({ id: 'order1', status: 'VERIFIED' }) },
      };
      walletService.credit.mockResolvedValue({ wallet: { gemBalance: 50 } });
      return fn(tx);
    });

    const result = await paymentService.verifyPayment({
      orderId: 'order1', authority: 'S0000AUTHORITY', status: 'OK',
    });

    expect(result.alreadyVerified).toBe(false);
    expect(result.gemAmount).toBe(50);
    expect(result.gemBalance).toBe(50);
    expect(walletService.credit).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1', currencyType: 'GEM', amount: 50, type: 'PURCHASE_IAP' }),
      expect.anything(),
    );

    // مبلغ verify باید از رکورد خودمون خونده بشه، نه از ورودی
    const verifyBody = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(verifyBody.amount).toBe(250000);
  });

  test('سفارش از قبل VERIFIED: بدون فراخوانی مجدد زرین‌پال یا واریز دوباره، همون نتیجه رو برمی‌گردونه', async () => {
    prisma.paymentOrder.findUnique.mockResolvedValue({
      id: 'order1', userId: 'u1', status: 'VERIFIED', gemAmount: 50, refId: '123456789',
    });

    const result = await paymentService.verifyPayment({ orderId: 'order1', authority: 'X', status: 'OK' });

    expect(result.alreadyVerified).toBe(true);
    expect(global.fetch).not.toHaveBeenCalled();
    expect(walletService.credit).not.toHaveBeenCalled();
  });

  test('status=NOK (کاربر لغو کرده): سفارش FAILED می‌شه، fetch به زرین‌پال زده نمی‌شه', async () => {
    prisma.paymentOrder.findUnique.mockResolvedValue({
      id: 'order1', userId: 'u1', authority: 'S0000AUTHORITY', amountToman: 25000, gemAmount: 50, status: 'PENDING',
    });

    await expect(
      paymentService.verifyPayment({ orderId: 'order1', authority: 'S0000AUTHORITY', status: 'NOK' }),
    ).rejects.toMatchObject({ statusCode: 400 });

    expect(global.fetch).not.toHaveBeenCalled();
    expect(prisma.paymentOrder.update).toHaveBeenCalledWith({
      where: { id: 'order1' },
      data: { status: 'FAILED' },
    });
  });

  test('authority ورودی با authority ثبت‌شده مطابقت نداره: رد می‌شه', async () => {
    prisma.paymentOrder.findUnique.mockResolvedValue({
      id: 'order1', userId: 'u1', authority: 'REAL_AUTHORITY', amountToman: 25000, gemAmount: 50, status: 'PENDING',
    });

    await expect(
      paymentService.verifyPayment({ orderId: 'order1', authority: 'FAKE_AUTHORITY', status: 'OK' }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('زرین‌پال verify رو رد می‌کنه: سفارش FAILED و خطای 402', async () => {
    prisma.paymentOrder.findUnique.mockResolvedValue({
      id: 'order1', userId: 'u1', authority: 'S0000AUTHORITY', amountToman: 25000, gemAmount: 50, status: 'PENDING',
    });
    global.fetch.mockResolvedValue({ json: async () => ({ data: { code: -50 }, errors: { message: 'ناموفق' } }) });

    await expect(
      paymentService.verifyPayment({ orderId: 'order1', authority: 'S0000AUTHORITY', status: 'OK' }),
    ).rejects.toMatchObject({ statusCode: 402 });

    expect(prisma.paymentOrder.update).toHaveBeenCalledWith({
      where: { id: 'order1' },
      data: { status: 'FAILED' },
    });
    expect(walletService.credit).not.toHaveBeenCalled();
  });

  test('سفارش پیدا نشد: خطای 404', async () => {
    prisma.paymentOrder.findUnique.mockResolvedValue(null);

    await expect(
      paymentService.verifyPayment({ orderId: 'not-exist', authority: 'X', status: 'OK' }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
