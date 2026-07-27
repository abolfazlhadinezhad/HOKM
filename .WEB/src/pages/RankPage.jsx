import { useEffect, useState } from 'react';
import { rankApi } from '../api/rank';
import { useAuthStore } from '../store/authStore';
import { tierInfo } from '../utils/domain';
import { Spinner, ErrorBanner, EmptyState } from '../components/ui';

export default function RankPage() {
  const { user } = useAuthStore();
  const [mySummary, setMySummary] = useState(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);
  const [tab, setTab] = useState('GLOBAL');
  const [globalLeaderboard, setGlobalLeaderboard] = useState(null);
  const [friendsLeaderboard, setFriendsLeaderboard] = useState(null);
  const [isLoadingLeaderboard, setIsLoadingLeaderboard] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  useEffect(() => {
    setIsLoadingSummary(true);
    rankApi
      .getMyRank()
      .then(({ data }) => setMySummary(data))
      .catch((e) => setErrorMessage(e.response?.data?.error || 'خطا در دریافت رتبه'))
      .finally(() => setIsLoadingSummary(false));

    loadLeaderboard('GLOBAL');
  }, []);

  function loadLeaderboard(t) {
    setIsLoadingLeaderboard(true);
    const call = t === 'GLOBAL' ? rankApi.getLeaderboard() : rankApi.getFriendsLeaderboard();
    call
      .then(({ data }) => (t === 'GLOBAL' ? setGlobalLeaderboard(data) : setFriendsLeaderboard(data)))
      .catch((e) => setErrorMessage(e.response?.data?.error || 'خطا در دریافت لیدربرد'))
      .finally(() => setIsLoadingLeaderboard(false));
  }

  function selectTab(t) {
    if (t === tab) return;
    setTab(t);
    const cached = t === 'GLOBAL' ? globalLeaderboard : friendsLeaderboard;
    if (!cached) loadLeaderboard(t);
  }

  const leaderboard = tab === 'GLOBAL' ? globalLeaderboard : friendsLeaderboard;

  return (
    <div className="min-h-full px-5 pb-8">
      <div className="flex items-center gap-2 py-3">
        <span className="text-gold-gradient text-lg font-black">رتبه و آمار</span>
      </div>

      {/* My summary card */}
      <div className="gold-frame relative overflow-hidden rounded-[20px] p-5">
        <div className="pointer-events-none absolute -left-8 -top-8 h-28 w-28 rounded-full bg-gold-400/10 blur-2xl" />
        {isLoadingSummary || !mySummary ? (
          <div className="flex h-28 items-center justify-center">
            <Spinner size={28} />
          </div>
        ) : (
          <>
            <div className="relative flex items-center">
              <TierBadge tier={mySummary.tier} size={56} />
              <div className="mr-4">
                <div className="text-lg font-bold" style={{ color: tierInfo(mySummary.tier).color }}>
                  {tierInfo(mySummary.tier).faLabel}
                </div>
                <div className="text-sm text-light-300">{mySummary.eloScore} امتیاز</div>
              </div>
              <div className="flex-1" />
              {mySummary.globalRank != null && (
                <div className="text-center">
                  <div className="text-lg font-bold text-gold-300">#{mySummary.globalRank}</div>
                  <div className="text-xs text-light-300">جایگاه جهانی</div>
                </div>
              )}
            </div>

            <div className="relative mt-4 flex justify-between border-t border-gold-500/10 pt-4">
              <StatColumn label="بازی‌ها" value={mySummary.gamesPlayed} />
              <StatColumn label="برد‌ها" value={mySummary.gamesWon} />
              <StatColumn label="درصد برد" value={`${mySummary.winRate}٪`} />
            </div>

            {mySummary.season?.name && (
              <div className="relative mt-3.5 text-center text-xs text-light-300">{mySummary.season.name}</div>
            )}
          </>
        )}
      </div>

      {/* Tabs */}
      <div className="mt-4 flex gap-1 rounded-2xl border border-gold-500/10 bg-wine-800/60 p-1">
        <LbTab label="جهانی" icon="🌍" selected={tab === 'GLOBAL'} onClick={() => selectTab('GLOBAL')} />
        <LbTab label="دوستان" icon="👥" selected={tab === 'FRIENDS'} onClick={() => selectTab('FRIENDS')} />
      </div>

      {/* Leaderboard */}
      <div className="mt-4 flex flex-col gap-2">
        {isLoadingLeaderboard && !leaderboard ? (
          <div className="flex justify-center py-8">
            <Spinner size={28} />
          </div>
        ) : leaderboard && (leaderboard.entries || []).length === 0 ? (
          <EmptyState
            icon="🏆"
            title={tab === 'FRIENDS' ? 'هنوز هیچ دوستی رتبه ثبت‌شده نداره' : 'لیدربرد خالیه'}
          />
        ) : (
          (leaderboard?.entries || []).map((entry) => (
            <LeaderboardRow key={entry.userId} entry={entry} currentUserId={user?.id} />
          ))
        )}
        {errorMessage && <ErrorBanner message={errorMessage} />}
      </div>
    </div>
  );
}

function StatColumn({ label, value }) {
  return (
    <div className="flex flex-col items-center">
      <div className="text-lg font-bold text-light-100">{value}</div>
      <div className="text-xs text-light-300">{label}</div>
    </div>
  );
}

function TierBadge({ tier, size }) {
  const info = tierInfo(tier);
  return (
    <div
      className="flex items-center justify-center rounded-full"
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle, ${info.color}59, ${info.color}1F)`,
      }}
    >
      <span style={{ fontSize: size * 0.5 }}>🏆</span>
    </div>
  );
}

function LbTab({ label, icon, selected, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold transition ${
        selected ? 'bg-gold-sheen-soft text-dark-900' : 'text-light-300'
      }`}
    >
      <span>{icon}</span>
      {label}
    </button>
  );
}

function LeaderboardRow({ entry, currentUserId }) {
  // entry.isSelf از سرور فقط برای لیدربرد دوستان می‌آد (نه لیدربرد جهانی) -
  // پس اینجا با مقایسه‌ی مستقیم userId هم پوشش می‌دیم تا در هر دو تب کار کنه.
  const isSelf = entry.isSelf || entry.userId === currentUserId;
  return (
    <div
      className={`flex items-center rounded-2xl px-3.5 py-3 ${
        isSelf ? 'border border-gold-500/30 bg-gold-500/[0.10]' : 'border border-transparent bg-white/[0.03]'
      }`}
    >
      <span className="w-8 text-center text-base text-light-300">{entry.rank}</span>
      <TierBadge tier={entry.tier} size={36} />
      <div className="mr-3 min-w-0 flex-1">
        <div className={`truncate text-light-100 ${isSelf ? 'font-bold' : ''}`}>{entry.displayName}</div>
        <div className="text-xs text-light-300">
          {entry.gamesWon}/{entry.gamesPlayed} برد
        </div>
      </div>
      <span className="font-bold" style={{ color: tierInfo(entry.tier).color }}>
        {entry.eloScore}
      </span>
    </div>
  );
}