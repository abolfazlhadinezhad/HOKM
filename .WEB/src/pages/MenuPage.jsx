import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { walletApi } from '../api/economy';
import { socketManager } from '../socket/socketManager';
import { useSocketEvent } from '../hooks/useSocketEvent';
import { Button, Card, ErrorBanner, Spinner, CoinBadge, GemBadge } from '../components/ui';
import { Modal } from '../components/Modal';

const BOT_DIFFICULTIES = [
  { value: 'EASY', label: 'ضعیف', desc: 'برای گرم کردن یا یادگیری بازی' },
  { value: 'MEDIUM', label: 'متوسط', desc: 'چالش متعادل - پیشنهاد ما' },
  { value: 'HARD', label: 'قوی', desc: 'ربات‌های حرفه‌ای و بی‌رحم' },
];

export default function MenuPage() {
  const navigate = useNavigate();
  const { user, refreshMe } = useAuthStore();
  const [wallet, setWallet] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [inviteCode, setInviteCode] = useState('');
  const [showBotDialog, setShowBotDialog] = useState(false);
  const [pendingInvite, setPendingInvite] = useState(null);
  const [isJoiningInvite, setIsJoiningInvite] = useState(false);

  useEffect(() => {
    refreshMe();
    loadWallet();
    socketManager.connect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useSocketEvent('room:invite_received', (invite) => setPendingInvite(invite), []);

  function loadWallet() {
    walletApi
      .getMyWallet()
      .then(({ data }) => setWallet(data))
      .catch(() => {});
  }

  async function createRoom(mode, botDifficulty) {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const roomId = await socketManager.createRoom(mode, botDifficulty);
      navigate(`/room/${roomId}?mode=${mode}`);
    } catch (e) {
      setErrorMessage(e.message || 'خطا در ساخت اتاق');
    } finally {
      setIsLoading(false);
    }
  }

  async function joinRoom(code) {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const roomId = await socketManager.joinRoom({ inviteCode: code });
      navigate(`/room/${roomId}?mode=PRIVATE`);
    } catch (e) {
      setErrorMessage(e.message || 'خطا در پیوستن به اتاق');
    } finally {
      setIsLoading(false);
    }
  }

  async function acceptInvite() {
    if (!pendingInvite) return;
    setIsJoiningInvite(true);
    setErrorMessage(null);
    try {
      const roomId = await socketManager.joinRoom({ inviteCode: pendingInvite.inviteCode });
      setPendingInvite(null);
      navigate(`/room/${roomId}?mode=${pendingInvite.mode}`);
    } catch (e) {
      setErrorMessage(e.message || 'خطا در پیوستن به دعوت');
    } finally {
      setIsJoiningInvite(false);
    }
  }

  return (
    <div className="relative min-h-full bg-gradient-to-b from-dark-900 to-dark-800 px-6 pb-8">
      <div
        className="pointer-events-none absolute left-1/2 top-10 h-64 w-64 -translate-x-1/2 rounded-full opacity-40 blur-3xl"
        style={{ background: 'radial-gradient(circle, rgba(59,130,246,0.35), transparent 70%)' }}
      />

      <div className="relative mx-auto flex max-w-md flex-col items-center pt-7">
        {/* Brand header */}
        <h1 className="bg-gradient-to-l from-blue-400 to-blue-600 bg-clip-text text-4xl font-black text-transparent">
          حکم
        </h1>
        <div className="mt-2 flex gap-3 text-xl">
          <span>♠️</span>
          <span className="text-suitred">♥️</span>
          <span className="text-suitred">♦️</span>
          <span>♣️</span>
        </div>

        {/* User greeting card */}
        <Card className="mt-6 w-full p-4">
          {!user ? (
            <div className="flex justify-center py-2">
              <Spinner />
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm text-light-300">خوش اومدی</div>
                <div className="font-bold text-light-100">{user.username}</div>
              </div>
              <div className="flex gap-2">
                <CoinBadge amount={wallet?.coinBalance} />
                <GemBadge amount={wallet?.gemBalance} />
              </div>
            </div>
          )}
        </Card>

        {/* Play ranked */}
        <button
          onClick={() => navigate('/matchmaking/RANKED')}
          disabled={isLoading}
          className="mt-5 w-full overflow-hidden rounded-[18px] shadow-[0_10px_30px_-8px_rgba(205,127,50,0.5)] disabled:opacity-50"
        >
          <div
            className="flex items-center gap-3.5 px-5 py-[18px]"
            style={{ background: 'linear-gradient(90deg, #E0A339, #9C6A1E)' }}
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/20 text-xl">🎖️</div>
            <div className="text-right">
              <div className="text-lg font-bold text-white">بازی رنک</div>
              <div className="text-sm text-white/85">امتیاز و لیگ فصل جاریت رو بالا ببر</div>
            </div>
          </div>
        </button>

        {/* Play casual */}
        <button
          onClick={() => navigate('/matchmaking/CASUAL')}
          disabled={isLoading}
          className="mt-3 w-full overflow-hidden rounded-[18px] shadow-lg disabled:opacity-50"
        >
          <div
            className="flex items-center gap-3.5 px-5 py-4"
            style={{ background: 'linear-gradient(90deg, #2563EB, #1D4ED8)' }}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 text-lg">👥</div>
            <div className="text-right">
              <div className="font-bold text-white">بازی کژوال</div>
              <div className="text-sm text-white/85">سریع با ۳ بازیکن دیگه - بدون تاثیر روی امتیاز</div>
            </div>
          </div>
        </button>

        {/* Create private room */}
        <button
          onClick={() => createRoom('PRIVATE')}
          disabled={isLoading}
          className="mt-3 w-full overflow-hidden rounded-[18px] shadow-lg disabled:opacity-50"
        >
          <div className="flex items-center gap-3.5 bg-white/5 px-5 py-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-lg">➕</div>
            <div className="text-right">
              <div className="font-semibold text-light-100">ساخت اتاق خصوصی</div>
              <div className="text-sm text-light-300">یه میز جدید بساز و با کد دعوت دوستاتو بیار</div>
            </div>
          </div>
        </button>

        {/* Play with bots */}
        <button
          onClick={() => setShowBotDialog(true)}
          disabled={isLoading}
          className="mt-3 w-full overflow-hidden rounded-[18px] shadow-[0_6px_20px_-6px_rgba(91,33,182,0.5)] disabled:opacity-50"
        >
          <div
            className="flex items-center gap-3.5 px-5 py-4"
            style={{ background: 'linear-gradient(90deg, #7C3AED, #5B21B6)' }}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-lg">🤖</div>
            <div className="text-right">
              <div className="font-bold text-white">بازی سریع با ربات</div>
              <div className="text-sm text-white/85">همین حالا در برابر ۳ ربات بازی کن</div>
            </div>
          </div>
        </button>

        {/* Divider */}
        <div className="my-5 flex w-full items-center gap-3">
          <div className="h-px flex-1 bg-white/10" />
          <span className="text-sm text-light-300">یا</span>
          <div className="h-px flex-1 bg-white/10" />
        </div>

        {/* Join with invite code */}
        <Card className="w-full p-4">
          <div className="text-lg font-semibold text-light-100">پیوستن با کد دعوت</div>
          <div className="mt-3 flex gap-2.5">
            <input
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              placeholder="ABCDEF"
              className="flex-1 rounded-xl border border-white/15 bg-transparent px-3.5 py-2.5 text-light-100 outline-none focus:border-blue-500"
            />
            <button
              onClick={() => joinRoom(inviteCode)}
              disabled={isLoading || inviteCode.length < 4}
              className={`flex items-center justify-center rounded-xl px-4 ${
                inviteCode.length >= 4 ? 'bg-accentgreen-500 text-white' : 'bg-white/[0.08] text-light-300'
              }`}
            >
              ↩️
            </button>
          </div>
        </Card>

        {errorMessage && <ErrorBanner message={errorMessage} className="mt-4 w-full" />}
      </div>

      {/* Bot difficulty dialog */}
      <Modal open={showBotDialog} onClose={() => setShowBotDialog(false)}>
        <div className="text-lg font-bold text-light-100">سطح ربات‌ها رو انتخاب کن</div>
        <div className="mt-1 text-sm text-light-300">بازی بلافاصله در برابر ۳ ربات شروع می‌شه</div>
        <div className="mt-4 flex flex-col gap-2.5">
          {BOT_DIFFICULTIES.map((opt) => (
            <button
              key={opt.value}
              onClick={() => {
                setShowBotDialog(false);
                createRoom('AI', opt.value);
              }}
              className="flex items-center gap-3 rounded-2xl bg-white/5 px-4 py-3.5 text-right hover:bg-white/10"
            >
              <span className="text-lg text-purple-300">🤖</span>
              <div>
                <div className="font-semibold text-light-100">{opt.label}</div>
                <div className="text-sm text-light-300">{opt.desc}</div>
              </div>
            </button>
          ))}
        </div>
        <button onClick={() => setShowBotDialog(false)} className="mt-3 text-sm text-light-300">
          انصراف
        </button>
      </Modal>

      {/* Room invite dialog */}
      <Modal open={Boolean(pendingInvite)} onClose={() => !isJoiningInvite && setPendingInvite(null)}>
        <div className="text-2xl text-blue-500">💬</div>
        <div className="mt-2 text-lg font-bold text-light-100">دعوت به بازی</div>
        <div className="mt-1 text-light-300">
          {pendingInvite?.fromDisplayName || 'یک دوست'} تو رو به یک اتاق دعوت کرد
        </div>
        <div className="mt-5 flex gap-2">
          <Button variant="ghost" className="flex-1 py-3" disabled={isJoiningInvite} onClick={() => setPendingInvite(null)}>
            رد کردن
          </Button>
          <Button variant="primary" className="flex-1 py-3" disabled={isJoiningInvite} onClick={acceptInvite}>
            {isJoiningInvite ? <Spinner size={18} className="mx-auto" /> : 'پیوستن'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
