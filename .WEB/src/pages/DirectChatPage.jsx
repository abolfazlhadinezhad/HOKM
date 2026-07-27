import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { chatApi } from '../api/chat';
import { socketManager } from '../socket/socketManager';
import { useSocketEvent } from '../hooks/useSocketEvent';
import { useAuthStore } from '../store/authStore';
import { ChatBubble, ChatComposer } from '../components/chat/ChatUi';
import { Spinner, ErrorBanner } from '../components/ui';

export default function DirectChatPage() {
  const { userId } = useParams();
  const [searchParams] = useSearchParams();
  const displayName = searchParams.get('name') || 'کاربر';
  const navigate = useNavigate();
  const { user } = useAuthStore();

  const [messages, setMessages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [draft, setDraft] = useState('');
  const scrollRef = useRef(null);

  useEffect(() => {
    socketManager.connect();
    setIsLoading(true);
    chatApi
      .getDirectHistory(userId)
      .then(({ data }) => setMessages(normalizeHistory(data, user?.id, displayName)))
      .catch((e) => setErrorMessage(e.response?.data?.error || 'خطا در دریافت تاریخچه‌ی چت'))
      .finally(() => setIsLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  useSocketEvent(
    'chat:direct_message',
    (incoming) => {
      if (incoming.senderId !== userId) return;
      setMessages((prev) => {
        if (prev.some((m) => m.id === incoming.id)) return prev;
        return [
          ...prev,
          {
            id: incoming.id,
            senderId: incoming.senderId,
            body: incoming.body,
            createdAt: incoming.createdAt,
            isMine: false,
            senderDisplayName: displayName,
          },
        ];
      });
    },
    [userId, displayName],
  );

  async function sendMessage() {
    const trimmed = draft.trim();
    if (!trimmed || isSending) return;
    setIsSending(true);
    setErrorMessage(null);
    setDraft('');
    try {
      await socketManager.sendDirectMessage(userId, trimmed);
      setMessages((prev) => [
        ...prev,
        {
          id: `local-${crypto.randomUUID()}`,
          senderId: user?.id,
          body: trimmed,
          createdAt: new Date().toISOString(),
          isMine: true,
        },
      ]);
    } catch (e) {
      setErrorMessage(e.message || 'خطا در ارسال پیام');
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="felt-bg flex h-screen flex-col">
      <div className="flex items-center gap-2 border-b border-gold-500/[0.14] bg-dark-850/60 px-3 py-3">
        <button onClick={() => navigate(-1)} className="rounded-full p-2 text-light-200 hover:bg-white/5">
          ↩️
        </button>
        <span className="font-semibold text-light-100">{displayName}</span>
      </div>

      <div ref={scrollRef} className="flex-1 space-y-2 overflow-y-auto px-3 py-3">
        {isLoading ? (
          <div className="flex justify-center py-8">
            <Spinner size={28} />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-light-300">
            هنوز پیامی رد و بدل نشده
          </div>
        ) : (
          messages.map((m) => <ChatBubble key={m.id} message={m} />)
        )}
        {errorMessage && <ErrorBanner message={errorMessage} />}
      </div>

      <ChatComposer value={draft} onChange={setDraft} onSend={sendMessage} disabled={isSending} />
    </div>
  );
}

function normalizeHistory(data, myUserId, otherDisplayName) {
  const list = data.messages || data || [];
  return list.map((m) => ({
    id: m.id,
    senderId: m.senderId,
    body: m.body,
    createdAt: m.createdAt,
    isMine: m.senderId === myUserId,
    senderDisplayName: m.senderId === myUserId ? undefined : otherDisplayName,
  }));
}