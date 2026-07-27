import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { friendApi } from '../api/friend';
import { socketManager } from '../socket/socketManager';
import { useSocketEvent } from '../hooks/useSocketEvent';
import { Spinner, EmptyState, ErrorBanner } from '../components/ui';

export default function FriendsPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('FRIENDS');
  const [friends, setFriends] = useState([]);
  const [incoming, setIncoming] = useState([]);
  const [outgoing, setOutgoing] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [pendingId, setPendingId] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const searchDebounceRef = useRef(null);

  useEffect(() => {
    socketManager.connect();
    loadFriends();
    loadIncoming();
    loadOutgoing();
  }, []);

  useEffect(() => {
    if (!successMessage && !errorMessage) return;
    const t = setTimeout(() => {
      setSuccessMessage(null);
      setErrorMessage(null);
    }, 3000);
    return () => clearTimeout(t);
  }, [successMessage, errorMessage]);

  useSocketEvent('friend:request_received', () => loadIncoming(), []);
  useSocketEvent(
    'friend:response',
    (event) => {
      setSuccessMessage(event.accepted ? 'درخواست دوستی‌ت قبول شد' : 'درخواست دوستی‌ت رد شد');
      loadOutgoing();
      if (event.accepted) loadFriends();
    },
    [],
  );
  useSocketEvent(
    'friend:new_friend',
    () => {
      setSuccessMessage('یک دوست جدید اضافه شد');
      loadFriends();
      loadOutgoing();
    },
    [],
  );

  function loadFriends() {
    setIsLoading(true);
    friendApi
      .listFriends()
      .then(({ data }) => setFriends(data.friends || data || []))
      .catch((e) => setErrorMessage(e.response?.data?.error || 'خطا در دریافت لیست دوستان'))
      .finally(() => setIsLoading(false));
  }
  function loadIncoming() {
    friendApi
      .listIncoming()
      .then(({ data }) => setIncoming(data.requests || data || []))
      .catch((e) => setErrorMessage(e.response?.data?.error || 'خطا در دریافت درخواست‌های دریافتی'));
  }
  function loadOutgoing() {
    friendApi
      .listOutgoing()
      .then(({ data }) => setOutgoing(data.requests || data || []))
      .catch((e) => setErrorMessage(e.response?.data?.error || 'خطا در دریافت درخواست‌های ارسالی'));
  }

  function onSearchChange(value) {
    setSearchQuery(value);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);

    const trimmed = value.trim();
    if (!trimmed) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    searchDebounceRef.current = setTimeout(() => {
      friendApi
        .searchUsers(trimmed)
        .then(({ data }) => setSearchResults(data.users || []))
        .catch((e) => setErrorMessage(e.response?.data?.error || 'خطا در جست‌وجوی کاربر'))
        .finally(() => setIsSearching(false));
    }, 400);
  }

  async function sendRequestTo(targetUser) {
    setPendingId(targetUser.userId);
    setErrorMessage(null);
    try {
      await friendApi.sendRequest(targetUser.userId);
      setSuccessMessage(`درخواست دوستی برای ${targetUser.displayName || targetUser.username} ارسال شد`);
      setSearchResults((prev) =>
        prev.map((u) => (u.userId === targetUser.userId ? { ...u, relationship: 'REQUEST_SENT' } : u)),
      );
      loadOutgoing();
    } catch (e) {
      setErrorMessage(e.response?.data?.error || 'خطا در ارسال درخواست دوستی');
    } finally {
      setPendingId(null);
    }
  }

  async function acceptRequest(id) {
    setPendingId(id);
    try {
      await friendApi.acceptRequest(id);
      loadIncoming();
      loadFriends();
    } catch (e) {
      setErrorMessage(e.response?.data?.error || 'خطا در قبول درخواست');
    } finally {
      setPendingId(null);
    }
  }
  async function declineRequest(id) {
    setPendingId(id);
    try {
      await friendApi.declineRequest(id);
      loadIncoming();
    } catch (e) {
      setErrorMessage(e.response?.data?.error || 'خطا در رد درخواست');
    } finally {
      setPendingId(null);
    }
  }
  async function cancelRequest(id) {
    setPendingId(id);
    try {
      await friendApi.cancelRequest(id);
      loadOutgoing();
    } catch (e) {
      setErrorMessage(e.response?.data?.error || 'خطا در لغو درخواست');
    } finally {
      setPendingId(null);
    }
  }
  async function removeFriend(userId) {
    setPendingId(userId);
    try {
      await friendApi.removeFriend(userId);
      loadFriends();
    } catch (e) {
      setErrorMessage(e.response?.data?.error || 'خطا در حذف دوست');
    } finally {
      setPendingId(null);
    }
  }
  async function blockFriend(userId) {
    setPendingId(userId);
    try {
      await friendApi.blockUser(userId);
      setSuccessMessage('کاربر بلاک شد');
      loadFriends();
    } catch (e) {
      setErrorMessage(e.response?.data?.error || 'خطا در بلاک کردن کاربر');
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
        <span className="text-gold-gradient font-bold">دوستان</span>
      </div>

      {/* Search by username */}
      <div className="relative">
        <input
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="جست‌وجو با نام کاربری (مثلاً player_244140)"
          className="w-full rounded-xl border border-gold-500/20 bg-wine-800/40 px-3.5 py-2.5 text-light-100 outline-none focus:border-gold-500"
        />
        {isSearching && (
          <div className="absolute left-3 top-1/2 -translate-y-1/2">
            <Spinner size={16} />
          </div>
        )}
      </div>

      {searchQuery.trim() && (
        <div className="mt-2 flex flex-col gap-2">
          {!isSearching && searchResults.length === 0 ? (
            <div className="px-1 py-2 text-sm text-light-300">کاربری با این نام پیدا نشد</div>
          ) : (
            searchResults.map((u) => (
              <div key={u.userId} className="flex items-center justify-between rounded-2xl border border-gold-500/10 bg-wine-800/40 px-4 py-3">
                <div>
                  <div className="text-light-100">{u.displayName || u.username}</div>
                  <div className="text-xs text-light-300">{u.username}</div>
                </div>
                <SearchResultAction
                  user={u}
                  isPending={pendingId === u.userId}
                  onSend={() => sendRequestTo(u)}
                  onAccept={() => acceptRequest(u.incomingRequestId)}
                />
              </div>
            ))
          )}
        </div>
      )}

      {/* Tabs */}
      <div className="mt-4 flex gap-1 rounded-2xl border border-gold-500/10 bg-wine-800/60 p-1">
        <FTab label="دوستان" count={friends.length} selected={tab === 'FRIENDS'} onClick={() => setTab('FRIENDS')} />
        <FTab
          label="درخواست‌ها"
          count={incoming.length}
          selected={tab === 'REQUESTS'}
          onClick={() => setTab('REQUESTS')}
        />
      </div>

      <div className="mt-4 flex flex-col gap-2">
        {tab === 'FRIENDS' ? (
          isLoading && friends.length === 0 ? (
            <div className="flex justify-center py-8">
              <Spinner size={28} />
            </div>
          ) : friends.length === 0 ? (
            <EmptyState icon="👥" title="هنوز دوستی اضافه نکردی" />
          ) : (
            friends.map((f) => (
              <div key={f.userId} className="flex items-center justify-between rounded-2xl border border-gold-500/10 bg-wine-800/40 px-4 py-3">
                <span className="text-light-100">{f.displayName || f.username}</span>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => navigate(`/chat/direct/${f.userId}?name=${encodeURIComponent(f.displayName || f.username)}`)}
                    disabled={pendingId === f.userId}
                    title="چت"
                    className="text-gold-400 disabled:opacity-50"
                  >
                    💬
                  </button>
                  <button
                    onClick={() => removeFriend(f.userId)}
                    disabled={pendingId === f.userId}
                    className="text-sm text-accentred-400"
                  >
                    {pendingId === f.userId ? <Spinner size={14} /> : 'حذف'}
                  </button>
                  <button
                    onClick={() => blockFriend(f.userId)}
                    disabled={pendingId === f.userId}
                    title="بلاک"
                    className="text-sm text-accentred-400"
                  >
                    🚫
                  </button>
                </div>
              </div>
            ))
          )
        ) : (
          <>
            {incoming.length === 0 && outgoing.length === 0 ? (
              <EmptyState icon="📨" title="درخواستی نداری" />
            ) : (
              <>
                {incoming.map((r) => (
                  <div key={r.requestId} className="flex items-center justify-between rounded-2xl border border-gold-500/10 bg-wine-800/40 px-4 py-3">
                    <span className="text-light-100">{r.displayName || r.username}</span>
                    <div className="flex gap-2">
                      <button
                        onClick={() => acceptRequest(r.requestId)}
                        disabled={pendingId === r.requestId}
                        className="rounded-lg bg-accentgreen-500 px-3 py-1.5 text-sm text-white"
                      >
                        {pendingId === r.requestId ? <Spinner size={14} /> : 'قبول'}
                      </button>
                      <button
                        onClick={() => declineRequest(r.requestId)}
                        disabled={pendingId === r.requestId}
                        className="rounded-lg bg-white/10 px-3 py-1.5 text-sm text-light-200"
                      >
                        رد
                      </button>
                    </div>
                  </div>
                ))}
                {outgoing.map((r) => (
                  <div key={r.requestId} className="flex items-center justify-between rounded-2xl border border-gold-500/10 bg-wine-800/40 px-4 py-3">
                    <span className="text-light-300">{r.displayName || r.username} (ارسال‌شده)</span>
                    <button
                      onClick={() => cancelRequest(r.requestId)}
                      disabled={pendingId === r.requestId}
                      className="text-sm text-accentred-400"
                    >
                      {pendingId === r.requestId ? <Spinner size={14} /> : 'لغو'}
                    </button>
                  </div>
                ))}
              </>
            )}
          </>
        )}
        {errorMessage && <ErrorBanner message={errorMessage} />}
        {successMessage && (
          <div className="rounded-xl bg-accentgreen-500/15 px-3.5 py-2.5 text-sm text-accentgreen-400">
            {successMessage}
          </div>
        )}
      </div>
    </div>
  );
}

function SearchResultAction({ user, isPending, onSend, onAccept }) {
  if (isPending) {
    return <Spinner size={16} />;
  }
  switch (user.relationship) {
    case 'FRIENDS':
      return <span className="text-sm text-light-300">دوست هستید</span>;
    case 'REQUEST_SENT':
      return <span className="text-sm text-light-300">در انتظار پاسخ</span>;
    case 'REQUEST_RECEIVED':
      return (
        <button onClick={onAccept} className="rounded-lg bg-accentgreen-500 px-3 py-1.5 text-sm text-white">
          قبول درخواست
        </button>
      );
    default:
      return (
        <button onClick={onSend} className="rounded-xl bg-gold-sheen-soft px-3.5 py-1.5 text-sm font-semibold text-dark-900">
          ➕ افزودن
        </button>
      );
  }
}

function FTab({ label, count, selected, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 rounded-xl py-2.5 text-sm font-semibold transition ${
        selected ? 'bg-gold-sheen-soft text-dark-900' : 'text-light-300'
      }`}
    >
      {label} {count > 0 && `(${count})`}
    </button>
  );
}