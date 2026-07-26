import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { walletApi } from '../api/economy';
import { Avatar, Spinner } from '../components/ui';

export default function ProfilePage() {
  const navigate = useNavigate();
  const { user, refreshMe, logout } = useAuthStore();
  const [wallet, setWallet] = useState(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    refreshMe();
    walletApi
      .getMyWallet()
      .then(({ data }) => setWallet(data))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleLogout() {
    setIsLoggingOut(true);
    await logout();
    setIsLoggingOut(false);
  }

  return (
    <div className="min-h-full bg-gradient-to-b from-dark-900 to-dark-800 px-6 pt-7">
      <div className="text-2xl font-bold text-light-100">پروفایل</div>

      <div className="mt-5 flex items-center gap-4 rounded-2xl bg-white/[0.06] px-4.5 py-4">
        {!user ? (
          <div className="flex w-full justify-center py-2">
            <Spinner />
          </div>
        ) : (
          <>
            <Avatar username={user.username} size={56} />
            <div>
              <div className="text-lg font-bold text-light-100">{user.username}</div>
              <div className="text-sm text-light-300">
                {user.isGuest ? 'حساب مهمان' : 'حساب تایید‌شده'}
              </div>
            </div>
          </>
        )}
      </div>

      {user?.isGuest ? (
        <button
          onClick={() => navigate('/link-phone')}
          className="mt-3 flex w-full items-center gap-3 overflow-hidden rounded-2xl px-4 py-3.5 text-right"
          style={{ background: 'linear-gradient(90deg, #2563EB, #1D4ED8)' }}
        >
          <span className="text-xl text-white">📱</span>
          <div>
            <div className="font-semibold text-white">ورود با شماره موبایل</div>
            <div className="text-sm text-white/85">حسابتو نگه دار تا با تعویض گوشی هم پیشرفت از دست نره</div>
          </div>
        </button>
      ) : user ? (
        <div className="mt-3 flex items-center gap-3 rounded-2xl bg-accentgreen-500/10 px-4 py-3.5">
          <span className="text-lg text-accentgreen-400">✅</span>
          <div>
            <div className="font-semibold text-light-100">{user.phoneNumber}</div>
            <div className="text-sm text-light-300">شماره تایید‌شده</div>
          </div>
        </div>
      ) : null}

      <button
        onClick={() => navigate('/wallet')}
        className="mt-3 flex w-full items-center justify-between rounded-2xl bg-white/[0.04] px-4 py-3.5"
      >
        <span className="font-semibold text-light-100">کیف پول</span>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1 text-sm text-accentyellow-400">
            🪙 {wallet?.coinBalance ?? '—'}
          </span>
          <span className="flex items-center gap-1 text-sm text-blue-400">💎 {wallet?.gemBalance ?? '—'}</span>
        </div>
      </button>

      <button
        onClick={handleLogout}
        disabled={isLoggingOut}
        className="mt-6 flex w-full items-center justify-center gap-2 py-3 text-light-300"
      >
        {isLoggingOut ? <Spinner size={16} /> : <span>🚪</span>}
        خروج از حساب
      </button>
    </div>
  );
}
