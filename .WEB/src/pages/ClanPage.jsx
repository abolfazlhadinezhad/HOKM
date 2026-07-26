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

  useEffect(() => {
    loadMyClan();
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

  async function kickMember(targetUserId) {
    setPendingTargetId(targetUserId);
    try {
      await clanApi.kickMember(targetUserId);
      if (myClan) {
        const { data } = await clanApi.getDetails(myClan.id);
        setClanDetails(data);
      }
    } catch (e) {
      setErrorMessage(e.response?.data?.error || 'خطا در اخراج عضو');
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
  const isLeader = myRole === 'LEADER';

  return (
    <div className="min-h-full bg-gradient-to-b from-dark-900 to-dark-800 px-5 pb-8">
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
          <div className="rounded-2xl bg-white/[0.04] p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#CD7F32]/20 text-2xl">
                🎖️
              </div>
              <div>
                <div className="text-lg font-bold text-light-100">
                  {myClan.name} <span className="text-light-300">[{myClan.tag}]</span>
                </div>
                <div className="text-sm text-light-300">{CLAN_ROLES[myRole] || myRole}</div>
              </div>
            </div>
            {myClan.description && <div className="mt-3 text-sm text-light-300">{myClan.description}</div>}
          </div>

          {/* Clan chat button */}
          <button
            onClick={() => navigate(`/chat/clan/${myClan.id}`)}
            className="mt-3 flex w-full items-center gap-3 rounded-2xl bg-blue-500/10 px-4 py-3 text-blue-400"
          >
            <span>💬</span>
            چت کلن
          </button>

          {/* Members */}
          <div className="mt-5 text-lg font-semibold text-light-100">
            اعضا ({clanDetails?.members?.length ?? 0})
          </div>
          <div className="mt-2 flex flex-col gap-2">
            {(clanDetails?.members || []).map((m) => (
              <div key={m.userId} className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3.5 py-2.5">
                <div>
                  <span className="text-light-100">{m.displayName || m.username}</span>
                  <span className="mr-2 text-xs text-light-300">{CLAN_ROLES[m.role] || m.role}</span>
                </div>
                {isLeader && m.userId !== user?.id && (
                  <button
                    onClick={() => kickMember(m.userId)}
                    disabled={pendingTargetId === m.userId}
                    className="text-sm text-accentred-400"
                  >
                    {pendingTargetId === m.userId ? <Spinner size={14} /> : 'اخراج'}
                  </button>
                )}
              </div>
            ))}
          </div>

          <Button variant="danger" className="mt-6 w-full py-3" onClick={leaveClan} disabled={isLoading}>
            {isLeader ? 'انحلال کلن' : 'خروج از کلن'}
          </Button>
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
              className="flex-1 rounded-xl border border-white/15 bg-transparent px-3.5 py-2.5 text-light-100 outline-none focus:border-blue-500"
            />
            <button onClick={searchClans} className="rounded-xl bg-blue-600 px-4 text-white">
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
                <div key={clan.id} className="flex items-center justify-between rounded-2xl bg-white/[0.03] px-4 py-3">
                  <div>
                    <div className="text-light-100">
                      {clan.name} <span className="text-light-300">[{clan.tag}]</span>
                    </div>
                    <div className="text-xs text-light-300">{clan.memberCount ?? 0} عضو</div>
                  </div>
                  <button
                    onClick={() => joinClan(clan.id)}
                    disabled={pendingTargetId === clan.id}
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm text-white"
                  >
                    {pendingTargetId === clan.id ? <Spinner size={14} /> : 'پیوستن'}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {errorMessage && <ErrorBanner message={errorMessage} className="mt-4" />}
      {successMessage && (
        <div className="mt-4 rounded-xl bg-accentgreen-500/15 px-3.5 py-2.5 text-sm text-accentgreen-400">
          {successMessage}
        </div>
      )}

      <CreateClanModal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onCreate={createClan}
        isLoading={isLoading}
      />
    </div>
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
          className="rounded-xl border border-white/15 bg-transparent px-3.5 py-2.5 text-light-100 outline-none focus:border-blue-500"
        />
        <input
          value={tag}
          onChange={(e) => setTag(e.target.value.toUpperCase())}
          placeholder="تگ کلن (مثلاً HKM)"
          maxLength={5}
          className="rounded-xl border border-white/15 bg-transparent px-3.5 py-2.5 text-light-100 outline-none focus:border-blue-500"
        />
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="توضیحات (اختیاری)"
          rows={2}
          className="rounded-xl border border-white/15 bg-transparent px-3.5 py-2.5 text-light-100 outline-none focus:border-blue-500"
        />
      </div>
      <div className="mt-5 flex gap-2">
        <button onClick={onClose} className="flex-1 rounded-xl bg-white/5 py-2.5 text-light-200">
          انصراف
        </button>
        <button
          onClick={() => onCreate(name, tag, description)}
          disabled={isLoading || !name.trim() || !tag.trim()}
          className="flex-1 rounded-xl bg-blue-600 py-2.5 text-white disabled:opacity-50"
        >
          {isLoading ? <Spinner size={16} className="mx-auto" /> : 'ساخت'}
        </button>
      </div>
    </Modal>
  );
}
