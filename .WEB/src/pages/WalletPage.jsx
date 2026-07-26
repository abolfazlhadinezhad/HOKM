import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { walletApi, dailyRewardApi } from '../api/economy';
import { transactionLabel } from '../utils/domain';
import { Spinner, ErrorBanner, Button } from '../components/ui';
import { Modal } from '../components/Modal';

export default function WalletPage() {
  const navigate = useNavigate();
  const [wallet, setWallet] = useState(null);
  const [isLoadingWallet, setIsLoadingWallet] = useState(false);
  const [dailyStatus, setDailyStatus] = useState(null);
  const [isClaiming, setIsClaiming] = useState(false);
  const [claimResult, setClaimResult] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [isLoadingTx, setIsLoadingTx] = useState(false);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [errorMessage, setErrorMessage] = useState(null);

  const TX_PAGE_SIZE = 50;

  useEffect(() => {
    loadWallet();
    loadDailyStatus();
    loadTransactions(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function loadWallet() {
    setIsLoadingWallet(true);
    walletApi
      .getMyWallet()
      .then(({ data }) => setWallet(data))
      .catch((e) => setErrorMessage(e.response?.data?.error || 'خطا در دریافت کیف‌پول'))
      .finally(() => setIsLoadingWallet(false));
  }

  function loadDailyStatus() {
    dailyRewardApi
      .getStatus()
      .then(({ data }) => setDailyStatus(data))
      .catch(() => {});
  }

  function loadTransactions(reset) {
    setIsLoadingTx(true);
    const requestOffset = reset ? 0 : offset;
    walletApi
      .getTransactions({ limit: TX_PAGE_SIZE, offset: requestOffset })
      .then(({ data }) => {
        const list = data.transactions || [];
        setTransactions((prev) => (reset ? list : [...prev, ...list]));
        const newOffset = requestOffset + list.length;
        setOffset(newOffset);
        setHasMore(newOffset < (data.total ?? 0));
      })
      .catch((e) => setErrorMessage(e.response?.data?.error || 'خطا در دریافت تراکنش‌ها'))
      .finally(() => setIsLoadingTx(false));
  }

  async function claimDailyReward() {
    setIsClaiming(true);
    try {
      const { data } = await dailyRewardApi.claim();
      setClaimResult(data);
      loadWallet();
      loadDailyStatus();
    } catch (e) {
      setErrorMessage(e.response?.data?.error || 'خطا در دریافت جایزه');
    } finally {
      setIsClaiming(false);
    }
  }

  const claimed = dailyStatus?.claimedToday === true;

  return (
    <div className="min-h-full bg-gradient-to-b from-dark-900 to-dark-800 px-5 pb-8">
      <div className="flex items-center gap-2 py-3">
        <button onClick={() => navigate(-1)} className="rounded-full p-2 text-light-200 hover:bg-white/5">
          ↩️
        </button>
        <span className="font-bold text-light-100">کیف‌پول</span>
      </div>

      {/* Balance card */}
      <div className="rounded-2xl bg-white/[0.04] p-5">
        {isLoadingWallet && !wallet ? (
          <div className="flex h-20 items-center justify-center">
            <Spinner size={28} />
          </div>
        ) : (
          <div className="flex justify-around">
            <div className="text-center">
              <div className="text-2xl font-bold text-accentyellow-400">🪙 {wallet?.coinBalance ?? 0}</div>
              <div className="mt-1 text-sm text-light-300">سکه</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-blue-400">💎 {wallet?.gemBalance ?? 0}</div>
              <div className="mt-1 text-sm text-light-300">الماس</div>
              <button onClick={() => navigate('/gem-store')} className="mt-1 text-xs text-blue-500">
                خرید الماس
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Daily reward */}
      <div
        className="mt-4 flex items-center gap-3.5 rounded-[18px] px-4.5 py-4"
        style={
          claimed
            ? { backgroundColor: 'rgba(255,255,255,0.04)' }
            : { background: 'linear-gradient(90deg, #F59E0B, #D97706)' }
        }
      >
        <div
          className="flex h-11 w-11 items-center justify-center rounded-xl"
          style={{ backgroundColor: claimed ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.2)' }}
        >
          {claimed ? '✅' : '🎁'}
        </div>
        <div className="flex-1">
          <div className={`font-bold ${claimed ? 'text-light-100' : 'text-white'}`}>
            {claimed ? 'جایزه‌ی امروز رو گرفتی' : 'جایزه‌ی روزانه‌ات رو بگیر'}
          </div>
          <div className={`text-sm ${claimed ? 'text-light-300' : 'text-white/85'}`}>
            {!dailyStatus
              ? 'در حال بارگذاری...'
              : claimed
                ? `روز ${dailyStatus.currentStreak} استریک - فردا برگرد`
                : `روز ${dailyStatus.nextStreakDay} · ${dailyStatus.nextRewardCoin} سکه`}
          </div>
        </div>
        {!claimed &&
          (isClaiming ? (
            <Spinner size={22} className="border-white/40 border-t-white" />
          ) : (
            <button
              onClick={claimDailyReward}
              disabled={!dailyStatus}
              className="rounded-lg bg-white px-3.5 py-2 text-sm font-bold"
              style={{ color: '#D97706' }}
            >
              دریافت
            </button>
          ))}
      </div>

      {/* Shop entry */}
      <button
        onClick={() => navigate('/shop')}
        className="mt-4 flex w-full items-center gap-3.5 rounded-2xl bg-white/[0.04] px-4.5 py-3.5 text-right"
      >
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-500/18 text-blue-400">🛍️</div>
        <div>
          <div className="font-semibold text-light-100">شاپ</div>
          <div className="text-sm text-light-300">طرح کارت، تم میز و بیشتر</div>
        </div>
      </button>

      {/* Transactions */}
      <div className="mt-5 font-semibold text-light-100">تاریخچه‌ی تراکنش‌ها</div>
      <div className="mt-2 flex flex-col gap-2">
        {isLoadingTx && transactions.length === 0 ? (
          <div className="flex justify-center py-6">
            <Spinner size={28} />
          </div>
        ) : transactions.length === 0 ? (
          <div className="py-6 text-center text-sm text-light-300">هنوز هیچ تراکنشی ثبت نشده</div>
        ) : (
          <>
            {transactions.map((tx) => (
              <TransactionRow key={tx.id} tx={tx} />
            ))}
            {hasMore &&
              (isLoadingTx ? (
                <div className="flex justify-center py-3">
                  <Spinner size={20} />
                </div>
              ) : (
                <button onClick={() => loadTransactions(false)} className="py-3 text-center text-sm text-blue-500">
                  نمایش بیشتر
                </button>
              ))}
          </>
        )}
        {errorMessage && <ErrorBanner message={errorMessage} />}
      </div>

      <Modal open={Boolean(claimResult)} onClose={() => setClaimResult(null)}>
        <div className="text-3xl">🎉</div>
        <div className="mt-2 text-lg font-bold text-light-100">جایزه‌ت رو گرفتی!</div>
        <div className="mt-1 font-bold text-accentyellow-400">+{claimResult?.coinAwarded} سکه</div>
        <Button variant="primary" className="mt-5 w-full py-2.5" onClick={() => setClaimResult(null)}>
          باشه
        </Button>
      </Modal>
    </div>
  );
}

function TransactionRow({ tx }) {
  const isGem = tx.currencyType === 'GEM';
  return (
    <div className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3.5 py-3">
      <span className={tx.isCredit ? 'text-accentgreen-400' : 'text-light-300'}>{isGem ? '💎' : '🪙'}</span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-light-100">{transactionLabel(tx.type)}</div>
        <div className="text-xs text-light-300">{tx.createdAt}</div>
      </div>
      <span className={`font-bold ${tx.isCredit ? 'text-accentgreen-400' : 'text-accentred-400'}`}>
        {tx.isCredit ? `+${tx.amount}` : tx.amount}
      </span>
    </div>
  );
}
