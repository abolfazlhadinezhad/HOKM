import { useEffect, useState } from 'react';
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

  useEffect(() => {
    walletApi
      .getMyWallet()
      .then(({ data }) => setWallet(data))
      .catch(() => {});
    setIsLoading(true);
    paymentApi
      .listGemPackages()
      .then(({ data }) => setPackages(data.packages || data || []))
      .catch((e) => setErrorMessage(e.response?.data?.error || 'خطا در دریافت بسته‌ها'))
      .finally(() => setIsLoading(false));
  }, []);

  async function buyPackage(pkg) {
    setPendingId(pkg.id);
    setErrorMessage(null);
    try {
      const { data } = await paymentApi.createPaymentRequest(pkg.id);
      if (data.paymentUrl) {
        // درگاه پرداخت (زرین‌پال) در یک تب جدید باز می‌شه - سرور خودش callback رو
        // می‌گیره و verify می‌کنه؛ کاربر بعد از پرداخت به صفحه‌ی نتیجه‌ی سرور می‌رسه.
        window.open(data.paymentUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (e) {
      setErrorMessage(e.response?.data?.error || 'خطا در ایجاد درخواست پرداخت');
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="min-h-full bg-gradient-to-b from-dark-900 to-dark-800 px-5 pb-8">
      <div className="flex items-center gap-2 py-3">
        <button onClick={() => navigate(-1)} className="rounded-full p-2 text-light-200 hover:bg-white/5">
          ↩️
        </button>
        <span className="font-bold text-light-100">خرید الماس</span>
        <div className="flex-1" />
        {wallet && (
          <span className="flex items-center gap-1 rounded-full bg-blue-500/15 px-3 py-1.5 text-sm text-blue-400">
            💎 {wallet.gemBalance}
          </span>
        )}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner size={32} />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {packages.map((pkg) => (
            <div key={pkg.id} className="flex items-center gap-3.5 rounded-[18px] bg-white/[0.04] px-4.5 py-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-500/16 text-xl text-blue-400">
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
                  className="rounded-lg bg-blue-500 px-3.5 py-2 text-sm font-bold text-white"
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
