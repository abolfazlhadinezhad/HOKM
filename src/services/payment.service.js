// سرویس درگاه پرداخت زرین‌پال - فاز ۱۰ (خرید الماس با پول واقعی)
//
// جریان کامل (مطابق مستندات رسمی زرین‌پال - https://www.zarinpal.com/docs/paymentGateway/):
//   ۱. کلاینت createPaymentRequest رو صدا می‌زنه (یک بسته‌ی الماس مشخص) ->
//      یک PaymentOrder با status=PENDING ساخته می‌شه و به زرین‌پال درخواست
//      "payment/request" می‌ره -> یک authority برمی‌گرده.
//   ۲. کلاینت کاربر رو به paymentUrl (StartPay/{authority}) ریدایرکت می‌کنه.
//   ۳. کاربر تو درگاه پرداخت می‌کنه و به callback_url ما با Authority و Status برمی‌گرده.
//   ۴. سرور verifyPayment رو صدا می‌زنه: از زرین‌پال "payment/verify" می‌خواد،
//      و در صورت موفقیت (code 100 یا 101) الماس رو به کیف‌پول کاربر واریز
//      می‌کنه و PaymentOrder رو VERIFIED می‌کنه.
//
// نکته‌ی امنیتی مهم: مبلغ نهایی verify هرگز از ورودی کاربر/کلاینت گرفته
// نمی‌شه - همیشه از amountToman ثبت‌شده روی PaymentOrder (که خودش موقع
// createPaymentRequest از GemPackage.priceToman فعلی snapshot شده) خونده
// می‌شه. این جلوی دستکاری مبلغ توسط یک کلاینت مخرب رو می‌گیره.

const prisma = require('../config/prisma');
const walletService = require('./wallet.service');

class PaymentError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'PaymentError';
    this.statusCode = statusCode;
  }
}

function getConfig() {
  const merchantId = process.env.ZARINPAL_MERCHANT_ID;
  const isSandbox = process.env.ZARINPAL_SANDBOX === 'true';
  const callbackUrl = process.env.ZARINPAL_CALLBACK_URL;

  if (!merchantId) {
    throw new PaymentError('ZARINPAL_MERCHANT_ID تنظیم نشده - درگاه پرداخت در دسترس نیست', 503);
  }
  if (!callbackUrl) {
    throw new PaymentError('ZARINPAL_CALLBACK_URL تنظیم نشده - درگاه پرداخت در دسترس نیست', 503);
  }

  const domain = isSandbox ? 'sandbox.zarinpal.com' : 'payment.zarinpal.com';
  return {
    merchantId,
    callbackUrl,
    requestUrl: `https://${domain}/pg/v4/payment/request.json`,
    verifyUrl: `https://${domain}/pg/v4/payment/verify.json`,
    startPayBaseUrl: `https://${domain}/pg/StartPay/`,
  };
}

// کدهای موفقیت زرین‌پال: ۱۰۰ = تراکنش تایید شد، ۱۰۱ = تراکنش قبلاً verify
// شده (idempotent - یعنی موفقیت‌آمیز بوده، دوباره پول کم نمی‌شه چون ما خودمون
// وضعیت PaymentOrder رو چک می‌کنیم، نه صرفاً به این کد تکیه می‌کنیم).
const ZARINPAL_SUCCESS_CODES = [100, 101];

/**
 * یک درخواست پرداخت جدید برای خرید یک GemPackage می‌سازه: یک PaymentOrder
 * (PENDING) ثبت می‌کنه و از زرین‌پال authority می‌گیره.
 *
 * @param {object} params
 * @param {string} params.userId
 * @param {string} params.gemPackageId
 * @returns {Promise<{paymentUrl:string, authority:string, orderId:string}>}
 */
async function createPaymentRequest({ userId, gemPackageId }) {
  const gemPackage = await prisma.gemPackage.findUnique({ where: { id: gemPackageId } });
  if (!gemPackage || !gemPackage.isActive) {
    throw new PaymentError('بسته‌ی الماس پیدا نشد یا دیگه در دسترس نیست', 404);
  }

  const config = getConfig();

  // ابتدا سفارش رو با authority=null می‌سازیم؛ اگه درخواست به زرین‌پال به هر
  // دلیلی (قطعی شبکه و...) شکست بخوره، این رکورد PENDING بدون authority
  // می‌مونه - بی‌ضرره، صرفاً یک سفارش ناتمام تو تاریخچه‌ست و verify نمی‌شه.
  const order = await prisma.paymentOrder.create({
    data: {
      userId,
      gemPackageId,
      amountToman: gemPackage.priceToman,
      gemAmount: gemPackage.gemAmount,
      status: 'PENDING',
    },
  });

  let zarinpalResponse;
  try {
    const res = await fetch(config.requestUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        merchant_id: config.merchantId,
        amount: gemPackage.priceToman * 10, // زرین‌پال مبلغ رو به ریال می‌خواد
        callback_url: `${config.callbackUrl}?orderId=${order.id}`,
        description: `خرید ${gemPackage.gemAmount} الماس - ${gemPackage.name}`,
      }),
    });
    zarinpalResponse = await res.json();
  } catch (err) {
    throw new PaymentError('خطا در ارتباط با درگاه پرداخت زرین‌پال', 502);
  }

  const code = zarinpalResponse?.data?.code;
  const authority = zarinpalResponse?.data?.authority;

  if (!ZARINPAL_SUCCESS_CODES.includes(code) || !authority) {
    const errorMessage = zarinpalResponse?.errors?.message || 'درخواست پرداخت توسط زرین‌پال رد شد';
    await prisma.paymentOrder.update({ where: { id: order.id }, data: { status: 'FAILED' } });
    throw new PaymentError(errorMessage, 502);
  }

  await prisma.paymentOrder.update({ where: { id: order.id }, data: { authority } });

  return {
    orderId: order.id,
    authority,
    paymentUrl: `${config.startPayBaseUrl}${authority}`,
  };
}

/**
 * بعد از بازگشت کاربر از درگاه (callback)، تراکنش رو نزد زرین‌پال verify
 * می‌کنه. اگه موفق بود، الماس رو به کیف‌پول کاربر واریز می‌کنه و
 * PaymentOrder رو VERIFIED می‌کنه. Idempotent: اگه سفارش از قبل VERIFIED
 * باشه (مثلاً کاربر صفحه رو رفرش کرده)، بدون تماس مجدد با زرین‌پال یا واریز
 * دوباره، همون نتیجه‌ی قبلی رو برمی‌گردونه.
 *
 * @param {object} params
 * @param {string} params.orderId
 * @param {string} params.authority - از query param بازگشتی زرین‌پال
 * @param {string} params.status - از query param بازگشتی زرین‌پال ('OK' یا 'NOK')
 */
async function verifyPayment({ orderId, authority, status }) {
  const order = await prisma.paymentOrder.findUnique({ where: { id: orderId } });
  if (!order) {
    throw new PaymentError('سفارش پرداخت پیدا نشد', 404);
  }

  if (order.status === 'VERIFIED') {
    return { alreadyVerified: true, gemAmount: order.gemAmount, refId: order.refId };
  }

  if (status !== 'OK' || order.authority !== authority) {
    await prisma.paymentOrder.update({ where: { id: order.id }, data: { status: 'FAILED' } });
    throw new PaymentError('پرداخت لغو شد یا ناموفق بود', 400);
  }

  const config = getConfig();

  let zarinpalResponse;
  try {
    const res = await fetch(config.verifyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        merchant_id: config.merchantId,
        // مبلغ همیشه از رکورد خودمون خونده می‌شه، نه از ورودی - نکته‌ی امنیتی بالای فایل
        amount: order.amountToman * 10,
        authority: order.authority,
      }),
    });
    zarinpalResponse = await res.json();
  } catch (err) {
    throw new PaymentError('خطا در ارتباط با درگاه پرداخت زرین‌پال', 502);
  }

  const code = zarinpalResponse?.data?.code;
  const refId = zarinpalResponse?.data?.ref_id;

  if (!ZARINPAL_SUCCESS_CODES.includes(code)) {
    await prisma.paymentOrder.update({ where: { id: order.id }, data: { status: 'FAILED' } });
    const errorMessage = zarinpalResponse?.errors?.message || 'تایید پرداخت توسط زرین‌پال ناموفق بود';
    throw new PaymentError(errorMessage, 402);
  }

  // واریز الماس + به‌روزرسانی وضعیت سفارش باید اتمی باشن - وگرنه ممکنه پول
  // از کاربر گرفته بشه (زرین‌پال تایید کرده) ولی الماس واریز نشه.
  const result = await prisma.$transaction(async (tx) => {
    const updatedOrder = await tx.paymentOrder.update({
      where: { id: order.id },
      data: { status: 'VERIFIED', refId: String(refId), verifiedAt: new Date() },
    });

    const { wallet } = await walletService.credit(
      {
        userId: order.userId,
        currencyType: 'GEM',
        amount: order.gemAmount,
        type: 'PURCHASE_IAP',
        metadata: { paymentOrderId: order.id, refId: String(refId), amountToman: order.amountToman },
      },
      tx,
    );

    return { updatedOrder, wallet };
  });

  return {
    alreadyVerified: false,
    gemAmount: order.gemAmount,
    refId: String(refId),
    gemBalance: result.wallet.gemBalance,
  };
}

/**
 * لیست بسته‌های الماس فعال (برای صفحه‌ی خرید الماس در اپ).
 */
async function listGemPackages() {
  return prisma.gemPackage.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: 'asc' },
  });
}

module.exports = {
  PaymentError,
  ZARINPAL_SUCCESS_CODES,
  createPaymentRequest,
  verifyPayment,
  listGemPackages,
};
