import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { chatApi } from '../api/chat';
import { socketManager } from '../socket/socketManager';
import { useSocketEvent } from '../hooks/useSocketEvent';
import { Spinner, EmptyState, ErrorBanner, Avatar } from '../components/ui';

export default function DirectMessagesPage() {
  const navigate = useNavigate();
  const [conversations, setConversations] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  useEffect(() => {
    socketManager.connect();
    loadConversations();
  }, []);

  useSocketEvent('chat:direct_message', () => loadConversations(), []);

  function loadConversations() {
    setIsLoading(true);
    setErrorMessage(null);
    chatApi
      .listRecentConversations()
      .then(({ data }) => setConversations(data.conversations || data || []))
      .catch((e) => setErrorMessage(e.response?.data?.error || 'خطا در دریافت لیست پیام‌ها'))
      .finally(() => setIsLoading(false));
  }

  return (
    <div className="min-h-full bg-gradient-to-b from-dark-900 to-dark-800 px-5 pb-8">
      <div className="flex items-center gap-2 py-3">
        <button onClick={() => navigate(-1)} className="rounded-full p-2 text-light-200 hover:bg-white/5">
          ↩️
        </button>
        <span className="font-bold text-light-100">پیام‌ها</span>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner size={32} />
        </div>
      ) : conversations.length === 0 ? (
        <EmptyState icon="💬" title="هنوز مکالمه‌ای نداری" subtitle="از تب دوستان یک نفر رو پیدا کن" />
      ) : (
        <div className="flex flex-col gap-1">
          {conversations.map((c) => (
            <button
              key={c.userId}
              onClick={() => navigate(`/chat/direct/${c.userId}?name=${encodeURIComponent(c.displayName || c.username)}`)}
              className="flex items-center gap-3 rounded-2xl px-3 py-3 text-right hover:bg-white/[0.04]"
            >
              <Avatar username={c.displayName || c.username} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-light-100">{c.displayName || c.username}</div>
                <div className="truncate text-sm text-light-300">{c.lastMessage || ''}</div>
              </div>
            </button>
          ))}
        </div>
      )}
      {errorMessage && <ErrorBanner message={errorMessage} className="mt-4" />}
    </div>
  );
}
