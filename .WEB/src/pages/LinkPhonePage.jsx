import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { Button, ErrorBanner, Spinner } from '../components/ui';

export default function LinkPhonePage() {
  const navigate = useNavigate();
  const { requestOtp, linkPhone, isLoading, error } = useAuthStore();
  const [step, setStep] = useState('PHONE'); // PHONE | OTP
  const [phoneNumber, setPhoneNumber] = useState('');
  const [code, setCode] = useState('');
  const [countdown, setCountdown] = useState(0);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  async function handleRequestOtp() {
    try {
      await requestOtp(phoneNumber);
      setStep('OTP');
      setCountdown(60);
    } catch {
      // error already set in store
    }
  }

  async function handleVerify() {
    try {
      await linkPhone(phoneNumber, code);
      navigate('/profile', { replace: true });
    } catch {
      // error already set in store
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-dark-900 to-dark-800 px-6 pt-6">
      <button onClick={() => navigate(-1)} className="w-fit rounded-full p-2 text-light-200 hover:bg-white/5">
        ↩️
      </button>

      <div className="mt-8 flex flex-col items-center text-center">
        <div className="text-3xl">📱</div>
        <div className="mt-3 text-xl font-bold text-light-100">
          {step === 'PHONE' ? 'ورود با شماره موبایل' : 'کد تایید رو وارد کن'}
        </div>
        <div className="mt-1 text-sm text-light-300">
          {step === 'PHONE'
            ? 'حسابتو نگه دار تا با تعویض گوشی هم پیشرفت از دست نره'
            : `کد ارسال‌شده به ${phoneNumber} رو وارد کن`}
        </div>
      </div>

      <div className="mt-8">
        {step === 'PHONE' ? (
          <>
            <input
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="09xxxxxxxxx"
              dir="ltr"
              className="w-full rounded-xl border border-white/15 bg-transparent px-4 py-3 text-center text-lg text-light-100 outline-none focus:border-blue-500"
            />
            <Button
              variant="primary"
              className="mt-5 w-full py-3.5"
              disabled={isLoading || phoneNumber.length < 10}
              onClick={handleRequestOtp}
            >
              {isLoading ? <Spinner size={18} className="mx-auto" /> : 'ارسال کد تایید'}
            </Button>
          </>
        ) : (
          <>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 5))}
              placeholder="12345"
              dir="ltr"
              maxLength={5}
              className="w-full rounded-xl border border-white/15 bg-transparent px-4 py-3 text-center text-2xl tracking-[0.5em] text-light-100 outline-none focus:border-blue-500"
            />
            <Button
              variant="primary"
              className="mt-5 w-full py-3.5"
              disabled={isLoading || code.length !== 5}
              onClick={handleVerify}
            >
              {isLoading ? <Spinner size={18} className="mx-auto" /> : 'تایید'}
            </Button>
            <button
              onClick={handleRequestOtp}
              disabled={countdown > 0 || isLoading}
              className="mt-3 w-full text-sm text-blue-400 disabled:text-light-400"
            >
              {countdown > 0 ? `ارسال مجدد کد (${countdown})` : 'ارسال مجدد کد'}
            </button>
          </>
        )}

        {error && <ErrorBanner message={error} className="mt-4" />}
      </div>
    </div>
  );
}