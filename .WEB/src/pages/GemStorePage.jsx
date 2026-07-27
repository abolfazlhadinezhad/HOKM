import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { paymentApi, walletApi } from '../api/economy';
import { Spinner, ErrorBanner } from '../components/ui';

export default function GemStorePage() {
  const navigate = useNavigate();
  const [wallet, setWallet] = useState(null);
  const [packages, setPackages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [pendingId, setPendingId] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);
  const [isAwaitingPayment, setIsAwaitingPayment] = useState(false);

  // رفرنس تب پرداخت باز شده - برای تشخیص بسته شدنش (معادل وب تشخیص callback
  // در PaymentWebViewOverlay سمت اندروید). چون تب پرداخت روی دامنه‌ی دیگری
  // (زرین‌پال/سرور) هست، به خاطر same-origin policy نمی‌تونیم URL داخلش رو
  // بخونیم - پس «بسته شدن تب» رو به‌عنوان نشونه‌ی «کاربر فرآیند رو تموم کرده»
  // در نظر می‌گیریم و موجودی رو دوباره از سرور می‌خونیم.
  const paymentTabRef = useRef(null);

  function loadWallet() {
    return walletApi
      .getMyWallet()
      .then(({ data }) => setWallet(data))
      .catch(() => {});
  }

  useEffect(() => {
    loadWallet();
    setIsLoading(true);
    paymentApi
      .listGemPackages()
      .then(({ data }) => setPackages(data.packages || data || []))
      .catch((e) => setErrorMessage(e.response?.data?.error || 'خطا در دریافت بسته‌ها'))
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    if (!isAwaitingPayment) return undefined;

    // تب پرداخت بسته شد - یعنی کاربر پرداخت رو (موفق یا ناموفق) تموم کرده.
    const pollClosed = setInterval(() => {
      if (paymentTabRef.current?.closed) {
        setIsAwaitingPayment(false);
        paymentTabRef.current = null;
        loadWallet();
      }
    }, 1000);

    // اگه کاربر بدون بستن تب پرداخت به این تب برگرده (مثلاً با alt+tab)، بازم
    // موجودی رو رفرش می‌کنیم - سرور تا اون لحظه احتمالاً callback رو گرفته.
    const onFocus = () => loadWallet();
    window.addEventListener('focus', onFocus);

    return () => {
      clearInterval(pollClosed);
      window.removeEventListener('focus', onFocus);
    };
  }, [isAwaitingPayment]);

  async function buyPackage(pkg) {
    setPendingId(pkg.id);
    setErrorMessage(null);
    try {
      const { data } = await paymentApi.createPaymentRequest(pkg.id);
      if (data.paymentUrl) {
        // درگاه پرداخت (زرین‌پال) در یک تب جدید باز می‌شه - سرور خودش callback رو
        // می‌گیره و verify می‌کنه؛ کاربر بعد از پرداخت به صفحه‌ی نتیجه‌ی سرور می‌رسه.
        // بعد از بسته شدن اون تب (یا برگشت کاربر به این تب)، موجودی رو خودکار
        // رفرش می‌کنیم - معادل وب رفتار WebView callback سمت اندروید.
        paymentTabRef.current = window.open(data.paymentUrl, '_blank', 'noopener,noreferrer');
        setIsAwaitingPayment(true);
      }
    } catch (e) {
      setErrorMessage(e.response?.data?.error || 'خطا در ایجاد درخواست پرداخت');
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="min-h-full px-5 pb-8">
      <div className="flex items-center gap-2 py-3">
        <button onClick={() => navigate(-1)} className="rounded-full p-2 text-light-200 hover:bg-white/5">
          ↩️
        </button>
        <span className="text-gold-gradient font-bold">خرید الماس</span>
        <div className="flex-1" />
        {wallet && (
          <span className="flex items-center gap-1 rounded-full border border-suitred/25 bg-suitred/10 px-3 py-1.5 text-sm text-suitred">
            💎 {wallet.gemBalance}
          </span>
        )}
      </div>

      {isAwaitingPayment && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-gold-500/15 bg-gold-500/10 px-3.5 py-2.5 text-sm text-gold-300">
          <Spinner size={16} />
          در انتظار تکمیل پرداخت... با بستن تب پرداخت، موجودی به‌روزرسانی می‌شود
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner size={32} />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {packages.map((pkg) => (
            <div key={pkg.id} className="gold-frame flex items-center gap-3.5 rounded-[18px] px-4.5 py-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-suitred/16 text-xl text-suitred">
                💎
              </div>
              <div className="flex-1">
                <div className="font-semibold text-light-100">{pkg.name}</div>
                <div className="text-sm text-light-300">{pkg.gemAmount} الماس</div>
              </div>
              {pendingId === pkg.id ? (
                <Spinner size={22} />
              ) : (
                <button
                  onClick={() => buyPackage(pkg)}
                  className="rounded-lg bg-gold-sheen-soft px-3.5 py-2 text-sm font-bold text-dark-900"
                >
                  {pkg.priceToman?.toLocaleString('fa-IR')} تومان
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {errorMessage && <ErrorBanner message={errorMessage} className="mt-4" />}
    </div>
  );
}