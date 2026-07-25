import { useEffect, useRef, useState } from 'react';
import { PlayingCard } from './PlayingCard';

const CARD_WIDTH = 56;
const CARD_HEIGHT = 80;
const MIN_VISIBLE_SLICE = 26;

/**
 * دست بازیکن به شکل فن قوسی در پایین صفحه - معادل PlayerHandArc در
 * TrickAreaAndHand.kt. کارت‌های غیرقابل‌بازی کم‌رنگ و غیرقابل‌لمس می‌شن.
 */
export function PlayerHandArc({ cards, playableIds, isMyTurn, onCardClick }) {
  const containerRef = useRef(null);
  const [availableWidth, setAvailableWidth] = useState(360);
  const [pressedId, setPressedId] = useState(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      setAvailableWidth(entries[0].contentRect.width);
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  const count = cards.length;
  const overlap =
    count > 1
      ? Math.min(Math.max((availableWidth - CARD_WIDTH) / (count - 1), MIN_VISIBLE_SLICE), CARD_WIDTH * 0.7)
      : 0;
  const totalWidth = Math.max(CARD_WIDTH + overlap * Math.max(count - 1, 0), CARD_WIDTH);
  const overflows = totalWidth > availableWidth;

  return (
    <div ref={containerRef} className="flex h-full w-full items-end justify-center overflow-hidden">
      <div
        className={overflows ? 'overflow-x-auto' : ''}
        style={{ maxWidth: availableWidth, WebkitOverflowScrolling: 'touch' }}
      >
        <div className="relative mx-auto" style={{ width: totalWidth, height: CARD_HEIGHT + 24 }}>
          {cards.map((card, index) => {
            const centerIndex = (count - 1) / 2;
            const distFromCenter = index - centerIndex;
            const maxAngle = Math.min(Math.min(count, 13) * 2.2, 26);
            const angle = count > 1 ? (distFromCenter / Math.max(centerIndex, 0.01)) * (maxAngle / 2) : 0;
            const arcLift = -Math.min(Math.abs(distFromCenter) * 2, 14);
            const playable = playableIds.has(card.id) && isMyTurn;
            const xOffset = overlap * index;
            const liftPx = pressedId === card.id ? -18 : 0;

            return (
              <PlayingCard
                key={card.id}
                card={card}
                width={CARD_WIDTH}
                height={CARD_HEIGHT}
                enabled={playable}
                dimmed={!playable}
                elevated={playable}
                rotationDeg={angle}
                translateYForArc={arcLift}
                translateX={xOffset}
                translateYExtra={liftPx}
                onClick={
                  playable
                    ? (id) => {
                        setPressedId(id);
                        onCardClick(id);
                      }
                    : undefined
                }
                style={{ position: 'absolute', left: 0, top: 12, transition: 'transform 0.12s ease-out' }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
