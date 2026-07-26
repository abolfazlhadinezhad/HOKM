import { useEffect, useRef, useState } from 'react';
import { socketManager, socketBus } from '../socket/socketManager';
import { voiceChatManager } from './VoiceChatManager';

const initialState = {
  windowOpen: false,
  windowReason: null,
  windowDurationMs: null,
  isJoined: false,
  isConnecting: false,
  isSelfMuted: false,
  participants: [],
  errorMessage: null,
};

/**
 * هوک مشترک منطق ویس‌چت - معادل وب VoiceChatViewModel.kt سمت اندروید. هم
 * RoomPage (پنجره‌ی LOBBY) و هم GamePage (پنجره‌های BETWEEN_ROUNDS/MATCH_OVER)
 * از همین یک هوک استفاده می‌کنن، چون رفتار (گوش‌دادن به socketBus، مدیریت
 * voiceChatManager، درخواست میکروفون) کاملاً یکیه - فقط UI اطرافش فرق داره.
 *
 * این هوک *خودش* هیچ‌وقت خودکار voice:join نمی‌زنه - همیشه با اکشن کاربر
 * (زدن دکمه‌ی میکروفون) شروع می‌شه؛ ورودی صوت بدون اجازه‌ی صریح کاربر فعال
 * نمی‌شه (مرورگر خودش هم پرامپت getUserMedia رو نشون می‌ده).
 */
export function useVoiceChat() {
  const [state, setState] = useState(initialState);

  // پرچم ساده‌ی (نه state) داخلی - برخلاف state.isJoined که فقط *بعد* از
  // برگشتن کامل نتیجه‌ی voiceJoin() ست می‌شه، این پرچم همون خط اول joinVoice()
  // (قبل از هر await ای) true می‌شه. علتش رفع یک race condition جدیه: بین
  // لحظه‌ای که voiceJoin() باعث می‌شه سرور به بقیه voice:peer_joined بفرسته
  // (یا حتی زودتر، وقتی connectToExistingParticipants خودش داره برای اعضای
  // موجود offer می‌فرسته و ممکنه فوراً answer برگرده) و لحظه‌ای که
  // state.isJoined واقعاً true می‌شد، هر voice:peer_joined یا voice:signal ای
  // که می‌رسید برای همیشه گم می‌شد. نتیجه‌ی عملی: توی room های چندنفره که چند
  // نفر تقریباً هم‌زمان وارد ویس می‌شن، بعضی PeerConnection ها برای همیشه در
  // حالت «منتظر پاسخ» می‌موندن و صدا بین اون دو نفر خاص هیچ‌وقت وصل نمی‌شد.
  const isJoiningOrJoinedRef = useRef(false);

  useEffect(() => {
    // پنجره‌ی ویس این room همین الان باز/بسته شد (سرور تعیین می‌کنه).
    const offWindow = socketBus.on('voice:window', (windowEvent) => {
      setState((prev) => {
        const wasOpen = prev.windowOpen;
        const isNowOpen = Boolean(windowEvent);

        const next = {
          ...prev,
          windowOpen: isNowOpen,
          windowReason: windowEvent?.reason ?? null,
          windowDurationMs: windowEvent?.durationMs ?? null,
        };

        // اگه پنجره بسته شد در حالی که ما عضو ویس بودیم، سمت کلاینت هم باید
        // خودمون رو «خارج‌شده» علامت بزنیم - سرور از قبل با voice:peer_left
        // به بقیه اطلاع داده، ولی سمت خودمون هم باید WebRTC رو پاک کنیم.
        if (wasOpen && !isNowOpen) {
          isJoiningOrJoinedRef.current = false;
          voiceChatManager.leaveAll();
          next.isJoined = false;
          next.isConnecting = false;
          next.participants = [];
        }

        return next;
      });
    });

    // لیست شرکت‌کنندگان کانال ویس به‌روز شد (join/leave/mute جدید).
    const offParticipants = socketBus.on('voice:participants', (participants) => {
      setState((prev) => ({ ...prev, participants: participants ?? [] }));
    });

    // یک peer جدید پیوست - اگه خودمون هم عضو ویس هستیم (یا همین الان داریم
    // join می‌شیم)، منتظر offer ازش می‌مونیم.
    const offPeerJoined = socketBus.on('voice:peer_joined', (data) => {
      if (isJoiningOrJoinedRef.current && data?.userId) {
        voiceChatManager.onPeerJoined(data.userId);
      }
    });

    // یک peer خارج شد - اتصال WebRTC مربوطه رو ببند.
    const offPeerLeft = socketBus.on('voice:peer_left', (userId) => {
      if (userId) voiceChatManager.onPeerLeft(userId);
    });

    // پیام سیگنالینگ WebRTC از یک peer دیگه. این مهم‌ترین جای وجود
    // isJoiningOrJoinedRef هست: درست همین‌جا بود که offer/answer اعضای
    // موجود، وسط خودِ connectToExistingParticipants (یعنی قبل از این‌که
    // isJoined ست بشه) می‌رسید و بی‌صدا دور ریخته می‌شد.
    const offSignal = socketBus.on('voice:signal', (data) => {
      if (isJoiningOrJoinedRef.current && data?.fromUserId && data?.signal) {
        voiceChatManager.onSignalReceived(data.fromUserId, data.signal);
      }
    });

    // نشانگر «در حال صحبت‌کردن» یک peer دیگه.
    const offSpeaking = socketBus.on('voice:speaking', ({ userId, speaking }) => {
      setState((prev) => ({
        ...prev,
        participants: prev.participants.map((p) => (p.userId === userId ? { ...p, speaking } : p)),
      }));
    });

    return () => {
      offWindow();
      offParticipants();
      offPeerJoined();
      offPeerLeft();
      offSignal();
      offSpeaking();
    };
  }, []);

  /**
   * کاربر دکمه‌ی میکروفون رو زد و می‌خواد وارد کانال ویس بشه. مجوز میکروفون
   * (getUserMedia) از داخل startLocalAudio خودِ مرورگر پرامپت می‌شه.
   */
  async function joinVoice() {
    if (state.isJoined || state.isConnecting) return;

    // باید همین‌جا (قبل از هر await ای) true بشه - نگاه کن به توضیح تعریف
    // isJoiningOrJoinedRef بالا برای دلیل.
    isJoiningOrJoinedRef.current = true;
    setState((prev) => ({ ...prev, isConnecting: true, errorMessage: null }));

    try {
      await voiceChatManager.startLocalAudio();
      const result = await socketManager.voiceJoin();
      await voiceChatManager.connectToExistingParticipants(result);
      setState((prev) => ({ ...prev, isJoined: true, isConnecting: false }));
    } catch (e) {
      isJoiningOrJoinedRef.current = false;
      voiceChatManager.leaveAll();
      const message =
        e?.name === 'NotAllowedError' || e?.name === 'PermissionDeniedError'
          ? 'دسترسی به میکروفون رد شد'
          : e?.message || 'اتصال به ویس‌چت ناموفق بود';
      setState((prev) => ({ ...prev, isConnecting: false, isJoined: false, errorMessage: message }));
    }
  }

  /** کاربر آگاهانه از کانال ویس خارج شد (بدون ترک room). */
  function leaveVoice() {
    if (!state.isJoined) return;
    isJoiningOrJoinedRef.current = false;
    socketManager.voiceLeave();
    voiceChatManager.leaveAll();
    setState((prev) => ({ ...prev, isJoined: false, isSelfMuted: false }));
  }

  /** دکمه‌ی میوت/آنمیوت میکروفون خودمون. */
  function toggleMute() {
    const newMuted = !state.isSelfMuted;
    voiceChatManager.setMicMuted(newMuted);
    socketManager.voiceMute(newMuted);
    setState((prev) => ({ ...prev, isSelfMuted: newMuted }));
  }

  function clearError() {
    setState((prev) => ({ ...prev, errorMessage: null }));
  }

  return { state, joinVoice, leaveVoice, toggleMute, clearError };
}
