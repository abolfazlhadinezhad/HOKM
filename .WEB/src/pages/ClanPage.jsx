import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { clanApi } from '../api/clan';
import { useAuthStore } from '../store/authStore';
import { CLAN_ROLES } from '../utils/domain';
import { Spinner, EmptyState, ErrorBanner, Button } from '../components/ui';
import { Modal } from '../components/Modal';

export default function ClanPage() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [myClan, setMyClan] = useState(null);
  const [clanDetails, setClanDetails] = useState(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [pendingTargetId, setPendingTargetId] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [weeklyLeaderboard, setWeeklyLeaderboard] = useState(null);

  useEffect(() => {
    loadMyClan();
    loadWeeklyLeaderboard();
  }, []);

  useEffect(() => {
    if (!successMessage && !errorMessage) return;
    const t = setTimeout(() => {
      setSuccessMessage(null);
      setErrorMessage(null);
    }, 3000);
    return () => clearTimeout(t);
  }, [successMessage, errorMessage]);

  function loadMyClan() {
    setIsLoading(true);
    setErrorMessage(null);
    clanApi
      .getMyClan()
      .then(({ data }) => {
        const clan = data?.clan ?? null;
        setMyClan(clan);
        if (clan) {
          return clanApi.getDetails(clan.id).then(({ data: details }) => setClanDetails(details));
        }
        setClanDetails(null);
      })
      .catch((e) => setErrorMessage(e.response?.data?.error || 'خطا در دریافت کلن'))
      .finally(() => {
        setIsLoading(false);
        setHasLoaded(true);
      });
  }

  // لیدربرد هفتگی اختیاریه - خطاش نباید کل صفحه رو بلوکه کنه (معادل
  // ClanViewModel.loadWeeklyLeaderboard سمت اندروید که خطا رو بی‌صدا نادیده می‌گیره).
  function loadWeeklyLeaderboard() {
    clanApi
      .getWeeklyLeaderboard()
      .then(({ data }) => setWeeklyLeaderboard(data))
      .catch(() => {});
  }

  function searchClans() {
    setIsSearching(true);
    clanApi
      .search(searchQuery.trim())
      .then(({ data }) => setSearchResults(data.clans || data || []))
      .catch((e) => setErrorMessage(e.response?.data?.error || 'خطا در جست‌وجوی کلن‌ها'))
      .finally(() => setIsSearching(false));
  }

  async function joinClan(clanId) {
    setPendingTargetId(clanId);
    try {
      await clanApi.join(clanId);
      setSuccessMessage('به کلن پیوستی');
      loadMyClan();
    } catch (e) {
      setErrorMessage(e.response?.data?.error || 'خطا در پیوستن به کلن');
    } finally {
      setPendingTargetId(null);
    }
  }

  async function leaveClan() {
    setShowLeaveConfirm(false);
    setIsLoading(true);
    try {
      const { data } = await clanApi.leave();
      setSuccessMessage(data?.disbanded ? 'کلن منحل شد' : 'از کلن خارج شدی');
      setMyClan(null);
      setClanDetails(null);
    } catch (e) {
      setErrorMessage(e.response?.data?.error || 'خطا در خروج از کلن');
    } finally {
      setIsLoading(false);
    }
  }

  async function refreshClanDetails() {
    if (!myClan) return;
    try {
      const { data } = await clanApi.getDetails(myClan.id);
      setClanDetails(data);
    } catch {
      // بی‌صدا - لیست اعضا در رفرش بعدی به‌روز می‌شه
    }
  }

  async function kickMember(targetUserId) {
    setPendingTargetId(targetUserId);
    try {
      await clanApi.kickMember(targetUserId);
      await refreshClanDetails();
    } catch (e) {
      setErrorMessage(e.response?.data?.error || 'خطا در اخراج عضو');
    } finally {
      setPendingTargetId(null);
    }
  }

  async function setMemberRole(targetUserId, role) {
    setPendingTargetId(targetUserId);
    try {
      await clanApi.setMemberRole(targetUserId, role);
      await refreshClanDetails();
    } catch (e) {
      setErrorMessage(e.response?.data?.error || 'خطا در تغییر نقش');
    } finally {
      setPendingTargetId(null);
    }
  }

  async function transferLeadership(targetUserId) {
    setPendingTargetId(targetUserId);
    try {
      await clanApi.transferLeadership(targetUserId);
      setSuccessMessage('رهبری کلن منتقل شد');
      loadMyClan();
    } catch (e) {
      setErrorMessage(e.response?.data?.error || 'خطا در انتقال رهبری');
    } finally {
      setPendingTargetId(null);
    }
  }

  async function createClan(name, tag, description) {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      await clanApi.create(name.trim(), tag.trim(), description?.trim() || undefined);
      setSuccessMessage('کلن با موفقیت ساخته شد');
      setShowCreateModal(false);
      loadMyClan();
    } catch (e) {
      setErrorMessage(e.response?.data?.error || 'خطا در ساخت کلن');
    } finally {
      setIsLoading(false);
    }
  }

  const myRole = myClan?.myRole;
  // canManageMembers دقیقاً مثل اندروید فقط برای رهبره، نه معاون - این محدودیت
  // عمدیه (نگاه کن به ClanViewModel.canManageMembers).
  const isLeader = myRole === 'LEADER';
  const canManageMembers = isLeader;
  const myWeeklyScore = weeklyLeaderboard?.entries?.find((e) => e.clanId === myClan?.id);

  return (
    <div className="min-h-full px-5 pb-8">
      <div className="flex items-center gap-2 py-3">
        <button onClick={() => navigate(-1)} className="rounded-full p-2 text-light-200 hover:bg-white/5">
          ↩️
        </button>
        <span className="font-bold text-light-100">کلن</span>
      </div>

      {isLoading && !hasLoaded ? (
        <div className="flex justify-center py-16">
          <Spinner size={32} />
        </div>
      ) : myClan ? (
        <div>
          {/* Clan header */}
          <div className="gold-frame rounded-2xl p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#CD7F32]/20 text-2xl">
                🎖️
              </div>
              <div>
                <div className="text-lg font-bold text-light-100">
                  {myClan.name} <span className="text-light-300">[{myClan.tag}]</span>
                </div>
                <div className="text-sm text-light-300">
                  {clanDetails?.members?.length ?? 0}/{myClan.capacity} عضو · نقش تو: {CLAN_ROLES[myRole] || myRole}
                </div>
              </div>
            </div>
            {myClan.description && <div className="mt-3 text-sm text-light-300">{myClan.description}</div>}
            {myWeeklyScore && (
              <div className="mt-3 flex items-center gap-1.5 text-sm text-gold-300">
                🏆 رتبه‌ی هفتگی #{myWeeklyScore.rank} · {myWeeklyScore.score} امتیاز
              </div>
            )}
          </div>

          {/* Clan chat button */}
          <button
            onClick={() => navigate(`/chat/clan/${myClan.id}`)}
            className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-gold-500/15 bg-gold-500/10 px-4 py-3 text-gold-300"
          >
            <span>💬</span>
            چت کلن
          </button>

          {/* Members */}
          <div className="mt-5 text-lg font-semibold text-light-100">
            اعضا ({clanDetails?.members?.length ?? 0})
          </div>
          <div className="mt-2 flex flex-col gap-2">
            {clanDetails === null ? (
              <div className="flex justify-center py-8">
                <Spinner size={28} />
              </div>
            ) : (
              (clanDetails?.members || []).map((m) => (
                <ClanMemberRow
                  key={m.userId}
                  member={m}
                  isMe={m.userId === user?.id}
                  canManage={canManageMembers && m.userId !== user?.id}
                  isLeader={isLeader}
                  isPending={pendingTargetId === m.userId}
                  onKick={() => kickMember(m.userId)}
                  onPromote={() => setMemberRole(m.userId, 'DEPUTY')}
                  onDemote={() => setMemberRole(m.userId, 'MEMBER')}
                  onTransfer={() => transferLeadership(m.userId)}
                />
              ))
            )}
          </div>

          {errorMessage && <ErrorBanner message={errorMessage} className="mt-4" />}
          {successMessage && (
            <div className="mt-4 rounded-xl bg-accentgreen-500/15 px-3.5 py-2.5 text-sm text-accentgreen-400">
              {successMessage}
            </div>
          )}

          <button
            onClick={() => setShowLeaveConfirm(true)}
            disabled={isLoading}
            className="mt-6 w-full py-3 text-center text-sm font-semibold text-accentred-400"
          >
            خروج از کلن
          </button>
        </div>
      ) : (
        <div>
          <Button variant="primary" className="w-full py-3" onClick={() => setShowCreateModal(true)}>
            ساخت کلن جدید
          </Button>

          <div className="mt-5 flex gap-2">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && searchClans()}
              placeholder="جست‌وجوی کلن..."
              className="flex-1 rounded-xl border border-gold-500/20 bg-wine-800/40 px-3.5 py-2.5 text-light-100 outline-none focus:border-gold-500"
            />
            <button onClick={searchClans} className="rounded-xl bg-gold-sheen-soft px-4 text-dark-900">
              🔍
            </button>
          </div>

          <div className="mt-4 flex flex-col gap-2">
            {isSearching ? (
              <div className="flex justify-center py-8">
                <Spinner size={28} />
              </div>
            ) : searchResults.length === 0 ? (
              <EmptyState icon="🎖️" title="کلنی پیدا نشد" subtitle="یک کلن جدید بساز یا جست‌وجو کن" />
            ) : (
              searchResults.map((clan) => (
                <div key={clan.id} className="flex items-center justify-between rounded-2xl border border-gold-500/10 bg-wine-800/40 px-4 py-3">
                  <div>
                    <div className="text-light-100">
                      {clan.name} <span className="text-light-300">[{clan.tag}]</span>
                    </div>
                    <div className="text-xs text-light-300">{clan.memberCount ?? 0} عضو</div>
                  </div>
                  <button
                    onClick={() => joinClan(clan.id)}
                    disabled={pendingTargetId === clan.id || (clan.memberCount ?? 0) >= (clan.capacity ?? Infinity)}
                    className="rounded-lg bg-gold-sheen-soft px-3 py-1.5 text-sm font-semibold text-dark-900 disabled:opacity-50"
                  >
                    {pendingTargetId === clan.id ? (
                      <Spinner size={14} />
                    ) : (clan.memberCount ?? 0) >= (clan.capacity ?? Infinity) ? (
                      'پره'
                    ) : (
                      'پیوستن'
                    )}
                  </button>
                </div>
              ))
            )}
          </div>

          {errorMessage && <ErrorBanner message={errorMessage} className="mt-4" />}
          {successMessage && (
            <div className="mt-4 rounded-xl bg-accentgreen-500/15 px-3.5 py-2.5 text-sm text-accentgreen-400">
              {successMessage}
            </div>
          )}

          {/* لیدربرد هفتگی کلن‌ها - معادل بخش پایینی NoClanContent سمت اندروید */}
          {weeklyLeaderboard && weeklyLeaderboard.entries?.length > 0 && (
            <div className="mt-6">
              <div className="text-lg font-semibold text-light-100">لیدربرد هفتگی کلن‌ها</div>
              <div className="mt-2 flex flex-col gap-2">
                {weeklyLeaderboard.entries.map((entry) => (
                  <div
                    key={entry.clanId}
                    className="flex items-center gap-3 rounded-xl border border-gold-500/10 bg-wine-800/40 px-3.5 py-2.5"
                  >
                    <span className="w-9 text-center text-lg font-bold text-gold-300">#{entry.rank}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-light-100">{entry.name}</div>
                      <div className="text-xs text-light-300">[{entry.tag}]</div>
                    </div>
                    <div className="text-sm text-light-100">{entry.score} امتیاز</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <CreateClanModal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onCreate={createClan}
        isLoading={isLoading}
      />

      <Modal open={showLeaveConfirm} onClose={() => setShowLeaveConfirm(false)}>
        <div className="text-light-100">
          {isLeader
            ? 'چون رهبر کلن هستی، اگه عضو دیگه‌ای مونده باشه اول باید رهبری رو منتقل کنی'
            : 'مطمئنی می‌خوای از کلن خارج بشی؟'}
        </div>
        <div className="mt-5 flex gap-2">
          <button
            onClick={() => setShowLeaveConfirm(false)}
            className="flex-1 rounded-xl bg-white/5 py-2.5 text-light-200"
          >
            انصراف
          </button>
          <button onClick={leaveClan} className="flex-1 rounded-xl bg-accentred-500/15 py-2.5 text-accentred-400">
            خروج
          </button>
        </div>
      </Modal>
    </div>
  );
}

/** ردیف یک عضو کلن، با منوی مدیریت (ارتقا/تنزل/انتقال رهبری/اخراج) برای رهبر - معادل ClanMemberRow سمت اندروید. */
function ClanMemberRow({ member, isMe, canManage, isLeader, isPending, onKick, onPromote, onDemote, onTransfer }) {
  const [showMenu, setShowMenu] = useState(false);

  return (
    <div className="relative flex items-center justify-between rounded-xl border border-gold-500/10 bg-wine-800/40 px-3.5 py-2.5">
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-gold-400 to-gold-700 text-sm font-bold text-white">
          {(member.displayName || member.username || '؟').charAt(0).toUpperCase()}
        </div>
        <div>
          <span className="text-light-100">
            {member.displayName || member.username}
            {isMe && <span className="mr-1.5 text-xs text-light-300">(خودت)</span>}
          </span>
          <div className="text-xs text-light-300">
            {member.role === 'LEADER' && '👑 '}
            {CLAN_ROLES[member.role] || member.role}
          </div>
        </div>
      </div>

      {isPending ? (
        <Spinner size={16} />
      ) : canManage ? (
        <div className="relative">
          <button
            onClick={() => setShowMenu((v) => !v)}
            className="rounded-full p-1.5 text-light-300 hover:bg-white/5"
          >
            ⋮
          </button>
          {showMenu && (
            <>
              {/* بک‌دراپ نامرئی برای بستن منو با کلیک بیرون */}
              <div className="fixed inset-0 z-10" onClick={() => setShowMenu(false)} />
              <div className="absolute left-0 top-full z-20 mt-1 w-44 overflow-hidden rounded-xl border border-gold-500/20 bg-dark-800 py-1 text-right shadow-2xl">
                {member.role === 'MEMBER' && (
                  <MenuItem
                    label="ارتقا به معاون"
                    onClick={() => {
                      setShowMenu(false);
                      onPromote();
                    }}
                  />
                )}
                {member.role === 'DEPUTY' && (
                  <MenuItem
                    label="تنزل به عضو عادی"
                    onClick={() => {
                      setShowMenu(false);
                      onDemote();
                    }}
                  />
                )}
                {isLeader && (
                  <MenuItem
                    label="انتقال رهبری"
                    onClick={() => {
                      setShowMenu(false);
                      onTransfer();
                    }}
                  />
                )}
                <MenuItem
                  label="اخراج از کلن"
                  danger
                  onClick={() => {
                    setShowMenu(false);
                    onKick();
                  }}
                />
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function MenuItem({ label, onClick, danger = false }) {
  return (
    <button
      onClick={onClick}
      className={`block w-full px-4 py-2.5 text-sm hover:bg-white/5 ${danger ? 'text-accentred-400' : 'text-light-100'}`}
    >
      {label}
    </button>
  );
}

function CreateClanModal({ open, onClose, onCreate, isLoading }) {
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [description, setDescription] = useState('');

  return (
    <Modal open={open} onClose={onClose}>
      <div className="text-lg font-bold text-light-100">ساخت کلن جدید</div>
      <div className="mt-4 flex flex-col gap-3 text-right">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="نام کلن"
          className="rounded-xl border border-gold-500/20 bg-wine-800/40 px-3.5 py-2.5 text-light-100 outline-none focus:border-gold-500"
        />
        <input
          value={tag}
          onChange={(e) => setTag(e.target.value.toUpperCase().slice(0, 6))}
          placeholder="مخفف کلن (۲ تا ۶ حرف)"
          maxLength={6}
          className="rounded-xl border border-gold-500/20 bg-wine-800/40 px-3.5 py-2.5 text-light-100 outline-none focus:border-gold-500"
        />
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="توضیحات (اختیاری)"
          rows={2}
          className="rounded-xl border border-gold-500/20 bg-wine-800/40 px-3.5 py-2.5 text-light-100 outline-none focus:border-gold-500"
        />
      </div>
      <div className="mt-5 flex gap-2">
        <button onClick={onClose} className="flex-1 rounded-xl bg-white/5 py-2.5 text-light-200">
          انصراف
        </button>
        <button
          onClick={() => onCreate(name, tag, description)}
          disabled={isLoading || name.trim().length < 3 || tag.trim().length < 2}
          className="flex-1 rounded-xl bg-gold-sheen-soft py-2.5 font-semibold text-dark-900 disabled:opacity-50"
        >
          {isLoading ? <Spinner size={16} className="mx-auto" /> : 'ساخت'}
        </button>
      </div>
    </Modal>
  );
}