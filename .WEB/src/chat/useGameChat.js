import { useRef, useState } from 'react';
import { socketManager } from '../socket/socketManager';
import { useSocketEvent } from '../hooks/useSocketEvent';
import { useAuthStore } from '../store/authStore';

/**
 * هوک چت داخل یک room (چه در اتاق‌انتظار، چه در حال بازی) - معادل وب
 * GameChatViewModel.kt. رویداد سوکت chat:game_send/chat:game_message (نگاه
 * کن به chat.service.js#sendGameMessage).
 *
 * برخلاف چت خصوصی/کلن هیچ تاریخچه‌ای از REST نمی‌آد (پیام‌ها ephemeral و فقط
 * در Redis سمت سرورن؛ بک‌اند یک getGameChatHistory داره ولی به هیچ route/
 * رویدادی وصل نشده) - پس این هوک فقط پیام‌هایی که از لحظه‌ی mount شدن به بعد
 * real-time می‌رسن رو نگه می‌داره. هر صفحه (RoomPage/GamePage) این هوک رو
 * جدا صدا می‌زنه - دقیقاً مثل اندروید که هر Composable خودش یک instance
 * جدا می‌گیره - پس با رفتن از اتاق‌انتظار به صفحه‌ی بازی، تاریخچه‌ی چت پاک
 * می‌شه (خودِ سرور هم تاریخچه‌ی قابل‌بازیابی نگه نمی‌داره).
 */
export function useGameChat() {
  const currentUserId = useAuthStore((s) => s.user?.id);
  const [messages, setMessages] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  // پرچم ساده (نه state) برای این‌که آیا دیالوگ چت الان بازه - وقتی بازه
  // پیام‌های جدید نباید unreadCount رو زیاد کنن. با ref نگه‌داشته می‌شه (نه
  // state) چون فقط داخل callback رویداد سوکت خونده می‌شه و نیازی به
  // re-render جدا نداره.
  const dialogOpenRef = useRef(false);

  useSocketEvent(
    'chat:game_message',
    (data) => {
      if (!data) return;
      const message = {
        seat: data.seat,
        userId: data.userId,
        senderDisplayName: data.displayName || `بازیکن ${(data.seat ?? 0) + 1}`,
        body: data.body,
        createdAt: data.createdAt,
        isMine: Boolean(data.userId) && data.userId === currentUserId,
      };
      setMessages((prev) => [...prev, message]);
      if (!dialogOpenRef.current) setUnreadCount((c) => c + 1);
    },
    [currentUserId],
  );

  function onDialogOpened() {
    dialogOpenRef.current = true;
    setUnreadCount(0);
  }

  function onDialogClosed() {
    dialogOpenRef.current = false;
  }

  async function sendMessage(body) {
    const trimmed = body.trim();
    if (!trimmed || isSending) return;
    setIsSending(true);
    setErrorMessage(null);
    try {
      await socketManager.sendGameChatMessage(trimmed);
      // نیازی به echo محلی نیست - بک‌اند broadcast این پیام رو به همه‌ی
      // سوکت‌های room از جمله خودِ فرستنده می‌فرسته.
    } catch (e) {
      setErrorMessage(e.message || 'خطا در ارسال پیام');
    } finally {
      setIsSending(false);
    }
  }

  return { messages, unreadCount, isSending, errorMessage, onDialogOpened, onDialogClosed, sendMessage };
}
