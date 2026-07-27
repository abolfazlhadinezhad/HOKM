import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { chatApi } from '../api/chat';
import { clanApi } from '../api/clan';
import { socketManager } from '../socket/socketManager';
import { useSocketEvent } from '../hooks/useSocketEvent';
import { useAuthStore } from '../store/authStore';
import { ChatBubble, ChatComposer } from '../components/chat/ChatUi';
import { Spinner, ErrorBanner } from '../components/ui';

export default function ClanChatPage() {
  const { clanId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuthStore();

  const [messages, setMessages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [draft, setDraft] = useState('');
  const [clanName, setClanName] = useState('کلن');
  const memberNamesRef = useRef({});
  const scrollRef = useRef(null);

  useEffect(() => {
    socketManager.connect();
    setIsLoading(true);
    setErrorMessage(null);

    clanApi
      .getDetails(clanId)
      .then(({ data: details }) => {
        setClanName(details.name || 'کلن');
        const map = {};
        (details.members || []).forEach((m) => (map[m.userId] = m.displayName || m.username));
        memberNamesRef.current = map;
        return chatApi.getClanHistory(clanId);
      })
      .then(({ data }) => {
        const list = data.messages || data || [];
        setMessages(
          list.map((m) => ({
            id: m.id,
            senderId: m.senderId,
            body: m.body,
            createdAt: m.createdAt,
            isMine: m.senderId === user?.id,
            senderDisplayName: memberNamesRef.current[m.senderId],
          })),
        );
      })
      .catch((e) => setErrorMessage(e.response?.data?.error || 'خطا در دریافت چت کلن'))
      .finally(() => setIsLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clanId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  useSocketEvent(
    'chat:clan_message',
    (incoming) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === incoming.id)) return prev;
        return [
          ...prev,
          {
            id: incoming.id,
            senderId: incoming.senderId,
            body: incoming.body,
            createdAt: incoming.createdAt,
            isMine: incoming.senderId === user?.id,
            senderDisplayName: memberNamesRef.current[incoming.senderId],
          },
        ];
      });
    },
    [user?.id],
  );

  async function sendMessage() {
    const trimmed = draft.trim();
    if (!trimmed || isSending) return;
    setIsSending(true);
    setErrorMessage(null);
    setDraft('');
    try {
      await socketManager.sendClanMessage(trimmed);
      // نیازی به echo محلی نیست - broadcast کلن شامل خودمون هم می‌شه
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
        <span className="font-semibold text-light-100">چت {clanName}</span>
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