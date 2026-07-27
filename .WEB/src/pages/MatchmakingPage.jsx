import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { socketManager } from '../socket/socketManager';
import { useSocketEvent } from '../hooks/useSocketEvent';
import { useRoomStore } from '../store/roomStore';
import { Spinner } from '../components/ui';
import { QUEUE_TYPES } from '../utils/domain';

export default function MatchmakingPage() {
  const { queueType } = useParams();
  const navigate = useNavigate();
  const [status, setStatus] = useState(null);
  const [uiState, setUiState] = useState('SEARCHING'); // SEARCHING | ERROR
  const [errorMessage, setErrorMessage] = useState(null);
  const pollingRef = useRef(null);
  // مثل navigatingToGameRef در RoomPage.jsx - وقتی داریم به‌خاطر پیدا شدن
  // مسابقه به /room/:roomId می‌ریم، نباید همزمان از صف خارج بشیم.
  const navigatingToRoomRef = useRef(false);
  // مثل pendingLeaveTimerRef در RoomPage.jsx - جلوی leave+rejoin تکراری
  // به‌خاطر mount→cleanup→mount دوباره‌ی React.StrictMode رو می‌گیره.
  const pendingLeaveTimerRef = useRef(null);

  const roomMode = queueType === 'RANKED' ? 'MATCHMAKING_RANKED' : 'MATCHMAKING_CASUAL';

  useEffect(() => {
    if (pendingLeaveTimerRef.current) {
      clearTimeout(pendingLeaveTimerRef.current);
      pendingLeaveTimerRef.current = null;
    }

    setUiState('SEARCHING');
    socketManager.connect();
    socketManager
      .joinMatchmakingQueue(queueType)
      .then(() => startPolling())
      .catch((e) => {
        setUiState('ERROR');
        setErrorMessage(e.message || 'خطا در پیوستن به صف');
      });

    return () => {
      stopPolling();
      if (navigatingToRoomRef.current) return;
      pendingLeaveTimerRef.current = setTimeout(() => {
        pendingLeaveTimerRef.current = null;
        socketManager.leaveMatchmakingQueue(queueType);
      }, 0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueType]);

  function startPolling() {
    stopPolling();
    pollingRef.current = setInterval(async () => {
      try {
        const s = await socketManager.fetchQueueStatus(queueType);
        setStatus(s);
      } catch {
        // ignore transient poll errors
      }
    }, 1500);
  }

  function stopPolling() {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  }

  useSocketEvent(
    'matchmaking:match_found',
    () => {
      stopPolling();
      const roomId = useRoomStore.getState().roomState?.roomId;
      if (roomId) {
        navigatingToRoomRef.current = true;
        navigate(`/room/${roomId}?mode=${roomMode}`, { replace: true });
      }
    },
    [roomMode],
  );

  useSocketEvent(
    'room:state',
    (state) => {
      if (state && uiState === 'SEARCHING') {
        stopPolling();
        navigatingToRoomRef.current = true;
        navigate(`/room/${state.roomId}?mode=${roomMode}`, { replace: true });
      }
    },
    [uiState, roomMode],
  );

  useSocketEvent(
    'error',
    (message) => {
      if (uiState === 'SEARCHING') {
        stopPolling();
        setUiState('ERROR');
        setErrorMessage(message);
      }
    },
    [uiState],
  );

  function cancelSearch() {
    stopPolling();
    socketManager.leaveMatchmakingQueue(queueType);
    navigate(-1);
  }

  return (
    <div className="felt-bg flex h-screen flex-col items-center justify-center px-6 text-center">
      {uiState === 'SEARCHING' ? (
        <>
          <div className="relative flex h-28 w-28 items-center justify-center">
            <div className="absolute inset-0 animate-ping rounded-full bg-gold-500/20" />
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-gold-sheen-soft text-3xl">🔍</div>
          </div>
          <div className="mt-8 text-xl font-bold text-light-100">
            در حال جست‌وجوی {QUEUE_TYPES[queueType] || queueType}...
          </div>
          <div className="mt-2 text-sm text-light-300">
            {status?.waitSeconds != null ? `${status.waitSeconds} ثانیه در انتظار` : 'چند لحظه صبر کن'}
          </div>
          {status?.position != null && status?.totalQueued != null && (
            <div className="mt-1 text-sm text-light-400">
              موقعیت {status.position} از {status.totalQueued}
            </div>
          )}
          <Spinner size={28} className="mt-8" />
          <button onClick={cancelSearch} className="mt-10 text-sm text-accentred-400">
            لغو جست‌وجو
          </button>
        </>
      ) : (
        <>
          <div className="text-4xl">⚠️</div>
          <div className="mt-4 font-semibold text-light-100">{errorMessage}</div>
          <button onClick={() => navigate(-1)} className="mt-6 text-sm text-gold-400">
            بازگشت
          </button>
        </>
      )}
    </div>
  );
}