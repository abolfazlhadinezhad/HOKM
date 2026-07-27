import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useRoomStore } from '../store/roomStore';
import { socketManager } from '../socket/socketManager';
import { friendApi } from '../api/friend';
import { Button, Spinner, EmptyState } from '../components/ui';
import { Modal } from '../components/Modal';
import { VoiceChatBar } from '../voice/VoiceChatBar';
import { GameChatFab } from '../components/GameChatFab';

export default function RoomPage() {
  const { roomId } = useParams();
  const [searchParams] = useSearchParams();
  const mode = searchParams.get('mode') || 'CASUAL';
  const navigate = useNavigate();
  const { roomState, gameStarted } = useRoomStore();

  const isAiRoom = mode === 'AI';
  const isMatchmakingRoom = mode === 'MATCHMAKING_CASUAL' || mode === 'MATCHMAKING_RANKED';
  const skipsLobby = isAiRoom || isMatchmakingRoom;

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [justCopied, setJustCopied] = useState(false);
  const [showInviteDialog, setShowInviteDialog] = useState(false);
  // React.StrictMode (توسعه) هر افکت رو mount → cleanup → mount دوباره، همه
  // synchronous و توی همون tick اجرا می‌کنه. اگه didAutoStart یک useState بود،
  // mount دوم با state تازه (didAutoStart=false) دوباره اجرا می‌شد و یک
  // game:start دومِ واقعی به سرور می‌فرستاد - سرور چون بازی از mount اول از
  // قبل IN_PROGRESS شده بود خطای «این room از قبل شروع شده» برمی‌گردوند (که
  // به‌صورت toast قرمز دیده می‌شد) درست همون لحظه‌ای که game:started اول هم
  // می‌رسید و به صفحه‌ی بازی navigate می‌کرد. یک ref بین mount/remount های
  // StrictMode مشترک می‌مونه، پس اینجا جلوی ارسال دوباره‌ی game:start رو می‌گیره.
  const didAutoStartRef = useRef(false);
  // با useState/useRoomStore وضعیتِ gameStarted رو می‌خونیم، ولی چون navigate
  // به /game/:roomId خودش باعث unmount این کامپوننت می‌شه، ریسک این هست که
  // cleanup effect پایین (خط ~44) قبل از این‌که مطمئن باشیم دیگه هرگز leaveRoom
  // صدا زده نمی‌شه اجرا بشه. یک ref که همون لحظه‌ی navigate بلافاصله (sync) ست
  // می‌شه، این race رو کاملاً می‌بنده - برخلاف خوندن state از استور که تئوریاً
  // می‌تونه با یک broadcastRoomState دیرهنگام از سرور بازنویسی/ری‌است بشه.
  const navigatingToGameRef = useRef(false);
  // React.StrictMode (توسعه) هر افکت رو mount → cleanup → mount دوباره اجرا
  // می‌کنه - همه‌شون synchronous و توی همون tick. بدون این ref، cleanup پایین
  // بی‌قید-وشرط leaveRoom() واقعی رو صدا می‌زد: سمت سرور صندلی‌مون خالی/با
  // ربات پر می‌شد (تو room های AI که همه‌ی صندلی‌ها ربات‌ان، یعنی میزبانیِ
  // seat 0 به یک ربات منتقل می‌شد) و mount دوباره فقط با یک seat غیرِمیزبان
  // rejoin می‌کرد - دقیقاً همون چیزی که باعث «روم پیدا نمیشه»/«روم فوله» بعد
  // از «بازی با ربات» می‌شد (و چون رفرش دوباره همین race رو تکرار می‌کنه،
  // گاهی شانسی درست می‌شد). leaveRoom رو با یک تایمر صفرثانیه‌ای عقب می‌ندازیم؛
  // اگه mount بعدی (چه StrictMode چه یک remount واقعیِ فوری) همون tick قبل
  // از اجرای تایمر برسه، لغوش می‌کنه - وگرنه (unmount واقعی) طبق معمول اجرا می‌شه.
  const pendingLeaveTimerRef = useRef(null);
  // وقتی کاربر آگاهانه از دکمه‌ی بازگشت/انصراف خارج می‌شه، leaveRoom() همون‌جا
  // صدا زده می‌شه (بدون تاخیر ۰ثانیه‌ای بالا) - این ref جلوی این رو می‌گیره که
  // cleanup دوباره یک room:leave تکراری (که سمت سرور NOT_IN_ROOM خطا می‌ده) بفرسته.
  const explicitLeaveRef = useRef(false);

  useEffect(() => {
    if (pendingLeaveTimerRef.current) {
      clearTimeout(pendingLeaveTimerRef.current);
      pendingLeaveTimerRef.current = null;
    }

    // اگه همین کلاینت تازه خودش این room رو ساخته (مثلاً حالت AI که مستقیم از
    // MenuPage به اینجا navigate می‌شه)، سوکت از قبل توی این room هست و
    // room:state هم قبلاً دریافت شده. صدا زدن دوباره‌ی room:join در این حالت
    // باعث خطای ALREADY_IN_ROOM سمت بک‌اند می‌شه (چون یک session برای این
    // socket.id از قبل ثبت شده) و صفحه برای همیشه روی لودینگ گیر می‌کنه.
    if (socketManager.currentRoomId === roomId) {
      setIsLoading(false);
    } else {
      setIsLoading(true);
      socketManager
        .joinRoom({ roomId })
        .catch((e) => setErrorMessage(e.message || 'خطا در پیوستن به اتاق'))
        .finally(() => setIsLoading(false));
    }

    return () => {
      // اگه داریم به صفحه‌ی بازی navigate می‌کنیم (چون بازی شروع شده)، مطلقاً
      // نباید room:leave بفرستیم - وگرنه سرور صندلی‌مون رو خالی/با ربات
      // جایگزین می‌کنه و GamePage با NO_SEAT مواجه می‌شه. این چک از یک ref
      // می‌خونه که synchronous ست شده، نه از یک re-render دیرهنگام.
      if (navigatingToGameRef.current || explicitLeaveRef.current) return;
      pendingLeaveTimerRef.current = setTimeout(() => {
        pendingLeaveTimerRef.current = null;
        socketManager.leaveRoom();
      }, 0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId]);

  useEffect(() => {
    if (gameStarted) {
      navigatingToGameRef.current = true;
      navigate(`/game/${roomId}`, { replace: true });
    } else if (isAiRoom && !didAutoStartRef.current && roomState?.seats?.filter((s) => s.userId).length === 4 && roomState?.yourSeat === 0) {
      didAutoStartRef.current = true;
      socketManager.startGame();
    }
  }, [gameStarted, roomState, isAiRoom, navigate, roomId]);

  useEffect(() => {
    if (!justCopied) return;
    const t = setTimeout(() => setJustCopied(false), 1400);
    return () => clearTimeout(t);
  }, [justCopied]);

  function handleLeave() {
    explicitLeaveRef.current = true;
    socketManager.leaveRoom();
    navigate(-1);
  }

  function handleCopy(code) {
    navigator.clipboard?.writeText(code).catch(() => {});
    setJustCopied(true);
  }

  const playerCount = roomState?.seats?.filter((s) => s.userId).length ?? 0;
  const isHost = roomState?.yourSeat === 0;

  if (skipsLobby) {
    return (
      <AiRoomLoadingView
        isMatchmaking={isMatchmakingRoom}
        errorMessage={errorMessage}
        onCancel={() => {
          explicitLeaveRef.current = true;
          socketManager.leaveRoom();
          navigate(-1);
        }}
      />
    );
  }

  return (
    <div className="relative flex min-h-full flex-col bg-gradient-to-b from-dark-900 to-dark-800 px-5 pb-6">
      {/* Top bar */}
      <div className="flex items-center py-3">
        <button onClick={handleLeave} className="rounded-full p-2 text-light-200 hover:bg-white/5">
          ↩️
        </button>
        <span className="mr-2 font-semibold text-light-100">اتاق بازی</span>
      </div>

      {/* ویس‌چت فقط در اتاق‌انتظار روم‌های PRIVATE فعاله (قبل از شروع بازی
          توسط حاکم) - CASUAL/RANKED/AI/matchmaking این پنجره‌ی لابی رو ندارن،
          دقیقاً مثل نسخه‌ی اندروید. خودِ VoiceChatBar هم اگه پنجره بسته باشه
          چیزی نشون نمی‌ده. */}
      {mode === 'PRIVATE' && <VoiceChatBar className="mb-3" />}

      {/* برخلاف ویس‌چت، دکمه‌ی چت اتاق مستقل از mode همیشه نمایش داده می‌شه -
          دقیقاً مثل اندروید (نگاه کن به RoomScreen.kt: GameChatFab بدون هیچ
          شرطی روی mode رندر می‌شه). */}
      <GameChatFab className="fixed bottom-24 left-4 z-40" />

      {/* Invite ticket */}
      <div className="rounded-2xl border border-dashed border-blue-500/40 bg-blue-500/10 p-4 text-center">
        <div className="text-sm text-light-300">کد دعوت</div>
        <button
          onClick={() => roomState?.inviteCode && handleCopy(roomState.inviteCode)}
          className="mt-1 flex w-full items-center justify-center gap-2 text-2xl font-black tracking-widest text-blue-400"
        >
          {roomState?.inviteCode || <Spinner size={20} />}
          <span className="text-sm">{justCopied ? '✅ کپی شد' : '📋'}</span>
        </button>
      </div>

      {playerCount < 4 && (
        <button
          onClick={() => setShowInviteDialog(true)}
          className="mt-3 flex items-center justify-center gap-1.5 py-2 text-sm font-semibold text-blue-500"
        >
          <span>➕</span>
          دعوت مستقیم دوست
        </button>
      )}

      <div className="mt-6 text-lg font-semibold text-light-100">بازیکنان ({playerCount}/۴)</div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        {[0, 1, 2, 3].map((seat) => {
          const seatInfo = roomState?.seats?.find((s) => s.seat === seat);
          return (
            <SeatTile
              key={seat}
              seatNumber={seat}
              playerName={seatInfo?.username}
              isYou={seat === roomState?.yourSeat}
              isHostSeat={seat === 0}
              isBot={seatInfo?.isBot}
              canAddBot={isHost && !seatInfo?.username && !seatInfo?.isBot}
              onAddBot={() => socketManager.addBotToSeat(seat).catch((e) => setErrorMessage(e.message))}
            />
          );
        })}
      </div>

      <div className="flex-1" />

      <div className="mt-6">
        {isHost ? (
          <Button
            variant={playerCount === 4 ? 'success' : 'ghost'}
            className="w-full py-3.5 text-base"
            disabled={isLoading || playerCount !== 4}
            onClick={() => socketManager.startGame()}
          >
            {playerCount === 4 ? '▶️ شروع بازی' : `منتظر بازیکنان (${playerCount}/۴)`}
          </Button>
        ) : (
          <div className="flex items-center justify-center gap-2 py-3 text-light-300">
            <Spinner size={18} />
            منتظر شروع بازی توسط میزبان...
          </div>
        )}
        {errorMessage && <div className="mt-2 text-center text-sm text-accentred-400">{errorMessage}</div>}
      </div>

      <InviteFriendModal open={showInviteDialog} onClose={() => setShowInviteDialog(false)} roomId={roomState?.roomId} />
    </div>
  );
}

function AiRoomLoadingView({ isMatchmaking, errorMessage, onCancel }) {
  return (
    <div className="flex h-full flex-col items-center justify-center bg-dark-900 px-6 text-center">
      <div className="flex gap-2.5">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="flex h-12 w-12 items-center justify-center rounded-full text-xl text-white"
            style={{ background: 'linear-gradient(135deg, #7C3AED, #5B21B6)' }}
          >
            {isMatchmaking ? '👤' : '🤖'}
          </div>
        ))}
      </div>
      {errorMessage ? (
        <>
          <div className="mt-6 text-2xl">⚠️</div>
          <div className="mt-3 font-semibold text-accentred-400">{errorMessage}</div>
        </>
      ) : (
        <>
          <Spinner size={32} className="mt-6" />
          <div className="mt-4 font-semibold text-light-100">در حال آماده‌سازی میز...</div>
          <div className="mt-1 text-sm text-light-300">
            {isMatchmaking ? 'بازیکنان پیدا شدن، بازی داره شروع می‌شه' : 'چند لحظه دیگه بازی با ربات‌ها شروع می‌شه'}
          </div>
        </>
      )}
      <button onClick={onCancel} className="mt-7 text-sm text-accentred-400">
        انصراف
      </button>
    </div>
  );
}

function SeatTile({ seatNumber, playerName, isYou, isHostSeat, isBot, canAddBot, onAddBot }) {
  const occupied = Boolean(playerName) || isBot;
  return (
    <button
      onClick={canAddBot ? onAddBot : undefined}
      disabled={!canAddBot}
      className={`flex aspect-[1.4] flex-col items-center justify-center gap-1.5 rounded-2xl border p-3 ${
        occupied ? 'bg-white/[0.07]' : 'bg-white/[0.03]'
      } ${isYou ? 'border-[1.5px] border-accentgreen-500' : occupied ? 'border-white/[0.14]' : 'border-white/10'} ${
        canAddBot ? 'cursor-pointer hover:bg-white/[0.06]' : ''
      }`}
    >
      <div
        className={`flex h-10 w-10 items-center justify-center rounded-full text-white ${
          isBot ? '' : occupied ? '' : 'bg-white/5'
        }`}
        style={
          isBot
            ? { background: 'linear-gradient(135deg, #7C3AED, #5B21B6)' }
            : occupied
              ? { background: 'linear-gradient(135deg, #3B82F6, #1D4ED8)' }
              : {}
        }
      >
        {isBot ? '🤖' : occupied ? playerName?.charAt(0)?.toUpperCase() : canAddBot ? '➕' : '👤'}
      </div>
      <div className={`text-sm ${occupied ? 'text-light-100' : 'text-light-300'}`}>
        {playerName || (isBot ? 'ربات' : canAddBot ? 'افزودن ربات' : `صندلی ${seatNumber + 1} خالی`)}
      </div>
      {(isHostSeat || isYou || isBot) && (
        <div className="flex items-center gap-1 text-[10px]">
          {isHostSeat && <span className="text-accentyellow-400">⭐</span>}
          {isYou && <span className="text-accentgreen-500">شما</span>}
          {isBot && <span className="text-purple-300">ربات</span>}
        </div>
      )}
    </button>
  );
}

function InviteFriendModal({ open, onClose, roomId }) {
  const [friends, setFriends] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [invitingId, setInvitingId] = useState(null);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (!open) return;
    setIsLoading(true);
    friendApi
      .listFriends()
      .then(({ data }) => setFriends(data.friends || []))
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, [open]);

  async function invite(friend) {
    setInvitingId(friend.userId);
    setFeedback(null);
    try {
      const delivered = await socketManager.inviteFriendToRoom(friend.userId, roomId);
      setFeedback(delivered ? `دعوت برای ${friend.displayName} ارسال شد` : `${friend.displayName} الان آنلاین نیست`);
    } catch (e) {
      setFeedback(e.message || 'خطا در ارسال دعوت');
    } finally {
      setInvitingId(null);
    }
  }

  return (
    <Modal open={open} onClose={onClose}>
      <div className="text-lg font-bold text-light-100">دعوت دوستان</div>
      <div className="mt-3 max-h-80 overflow-y-auto text-right">
        {isLoading ? (
          <div className="flex justify-center py-6">
            <Spinner />
          </div>
        ) : friends.length === 0 ? (
          <EmptyState icon="👥" title="دوستی نداری" subtitle="از تب اجتماعی دوست اضافه کن" />
        ) : (
          friends.map((f) => (
            <div key={f.userId} className="flex items-center justify-between border-b border-white/5 py-2.5">
              <span className="text-light-100">{f.displayName || f.username}</span>
              <Button
                variant="outline"
                className="px-3 py-1.5 text-sm"
                disabled={invitingId === f.userId}
                onClick={() => invite(f)}
              >
                {invitingId === f.userId ? <Spinner size={14} /> : 'دعوت'}
              </Button>
            </div>
          ))
        )}
      </div>
      {feedback && <div className="mt-3 text-sm text-light-300">{feedback}</div>}
      <button onClick={onClose} className="mt-3 text-sm text-light-300">
        بستن
      </button>
    </Modal>
  );
}