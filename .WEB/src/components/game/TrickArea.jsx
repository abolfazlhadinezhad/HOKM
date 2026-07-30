import { useEffect, useState } from 'react';
import { PlayingCard } from './PlayingCard';

const TRICK_CARD_WIDTH = 52;
const TRICK_CARD_HEIGHT = 74;
const TRICK_AREA_SIZE = 210;

// 0=پایین(خودت), 1=راست, 2=بالا, 3=چپ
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

function rotationForRelativeSeat(relativeSeat) {
  switch (relativeSeat) {
    case 0:
      return 0;
    case 1:
      return 8;
    case 2:
      return -3;
    case 3:
      return -8;
    default:
      return 0;
  }
}

function AnimatedTrickCard({ card, relativeSeat, collectingTowardRelativeSeat }) {
  const [progress, setProgress] = useState(0);
  const [justLanded, setJustLanded] = useState(false);

  useEffect(() => {
    setProgress(0);
    setJustLanded(false);
    const raf = requestAnimationFrame(() => setProgress(1));
    // بعد از رسیدن به مقصد، یه لرزش کوچیک (rebound) اضافه می‌کنیم تا حس
    // برخورد فیزیکی کارت با میز بیشتر بشه.
    const landTimer = setTimeout(() => setJustLanded(true), 320);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(landTimer);
    };
  }, [card.id]);

  const collecting = collectingTowardRelativeSeat != null;
  const [startX, startY] = offsetForRelativeSeat(relativeSeat, 130);
  const restDistance = TRICK_CARD_HEIGHT / 2 + 20;
  const [restX, restY] = offsetForRelativeSeat(relativeSeat, restDistance);

  const dropX = startX + (restX - startX) * progress;
  const dropY = startY + (restY - startY) * progress;

  let finalX = dropX;
  let finalY = dropY;
  let scale = justLanded && !collecting ? 1 : 1.04 - progress * 0.04;
  let alpha = 0.35 + 0.65 * progress;
  let rotation = rotationForRelativeSeat(relativeSeat) + (1 - progress) * (relativeSeat % 2 === 0 ? -18 : 18);

  if (collecting) {
    const [targetX, targetY] = offsetForRelativeSeat(collectingTowardRelativeSeat, 170);
    finalX = dropX + (targetX - dropX);
    finalY = dropY + (targetY - dropY);
    scale = 0.6;
    alpha = 0;
    rotation = rotationForRelativeSeat(relativeSeat) * 1.4;
  }

  return (
    <div
      className="absolute left-1/2 top-1/2"
      style={{
        transform: `translate(-50%, -50%) translate(${finalX}px, ${finalY}px) rotate(${rotation}deg) scale(${scale})`,
        opacity: alpha,
        transition: collecting
          ? 'transform 0.4s cubic-bezier(0.4,0,0.2,1), opacity 0.4s cubic-bezier(0.4,0,0.2,1)'
          : 'transform 0.34s cubic-bezier(0.34,1.56,0.64,1), opacity 0.28s ease-out',
      }}
    >
      <PlayingCard card={card} width={TRICK_CARD_WIDTH} height={TRICK_CARD_HEIGHT} elevated style={{ position: 'static' }} />
    </div>
  );
}

export function TrickArea({ cards, relativeSeatOf, collectingToward }) {
  return (
    <div className="relative" style={{ width: TRICK_AREA_SIZE, height: TRICK_AREA_SIZE }}>
      {cards.map((trickCard) => (
        <AnimatedTrickCard
          key={trickCard.card.id}
          card={trickCard.card}
          relativeSeat={relativeSeatOf(trickCard.seat)}
          collectingTowardRelativeSeat={collectingToward != null ? relativeSeatOf(collectingToward) : null}
        />
      ))}
    </div>
  );
}

export function EmptyTrickHint() {
  return <div className="text-sm text-light-300">هنوز کارتی بازی نشده</div>;
}
