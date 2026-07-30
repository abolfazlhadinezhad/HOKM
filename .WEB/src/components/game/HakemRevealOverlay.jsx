import { useEffect, useRef, useState } from 'react';
import { PlayingCard } from './PlayingCard';

// فاصله‌ی زمانی بین رو شدن هر کارت (ms) - هرچه کمتر، پخش سریع‌تر
const REVEAL_STEP_MS = 380;
// بعد از رو شدن آس، چقدر صبر کنیم تا افکت حاکم دیده بشه، قبل از بستن overlay
const HAKEM_HOLD_MS = 1100;

const CARD_WIDTH = 50;
const CARD_HEIGHT = 72;

// 0=خودت(پایین), 1=راست, 2=بالا, 3=چپ - دقیقاً هم‌قرارداد با TrickArea.jsx
function offsetForRelativeSeat(relativeSeat, distance) {
  switch (relativeSeat) {
    case 0:
      return [0, distance];
    case 1:
      return [distance, 0];
    case 2:
      return [0, -distance];
    case 3:
      return [-distance, 0];
    default:
      return [0, 0];
  }
}

function RevealedCard({ card, relativeSeat, isHakemCard }) {
  const [thrown, setThrown] = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setThrown(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  const restDistance = CARD_HEIGHT / 2 + 26;
  const [restX, restY] = offsetForRelativeSeat(relativeSeat, restDistance);
  const x = thrown ? restX : 0;
  const y = thrown ? restY : 0;
  const scale = isHakemCard ? 1.18 : 1;
  const spinIn = (relativeSeat % 2 === 0 ? -1 : 1) * (thrown ? 0 : 22);

  return (
    <div
      className="absolute left-1/2 top-1/2"
      style={{
        transform: `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${spinIn}deg) scale(${thrown ? scale : 0.6})`,
        opacity: thrown ? 1 : 0,
        transition: 'transform 0.34s cubic-bezier(0.34,1.56,0.64,1), opacity 0.22s ease-out',
        zIndex: isHakemCard ? 5 : 1,
        filter: isHakemCard ? 'drop-shadow(0 0 14px rgba(250,204,21,0.9))' : 'none',
      }}
    >
      <PlayingCard card={card} width={CARD_WIDTH} height={CARD_HEIGHT} elevated style={{ position: 'static' }} />
    </div>
  );
}

/**
 * Overlay که بعد از رویداد game:started (وقتی revealSequence خالی نباشه)،
 * پخش تکی کارت‌ها بین ۴ بازیکن رو - چرخشی و یکی‌یکی - انیمیت می‌کنه؛ هر
 * کارتی که رو می‌شه سر جای seat خودش می‌مونه تا کارت بعدی بیاد. آخرین
 * کارت (آس) با هایلایت زرد و افکت "حاکم شدی" مشخص می‌شه.
 *
 * @param {Array<{seat:number, card:object}>} revealSequence - از game:started
 * @param {number} hakemSeat
 * @param {(seat:number) => number} relativeSeatOf - تبدیل seat مطلق به موقعیت نسبی (0=خودت..3=چپ)
 * @param {(seat:number) => string} seatLabel - برای متن "فلانی حاکم شد"
 * @param {() => void} onDone - وقتی انیمیشن کامل تموم شد صدا زده می‌شه
 */
export function HakemRevealOverlay({ revealSequence, hakemSeat, relativeSeatOf, seatLabel, onDone }) {
  const [visibleCount, setVisibleCount] = useState(0);
  const [showHakemBanner, setShowHakemBanner] = useState(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const sequence = revealSequence || [];
  const total = sequence.length;

  useEffect(() => {
    if (!total) {
      onDoneRef.current?.();
      return;
    }

    setVisibleCount(0);
    setShowHakemBanner(false);

    const timers = [];
    for (let i = 0; i < total; i += 1) {
      timers.push(
        setTimeout(() => {
          setVisibleCount(i + 1);
        }, i * REVEAL_STEP_MS),
      );
    }

    const bannerTimer = setTimeout(() => {
      setShowHakemBanner(true);
    }, (total - 1) * REVEAL_STEP_MS + 120);
    timers.push(bannerTimer);

    const doneTimer = setTimeout(
      () => {
        onDoneRef.current?.();
      },
      (total - 1) * REVEAL_STEP_MS + HAKEM_HOLD_MS,
    );
    timers.push(doneTimer);

    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sequence.map((r) => r.card?.id).join(','), total]);

  if (!total) return null;

  const visibleCards = sequence.slice(0, visibleCount);

  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
      <div className="relative" style={{ width: 210, height: 210 }}>
        {visibleCards.map((entry, i) => (
          <RevealedCard
            key={entry.card.id}
            card={entry.card}
            relativeSeat={relativeSeatOf(entry.seat)}
            isHakemCard={i === visibleCount - 1 && entry.seat === hakemSeat && entry.card.rank === 'A'}
          />
        ))}
      </div>

      {showHakemBanner && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 translate-y-[-130px] animate-fade-in rounded-xl bg-black/60 px-4 py-2 text-center">
          <div className="text-sm font-bold text-accentyellow-400">
            🂡 {seatLabel(hakemSeat)} حاکم شد!
          </div>
        </div>
      )}
    </div>
  );
}
