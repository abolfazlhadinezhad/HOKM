import { useEffect, useRef, useState } from 'react';
import { useGameChat } from '../chat/useGameChat';
import { ChatBubble, ChatComposer } from './chat/ChatUi';
import { Modal } from './Modal';

/**
 * دکمه‌ی شناور چت (با بج تعداد پیام نخونده) - معادل وب GameChatOverlay.kt
 * (که خودش GameChatFab + GameChatDialog رو در یک فایل داره). با کلیک، یک
 * دیالوگ چت باز می‌شه. هم در RoomPage (اتاق‌انتظار) و هم در GamePage
 * (حین بازی) استفاده می‌شه؛ هرکدوم خودشون useGameChat() جدا صدا می‌زنن -
 * نگاه کن به کامنت بالای useGameChat برای دلیل.
 */
export function GameChatFab({ className = '', size = 48 }) {
  const chat = useGameChat();
  const [isOpen, setIsOpen] = useState(false);

  function open() {
    setIsOpen(true);
    chat.onDialogOpened();
  }

  function close() {
    setIsOpen(false);
    chat.onDialogClosed();
  }

  return (
    <>
      <button
        onClick={open}
        style={{ width: size, height: size }}
        className={`relative flex items-center justify-center rounded-full bg-dark-800 text-blue-500 shadow-lg ${className}`}
        title="چت اتاق"
      >
        💬
        {chat.unreadCount > 0 && (
          <span className="absolute -top-1 -left-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-accentred-500 px-1 text-[11px] font-bold text-white">
            {chat.unreadCount > 9 ? '۹+' : chat.unreadCount}
          </span>
        )}
      </button>

      {isOpen && <GameChatDialog chat={chat} onClose={close} />}
    </>
  );
}

function GameChatDialog({ chat, onClose }) {
  const [input, setInput] = useState('');
  const listEndRef = useRef(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ block: 'end' });
  }, [chat.messages.length]);

  function handleSend() {
    if (!input.trim()) return;
    chat.sendMessage(input);
    setInput('');
  }

  return (
    <Modal open onClose={onClose}>
      <div className="flex h-[70vh] max-h-[460px] min-h-[320px] w-full flex-col overflow-hidden rounded-2xl bg-dark-800 text-right">
        <div className="flex items-center gap-2 px-4 py-3">
          <span className="text-blue-500">💬</span>
          <span className="flex-1 font-semibold text-light-100">چت اتاق</span>
          <button onClick={onClose} className="text-light-300 hover:text-light-100">
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3.5 py-2.5">
          {chat.messages.length === 0 ? (
            <div className="flex h-full items-center justify-center px-6 text-center text-sm text-light-300">
              هنوز پیامی نیست - اولین نفر باش
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {chat.messages.map((m, i) => (
                <ChatBubble key={`${m.seat}-${m.createdAt}-${i}`} message={m} />
              ))}
              <div ref={listEndRef} />
            </div>
          )}
        </div>

        {chat.errorMessage && (
          <div className="px-4 pb-1 text-center text-xs text-accentred-400">{chat.errorMessage}</div>
        )}

        <ChatComposer value={input} onChange={setInput} onSend={handleSend} disabled={chat.isSending} placeholder="پیام..." />
      </div>
    </Modal>
  );
}
