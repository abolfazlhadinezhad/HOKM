import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTutorialStore } from '../store/tutorialStore';
import { socketManager } from '../socket/socketManager';
import { useSocketEvent } from '../hooks/useSocketEvent';
import { SUITS } from '../utils/domain';
import { FeltTableBackground, OpponentPod, HokmBadge } from '../components/game/GameTableComponents';
import { TrickArea, EmptyTrickHint } from '../components/game/TrickArea';
import { PlayerHandArc } from '../components/game/PlayerHandArc';
import { Button } from '../components/ui';

// کدهای خطای مخصوص آموزش (طبق phase15-frontend-guide.md) - این‌ها «فاجعه»
// نیستن، فقط یعنی UI اجازه داده یک اکشن نامعتبر بره؛ به‌جای modal خطای
// عمومی، همون tutorial.message فعلی رو دوباره نشون می‌دیم.
const TUTORIAL_ERROR_CODES = new Set([
  'TUTORIAL_NOT_STARTED',
  'WRONG_STEP',
  'WRONG_SUIT',
  'NOT_HAKEM',
  'WRONG_CARD',
  'NOT_YOUR_TURN',
  'INVALID_PARAMS',
]);

export default function TutorialPage() {
  const navigate = useNavigate();
  const tutorialState = useTutorialStore((s) => s.tutorialState);
  const [collectingToward, setCollectingToward] = useState(null);
  const [inlineHint, setInlineHint] = useState(null);

  // شروع session آموزشی - دقیقاً یک بار موقع ورود به صفحه. برخلاف GamePage،
  // اینجا هیچ roomId/reconnect ای در کار نیست: هر بار وارد این صفحه بشی یعنی
  // یک session جدید (طبق طراحی عمدی «آموزش چیزی نیست که پیشرفتش ارزش نگه‌داشتن
  // داشته باشه»).
  useEffect(() => {
    socketManager.connect();
    useTutorialStore.getState().reset();
    socketManager.tutorialStart();

    return () => {
      socketManager.tutorialExit();
      useTutorialStore.getState().reset();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useSocketEvent(
    'tutorial:card_played',
    (event) => {
      if (event?.trickComplete && event?.trickJustCompleted) {
        setCollectingToward(event.trickJustCompleted.winningSeat);
        const t = setTimeout(() => setCollectingToward(null), 420);
        return () => clearTimeout(t);
      }
    },
    [],
  );

  useSocketEvent(
    'error',
    (payload) => {
      const message = typeof payload === 'string' ? payload : payload?.message;
      const code = typeof payload === 'string' ? null : payload?.code;
      if (code && TUTORIAL_ERROR_CODES.has(code)) {
        setInlineHint(message);
        const t = setTimeout(() => setInlineHint(null), 2600);
        return () => clearTimeout(t);
      }
    },
    [],
  );

  function exitTutorial() {
    socketManager.tutorialExit();
    useTutorialStore.getState().reset();
    navigate('/', { replace: true });
  }

  function handleNextStep() {
    socketManager.tutorialNextStep();
  }

  function handleChooseHokm(suit) {
    socketManager.tutorialChooseHokm(suit);
  }

  function handlePlayCard(cardId) {
    if (!tutorialState?.tutorial?.isWaitingForUser) return;
    socketManager.tutorialPlayCard(cardId);
  }

  function startRealGame() {
    socketManager.tutorialExit();
    useTutorialStore.getState().reset();
    navigate('/matchmaking/CASUAL', { replace: true });
  }

  const tutorial = tutorialState?.tutorial;
  const stepName = tutorial?.stepName;

  // یوزرنیم‌های نمایشی ثابت برای آموزش - چون این یک room واقعی نیست، سرور
  // username واقعی برای ربات‌ها نمی‌فرسته.
  const yourSeat = 0;
  const relativeSeatOf = (seat) => ((seat - yourSeat) + 4) % 4;
  const opponentLabel = (seat) => `بازیکن ${seat + 1}`;

  const topSeat = tutorialState?.seats?.find((s) => relativeSeatOf(s.seat) === 2);
  const leftSeat = tutorialState?.seats?.find((s) => relativeSeatOf(s.seat) === 3);
  const rightSeat = tutorialState?.seats?.find((s) => relativeSeatOf(s.seat) === 1);

  // دست کاربر فقط بعد از انتخاب حکم پر می‌شه (دقیقاً مثل بازی واقعی) - در
  // HAKEM_INTRO هنوز hand خالیه، پس PlayerHandArc چیزی نشون نمی‌ده که درسته.
  const hand = tutorialState?.hand ?? [];
  const isWaitingForUser = Boolean(tutorial?.isWaitingForUser);

  return (
    <div className="h-screen w-full">
      <FeltTableBackground>
        <div className="relative flex h-full w-full flex-col">
          {/* Header */}
          <div className="flex items-center justify-between bg-black/25 px-3 py-2">
            <button onClick={exitTutorial} className="rounded-full p-2 text-accentred-400 hover:bg-white/5">
              ↩️
            </button>
            <div className="flex flex-col items-center">
              <div className="text-lg font-bold text-blue-400">آموزش حکم ۴ نفره</div>
              {tutorialState?.scoreState && (
                <div className="mt-1 flex gap-2">
                  <TrickCountBadge label="تیم ما" count={tutorialState.scoreState.tricksWon?.[0] ?? 0} color="#22C55E" />
                  <TrickCountBadge label="تیم حریف" count={tutorialState.scoreState.tricksWon?.[1] ?? 0} color="#EF4444" />
                </div>
              )}
            </div>
            <div className="w-10">
              <HokmBadge suit={tutorialState?.hokmSuit} />
            </div>
          </div>

          {/* Table area */}
          <div className="relative flex-1">
            <div className="absolute left-1/2 top-2 -translate-x-1/2">
              <OpponentPod
                seatLabel={String((topSeat?.seat ?? 2) + 1)}
                username={opponentLabel(topSeat?.seat ?? 2)}
                cardCount={topSeat?.cardCount ?? 0}
                isHakem={topSeat?.isHakem}
                isBot
                isTurn={tutorialState?.turnSeat === topSeat?.seat && tutorialState?.phase === 'PLAYING'}
              />
            </div>

            <div className="absolute left-2 top-1/2 -translate-y-1/2">
              <OpponentPod
                seatLabel={String((leftSeat?.seat ?? 3) + 1)}
                username={opponentLabel(leftSeat?.seat ?? 3)}
                cardCount={leftSeat?.cardCount ?? 0}
                isHakem={leftSeat?.isHakem}
                isBot
                isTurn={tutorialState?.turnSeat === leftSeat?.seat && tutorialState?.phase === 'PLAYING'}
                horizontal
              />
            </div>

            <div className="absolute right-2 top-1/2 -translate-y-1/2">
              <OpponentPod
                seatLabel={String((rightSeat?.seat ?? 1) + 1)}
                username={opponentLabel(rightSeat?.seat ?? 1)}
                cardCount={rightSeat?.cardCount ?? 0}
                isHakem={rightSeat?.isHakem}
                isBot
                isTurn={tutorialState?.turnSeat === rightSeat?.seat && tutorialState?.phase === 'PLAYING'}
                horizontal
              />
            </div>

            {/* Center trick area */}
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
              {(!tutorialState?.currentTrick?.length && collectingToward == null) && (
                <div className="flex h-full items-center justify-center">
                  <EmptyTrickHint />
                </div>
              )}
              <TrickArea
                cards={tutorialState?.currentTrick ?? []}
                relativeSeatOf={relativeSeatOf}
                collectingToward={collectingToward}
              />
            </div>

            {isWaitingForUser && stepName === 'PLAYING_TRICK' && (
              <div className="absolute bottom-32 left-1/2 -translate-x-1/2 rounded-xl bg-black/35 px-3 py-1 text-sm font-bold text-accentyellow-400">
                نوبت شماست
              </div>
            )}

            {inlineHint && (
              <div className="absolute bottom-[170px] left-1/2 -translate-x-1/2 animate-fade-in rounded-lg bg-accentred-500/90 px-3 py-1.5 text-sm text-white">
                {inlineHint}
              </div>
            )}
          </div>

          {/* Hokm selection row - فقط تو CHOOSE_HOKM، و فقط پیک فعاله */}
          <div className="flex flex-col items-center">
            {stepName === 'CHOOSE_HOKM' && <HokmSelectionRow onChoose={handleChooseHokm} />}

            {/* Hand - در HAKEM_INTRO خالیه (سرور هنوز دستی نفرستاده) */}
            <div className="h-[110px] w-full">
              <PlayerHandArc
                cards={hand}
                playableIds={new Set(hand.map((c) => c.id))}
                isMyTurn={isWaitingForUser && stepName === 'PLAYING_TRICK'}
                onCardClick={handlePlayCard}
              />
            </div>
          </div>

          {/* نوار راهنمای مرحله‌ای - همیشه پیام فعلی رو نشون می‌ده، با تغییر
              tutorial:state خودکار آپدیت می‌شه چون مستقیم از tutorialState
              خونده می‌شه. */}
          <TutorialGuideBar
            message={tutorial?.message}
            stepName={stepName}
            onNextStep={handleNextStep}
            onExitTutorial={exitTutorial}
          />
        </div>

        {stepName === 'FINISHED' && (
          <TutorialFinishedOverlay message={tutorial?.message} onStartRealGame={startRealGame} onExit={exitTutorial} />
        )}
      </FeltTableBackground>
    </div>
  );
}

function TrickCountBadge({ label, count, color }) {
  return (
    <div className="flex items-center gap-1.5 rounded-lg px-2.5 py-1" style={{ backgroundColor: `${color}2E` }}>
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
          const isCorrect = key === 'SPADES';
          return (
            <button
              key={key}
              onClick={() => onChoose(key)}
              // سرور خودش enforce می‌کنه (فقط پیک قبول می‌شه)، ولی برای تجربه‌ی
              // بهتر بقیه‌ی خال‌ها رو کم‌رنگ نشون می‌دیم - طبق راهنمای فاز ۱۵.
              className={`flex h-11 w-14 items-center justify-center rounded-lg bg-white text-xl font-bold ${
                isCorrect ? '' : 'opacity-35'
              }`}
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

function TutorialGuideBar({ message, stepName, onNextStep, onExitTutorial }) {
  return (
    <div className="flex flex-col items-center gap-2 bg-black/40 px-4 py-3">
      {message && (
        <div className="max-w-md text-center text-sm leading-relaxed text-light-100">{message}</div>
      )}
      <div className="flex items-center gap-2">
        {stepName === 'HAKEM_INTRO' && (
          <Button variant="primary" className="px-6 py-2" onClick={onNextStep}>
            مرحله‌ی بعد
          </Button>
        )}
        {stepName !== 'FINISHED' && (
          <button onClick={onExitTutorial} className="text-xs text-light-300 underline underline-offset-2">
            رد کردن آموزش
          </button>
        )}
      </div>
    </div>
  );
}

function TutorialFinishedOverlay({ message, onStartRealGame, onExit }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black/70">
      <div className="max-w-xs rounded-2xl bg-dark-800 px-7 py-6 text-center">
        <div className="text-2xl font-bold text-accentgreen-400">آموزش تموم شد! 🎉</div>
        {message && <div className="mt-3 text-sm leading-relaxed text-light-100">{message}</div>}
        <Button variant="primary" className="mt-6 w-full py-3" onClick={onStartRealGame}>
          شروع بازی واقعی
        </Button>
        <button onClick={onExit} className="mt-3 text-sm text-light-300">
          برگشت به منو
        </button>
      </div>
    </div>
  );
}
