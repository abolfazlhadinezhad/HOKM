import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useGameStore } from '../store/gameStore';
import { socketManager, playableCardIds } from '../socket/socketManager';
import { useSocketEvent } from '../hooks/useSocketEvent';
import { SUITS, tierInfo, tierOrdinal } from '../utils/domain';
import { FeltTableBackground, OpponentPod, HokmBadge } from '../components/game/GameTableComponents';
import { TrickArea, EmptyTrickHint } from '../components/game/TrickArea';
import { HakemRevealOverlay } from '../components/game/HakemRevealOverlay';
import { PlayerHandArc } from '../components/game/PlayerHandArc';
import { Button } from '../components/ui';
import { VoiceChatBar } from '../voice/VoiceChatBar';
import { GameChatFab } from '../components/GameChatFab';

const PHASE_LABELS = {
  HAKEM_SELECTION: 'تعیین حاکم',
  HOKM_SELECTION: 'انتخاب خال حکم',
  PLAYING: 'مرحله‌ی بازی',
  ROUND_OVER: 'پایان دور',
};

function phaseLabel(phase) {
  return PHASE_LABELS[phase] || 'در انتظار...';
}

export default function GamePage() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const gameState = useGameStore((s) => s.gameState);

  const [collectingToward, setCollectingToward] = useState(null);
  const [transientError, setTransientError] = useState(null);
  const [lastRoundOver, setLastRoundOver] = useState(null);
  const [matchResult, setMatchResult] = useState(null);
  const [hakemReveal, setHakemReveal] = useState(null); // { revealSequence, hakemSeat } یا null

  useEffect(() => {
    socketManager.connect();
    // اگه از قبل (مثلاً همین الان از RoomPage) تو همین room هستیم، room:reconnect
    // زدن فقط یک round-trip اضافه‌ست و پنجره‌ی race با بقیه‌ی room:state هایی که
    // ممکنه هم‌زمان در حال رسیدن باشن رو بازتر می‌کنه - فقط وقتی واقعاً لازمه
    // (رفرش صفحه، یا ورود مستقیم به این مسیر) reconnect بزن.
    if (socketManager.currentRoomId === roomId) return;

    // اتصال اولیه ممکنه sync نباشه (هنوز connect نشده)، پس هم موقع connect شدن
    // (از طریق _setupListeners) و هم فوری (اگه از قبل connected بوده) رجوین می‌کنیم.
    if (socketManager.isConnected()) {
      socketManager.reconnectToRoom(roomId);
    } else {
      socketManager.currentRoomId = roomId;
    }
  }, [roomId]);

  useSocketEvent(
    'game:started_payload',
    (event) => {
      // از دور دوم به بعد (حاکمِ تیمِ برنده‌ی دور قبل) revealSequence خالیه -
      // چون پخشی برای تعیین حاکم انجام نشده، پس انیمیشن هم لازم نیست.
      if (!event?.revealSequence?.length) {
        setHakemReveal(null);
        return;
      }
      setHakemReveal({ revealSequence: event.revealSequence, hakemSeat: event.hakemSeat });
    },
    [],
  );

  useSocketEvent(
    'game:trick_result',
    (event) => {
      setCollectingToward(event.winningSeat);
      const t = setTimeout(() => setCollectingToward(null), 420);
      return () => clearTimeout(t);
    },
    [],
  );

  useSocketEvent(
    'game:round_over',
    (event) => {
      setLastRoundOver(event);
      const t = setTimeout(() => setLastRoundOver(null), 1400);
      return () => clearTimeout(t);
    },
    [],
  );

  useSocketEvent('game:match_over', (event) => setMatchResult(event), []);

  useSocketEvent('room:closed', () => setHakemReveal(null), []);

  useSocketEvent(
    'error',
    (message) => {
      setTransientError(message);
      const t = setTimeout(() => setTransientError(null), 2200);
      return () => clearTimeout(t);
    },
    [],
  );

  function leaveGame() {
    socketManager.leaveRoom();
    useGameStore.getState().reset();
    navigate('/', { replace: true });
  }

  function handlePlayCard(cardId) {
    if (!gameState?.isMyTurn) return;
    const playable = playableCardIds(gameState);
    if (!playable.has(cardId)) {
      setTransientError('باید از خال درخواستی بازی کنید');
      setTimeout(() => setTransientError(null), 2200);
      return;
    }
    socketManager.playCard(cardId);
  }

  // در لحظه‌ی game:started ممکنه gameState هنوز از دور/بازی قبل باشه (یا اصلاً
  // null، برای اولین دور)، چون سرور همیشه game:started رو قبل از game:state
  // می‌فرسته - پس برای seat خودمون به socketManager.currentSeat (که از
  // room:state پر شده و همیشه به‌روزه) اولویت می‌دیم، نه gameState?.yourSeat.
  const yourSeat = gameState?.yourSeat ?? socketManager.currentSeat ?? -1;
  const relativeSeatOf = (seat) => (yourSeat < 0 ? seat : ((seat - yourSeat) + 4) % 4);

  const topSeat = gameState?.seats?.find((s) => relativeSeatOf(s.seat) === 2);
  const leftSeat = gameState?.seats?.find((s) => relativeSeatOf(s.seat) === 3);
  const rightSeat = gameState?.seats?.find((s) => relativeSeatOf(s.seat) === 1);

  const playableIds = gameState ? playableCardIds(gameState) : new Set();

  return (
    <div className="h-screen w-full">
      <FeltTableBackground>
        <div className="relative flex h-full w-full flex-col">
          {/* Header */}
          <div className="flex items-center justify-between bg-black/25 px-3 py-2">
            <button onClick={leaveGame} className="rounded-full p-2 text-accentred-400 hover:bg-white/5">
              ↩️
            </button>
            <div className="flex flex-col items-center">
              <div className="text-lg font-bold text-blue-400">{phaseLabel(gameState?.phase)}</div>
              <div className="text-xs text-light-300">
                ست‌ها: {gameState?.setsWon?.[gameState?.yourTeam ?? 0] ?? 0} - {gameState?.setsWon?.[(gameState?.yourTeam ?? 0) === 0 ? 1 : 0] ?? 0} • دور {gameState?.roundNumber ?? 1}
              </div>
              {gameState?.scoreState && (() => {
                const myTeam = gameState?.yourTeam ?? 0;
                const oppTeam = myTeam === 0 ? 1 : 0;
                return (
                  <div className="mt-1 flex gap-2">
                    <TrickCountBadge label="تیم ما" count={gameState.scoreState.tricksWon?.[myTeam] ?? 0} color="#22C55E" />
                    <TrickCountBadge label="تیم حریف" count={gameState.scoreState.tricksWon?.[oppTeam] ?? 0} color="#EF4444" />
                  </div>
                );
              })()}
            </div>
            <div className="w-10">
              <HokmBadge suit={gameState?.hokmSuit} />
            </div>
          </div>

          {/* Table area */}
          <div className="relative flex-1">
            {/* دکمه‌ی شناور چت داخل بازی - گوشه‌ی بالا-راست میز که با هیچ‌کدوم
                از صندلی‌ها/نوار ویس‌چت (وسط-بالا) تداخل نداره. */}
            <GameChatFab className="absolute right-2 top-2 text-base" size={44} />

            <div className="absolute left-1/2 top-2 -translate-x-1/2">
              <OpponentPod
                seatLabel={String((topSeat?.seat ?? 0) + 1)}
                username={topSeat?.username}
                cardCount={topSeat?.cardCount ?? 0}
                isHakem={topSeat?.isHakem}
                isBot={topSeat?.isBot}
                isTurn={gameState?.turnSeat === topSeat?.seat && gameState?.phase === 'PLAYING'}
              />
            </div>

            <div className="absolute left-2 top-1/2 -translate-y-1/2">
              <OpponentPod
                seatLabel={String((leftSeat?.seat ?? 0) + 1)}
                username={leftSeat?.username}
                cardCount={leftSeat?.cardCount ?? 0}
                isHakem={leftSeat?.isHakem}
                isBot={leftSeat?.isBot}
                isTurn={gameState?.turnSeat === leftSeat?.seat && gameState?.phase === 'PLAYING'}
                horizontal
              />
            </div>

            <div className="absolute right-2 top-1/2 -translate-y-1/2">
              <OpponentPod
                seatLabel={String((rightSeat?.seat ?? 0) + 1)}
                username={rightSeat?.username}
                cardCount={rightSeat?.cardCount ?? 0}
                isHakem={rightSeat?.isHakem}
                isBot={rightSeat?.isBot}
                isTurn={gameState?.turnSeat === rightSeat?.seat && gameState?.phase === 'PLAYING'}
                horizontal
              />
            </div>

            {/* Center trick area */}
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
              {(!gameState?.currentTrick?.length && collectingToward == null && !hakemReveal) && (
                <div className="flex h-full items-center justify-center">
                  <EmptyTrickHint />
                </div>
              )}
              <TrickArea
                cards={gameState?.currentTrick ?? []}
                relativeSeatOf={relativeSeatOf}
                collectingToward={collectingToward}
              />
            </div>

            {/* انیمیشن تعیین حاکم: پخش تکی کارت‌ها تا اولین آس */}
            {hakemReveal && (
              <HakemRevealOverlay
                revealSequence={hakemReveal.revealSequence}
                hakemSeat={hakemReveal.hakemSeat}
                relativeSeatOf={relativeSeatOf}
                seatLabel={(seat) =>
                  gameState?.seats?.find((s) => s.seat === seat)?.username ||
                  socketManager.currentRoomState?.seats?.find((s) => s.seat === seat)?.username ||
                  `بازیکن ${seat + 1}`
                }
                onDone={() => setHakemReveal(null)}
              />
            )}

            {gameState?.isMyTurn && (
              <div className="absolute bottom-32 left-1/2 -translate-x-1/2 animate-trick-win rounded-xl bg-black/35 px-3 py-1 text-sm font-bold text-accentyellow-400">
                نوبت شماست
              </div>
            )}

            {transientError && (
              <div className="absolute bottom-[170px] left-1/2 -translate-x-1/2 animate-fade-in rounded-lg bg-accentred-500/90 px-3 py-1.5 text-sm text-white">
                {transientError}
              </div>
            )}
          </div>

          {/* Hokm selection / waiting label */}
          <div className="flex flex-col items-center">
            {gameState?.phase === 'HOKM_SELECTION' && gameState.isHakem && (
              <HokmSelectionRow onChoose={(suit) => socketManager.chooseHokm(suit)} />
            )}
            {gameState?.phase === 'HOKM_SELECTION' && !gameState.isHakem && (
              <div className="mb-2 text-sm text-light-200">
                منتظر انتخاب خال حکم توسط{' '}
                {gameState.seats.find((s) => s.seat === gameState.hakemSeat)?.username || 'حاکم'} ...
              </div>
            )}

            {/* Hand */}
            <div className="h-[110px] w-full">
              <PlayerHandArc
                cards={gameState?.hand ?? []}
                playableIds={playableIds}
                isMyTurn={Boolean(gameState?.isMyTurn)}
                onCardClick={handlePlayCard}
              />
            </div>
          </div>
        </div>

        {lastRoundOver && !matchResult && (
          <RoundOverOverlay result={lastRoundOver} yourTeam={gameState?.yourTeam ?? -1} />
        )}

        {matchResult && (
          <MatchOverOverlay
            result={matchResult}
            yourTeam={gameState?.yourTeam ?? -1}
            yourSeat={yourSeat}
            onLeave={leaveGame}
          />
        )}

        {/* ویس‌چت. عمداً به‌عنوان یک لایه‌ی مستقل، *بعد* از هر دو overlay بالا
            (round-over/match-over) رسم می‌شه تا همیشه روی هر دو قابل‌دسترسی
            بمونه - چون پنجره‌ی واقعی ویس (که سرور کنترلش می‌کنه) با طول عمر
            این overlay ها یکی نیست: RoundOverOverlay فقط ۱٫۴ ثانیه‌ی محلی
            نمایش داده می‌شه در حالی که پنجره‌ی ویس واقعی ۱۰ ثانیه بازه، و
            ممکنه کاربر وسط دور بعدی هنوز بخواد صحبت کنه. خودِ VoiceChatBar
            وقتی سرور پنجره رو نبسته باشه نمایش داده می‌شه، و در غیر این
            صورت کاملاً غایبه - پس نیازی به شرط دستی روی phase نیست. */}
        <div className="absolute left-1/2 top-2 -translate-x-1/2">
          <VoiceChatBar />
        </div>
      </FeltTableBackground>
    </div>
  );
}

function TrickCountBadge({ label, count, color }) {
  return (
    <div
      className="flex items-center gap-1.5 rounded-lg px-2.5 py-1"
      style={{ backgroundColor: `${color}2E` }}
    >
      <span className="text-xs" style={{ color }}>
        {label}
      </span>
      <span className="text-base font-extrabold" style={{ color }}>
        {count}
      </span>
    </div>
  );
}

function HokmSelectionRow({ onChoose }) {
  return (
    <div className="mb-2 flex flex-col items-center">
      <div className="mb-2 text-sm text-light-200">خال حکم را انتخاب کنید</div>
      <div className="flex gap-2.5">
        {Object.entries(SUITS).map(([key, info]) => {
          const color = info.color === 'red' ? '#DC2626' : '#0F172A';
          return (
            <button
              key={key}
              onClick={() => onChoose(key)}
              className="flex h-11 w-14 items-center justify-center rounded-lg bg-white text-xl font-bold"
              style={{ color }}
            >
              {info.symbol}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function RoundOverOverlay({ result, yourTeam }) {
  const myTeam = yourTeam ?? 0;
  const oppTeam = myTeam === 0 ? 1 : 0;
  const youWon = result.winningTeam === yourTeam;
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black/60 animate-fade-in">
      <div className="animate-badge-pop rounded-2xl bg-dark-800 px-7 py-6 text-center">
        <div className={`text-2xl font-bold ${youWon ? 'text-accentgreen-400' : 'text-accentred-400'}`}>
          {youWon ? 'دور رو بردید! 🎉' : 'دور رو باختید'}
        </div>
        <div className="mt-3 text-light-100">
          دست‌های برده: {result.tricksWon?.[myTeam] ?? 0} - {result.tricksWon?.[oppTeam] ?? 0}
        </div>
        <div className="mt-1 text-sm text-light-300">دور بعدی به‌زودی شروع می‌شود...</div>
      </div>
    </div>
  );
}

function MatchOverOverlay({ result, yourTeam, yourSeat, onLeave }) {
  const myTeam = yourTeam ?? 0;
  const oppTeam = myTeam === 0 ? 1 : 0;
  const youWon = result.winningTeam === yourTeam;
  const yourRankChange = result.rankChanges?.find((r) => r.seat === yourSeat);
  const yourCoinReward = result.coinRewards?.find((r) => r.seat === yourSeat);

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black/75 animate-fade-in">
      <div className="animate-badge-pop max-w-xs rounded-[20px] bg-dark-800 px-8 py-7 text-center">
        <div className={`text-3xl font-bold ${youWon ? 'text-accentgreen-400' : 'text-accentred-400'}`}>
          {youWon ? '🏆 بازی رو بردید!' : 'بازی رو باختید'}
        </div>
        <div className="mt-4 font-semibold text-light-100">
          ست‌های برده: {result.setsWon?.[myTeam] ?? 0} - {result.setsWon?.[oppTeam] ?? 0}
        </div>

        {yourCoinReward && (
          <div className="mt-4 flex items-center justify-center gap-2.5 rounded-2xl bg-accentyellow-400/15 px-4 py-3">
            <span className="text-xl text-accentyellow-400">🪙</span>
            <span className="font-bold text-accentyellow-400">+{yourCoinReward.coinAwarded} سکه</span>
            <span className="text-sm text-light-300">(موجودی: {yourCoinReward.coinBalance})</span>
          </div>
        )}

        {yourRankChange && (
          <div className="mt-4 rounded-2xl bg-white/5 px-4 py-3.5">
            <div className="flex items-center justify-center gap-2.5">
              <span className="text-light-300">
                {yourRankChange.eloBefore} ← {yourRankChange.eloAfter}
              </span>
              <span
                className={`font-bold ${
                  yourRankChange.eloChange > 0
                    ? 'text-accentgreen-400'
                    : yourRankChange.eloChange < 0
                      ? 'text-accentred-400'
                      : 'text-light-300'
                }`}
              >
                {yourRankChange.eloChange >= 0 ? `+${yourRankChange.eloChange}` : yourRankChange.eloChange}
              </span>
            </div>
            <div className="mt-1.5 text-sm" style={{ color: tierInfo(yourRankChange.tierAfter).color }}>
              {tierOrdinal(yourRankChange.tierAfter) > tierOrdinal(yourRankChange.tierBefore)
                ? `🎉 ارتقا به لیگ ${tierInfo(yourRankChange.tierAfter).faLabel}`
                : tierOrdinal(yourRankChange.tierAfter) < tierOrdinal(yourRankChange.tierBefore)
                  ? `افت به لیگ ${tierInfo(yourRankChange.tierAfter).faLabel}`
                  : `لیگ ${tierInfo(yourRankChange.tierAfter).faLabel}`}
            </div>
          </div>
        )}

        <Button variant="primary" className="mt-6 w-full py-3" onClick={onLeave}>
          بازگشت به منو
        </Button>
      </div>
    </div>
  );
}