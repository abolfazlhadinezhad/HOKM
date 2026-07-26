import { useEffect, useState } from 'react';
import { useVoiceChat } from './useVoiceChat';

const WINDOW_LABELS = {
  LOBBY: 'ویس‌چت اتاق‌انتظار',
  BETWEEN_ROUNDS: 'ویس‌چت بین دو دست',
  MATCH_OVER: 'ویس‌چت پایان بازی',
};

function voiceWindowLabel(reason) {
  return WINDOW_LABELS[reason] || 'ویس‌چت';
}

/**
 * نوار ویس‌چت - معادل وب VoiceChatBar.kt سمت اندروید. فقط وقتی
 * state.windowOpen باشه چیزی نمایش می‌ده (با انیمیشن ورود/خروج نرم) - در
 * غیر این‌صورت کاملاً غایبه، چون سرور خودش تعیین می‌کنه ویس کِی مجازه.
 *
 * قابل استفاده در دو جا:
 *   - RoomPage: اتاق‌انتظار روم PRIVATE (reason = LOBBY)
 *   - GamePage: بین دو دور / پایان بازی (reason = BETWEEN_ROUNDS / MATCH_OVER)
 */
export function VoiceChatBar({ className = '' }) {
  const { state, joinVoice, leaveVoice, toggleMute } = useVoiceChat();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // یک تیک تاخیر برای این‌که transition ورود واقعاً انیمیت بشه.
    if (state.windowOpen) {
      const t = requestAnimationFrame(() => setMounted(true));
      return () => cancelAnimationFrame(t);
    }
    setMounted(false);
  }, [state.windowOpen]);

  if (!state.windowOpen) return null;

  function handleMicClick() {
    if (state.isJoined) {
      leaveVoice();
    } else {
      joinVoice();
    }
  }

  return (
    <div
      className={`flex items-center rounded-2xl bg-dark-800 px-3 py-2 transition-all duration-200 ${
        mounted ? 'translate-y-0 opacity-100' : '-translate-y-2 opacity-0'
      } ${className}`}
    >
      <VoiceMicButton
        isJoined={state.isJoined}
        isConnecting={state.isConnecting}
        isMuted={state.isSelfMuted}
        onMicClick={handleMicClick}
        onMuteClick={toggleMute}
      />

      <div className="mr-2.5 flex flex-col">
        <span className="text-sm font-medium text-light-200">{voiceWindowLabel(state.windowReason)}</span>
        {state.windowDurationMs != null && <VoiceCountdownText durationMs={state.windowDurationMs} />}
      </div>

      <div className="flex-1" />

      <VoiceParticipantAvatars participants={state.participants} />

      {state.errorMessage && <div className="mr-2 text-xs text-accentred-400">{state.errorMessage}</div>}
    </div>
  );
}

function VoiceMicButton({ isJoined, isConnecting, isMuted, onMicClick, onMuteClick }) {
  return (
    <button
      onClick={() => {
        // اگه از قبل عضو ویسیم، خودِ دکمه‌ی میکروفون میوت/آنمیوت می‌کنه (نه
        // خروج از کانال) - دقیقاً همون رفتار نسخه‌ی اندروید.
        if (isJoined) onMuteClick();
        else onMicClick();
      }}
      disabled={isConnecting}
      title={isJoined ? 'میوت/آنمیوت میکروفون' : 'پیوستن به ویس‌چت'}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition ${
        isJoined && !isMuted ? 'bg-accentgreen-400/15' : 'bg-dark-700'
      }`}
    >
      {isConnecting ? (
        <svg className="h-5 w-5 animate-spin text-light-300" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z" />
        </svg>
      ) : (
        <MicIcon muted={isJoined && isMuted} active={isJoined && !isMuted} />
      )}
    </button>
  );
}

function MicIcon({ muted, active }) {
  const color = active ? '#4ADE80' : muted ? undefined : '#94A3B8';
  if (muted) {
    return (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="#F87171" strokeWidth="2">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18" />
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M9 9v3a3 3 0 004.6 2.55M15 9.34V5a3 3 0 00-5.94-.6"
        />
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 11a5 5 0 01-1.09 3.12M12 19v3M8 22h8" />
      </svg>
    );
  }
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2">
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 11a7 7 0 0014 0M12 19v3M8 22h8" />
    </svg>
  );
}

function VoiceParticipantAvatars({ participants }) {
  if (!participants?.length) return null;

  return (
    <div className="flex -space-x-2 space-x-reverse">
      {participants.slice(0, 4).map((p) => (
        <div
          key={p.userId}
          className="flex h-7 w-7 items-center justify-center rounded-full bg-dark-700"
          style={{
            border: `2px solid ${p.speaking ? '#4ADE80' : 'transparent'}`,
          }}
        >
          {p.muted ? (
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="#F87171" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 9v3a3 3 0 004.6 2.55M15 9.34V5a3 3 0 00-5.94-.6" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 11a5 5 0 01-1.09 3.12" />
            </svg>
          ) : (
            <span className="text-[11px] text-light-200">{p.seat + 1}</span>
          )}
        </div>
      ))}
    </div>
  );
}

/** شمارش‌معکوس تقریبی محلی - فقط برای UI؛ منبع حقیقت واقعی voice:window_closed سرور است. */
function VoiceCountdownText({ durationMs }) {
  const [remainingMs, setRemainingMs] = useState(durationMs);

  useEffect(() => {
    setRemainingMs(durationMs);
    const tickMs = 200;
    const interval = setInterval(() => {
      setRemainingMs((prev) => Math.max(0, prev - tickMs));
    }, tickMs);
    return () => clearInterval(interval);
  }, [durationMs]);

  const seconds = Math.floor(remainingMs / 1000) + 1;
  return <span className="text-[11px] text-light-300">{seconds} ثانیه باقی‌مانده</span>;
}
