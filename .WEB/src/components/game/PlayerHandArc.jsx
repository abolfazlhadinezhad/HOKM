import { useEffect, useRef, useState } from 'react';
import { PlayingCard } from './PlayingCard';

const CARD_WIDTH = 56;
const CARD_HEIGHT = 80;
const MIN_VISIBLE_SLICE = 26;
// فاصله‌ی زمانی بین ورود هر کارت به دست، در انیمیشن پخش اولیه (ms)
const DEAL_STAGGER_MS = 55;
// چقدر بعد از کلیک صبر کنیم تا انیمیشن "پرتاب" کارت به سمت میز دیده بشه،
// قبل از این‌که واقعاً onCardClick واقعی (که کارت رو از state دست حذف
// می‌کنه) صدا زده بشه.
export const CARD_PLAY_ANIM_MS = 190;

/**
 * دست بازیکن به شکل فن قوسی در پایین صفحه - معادل PlayerHandArc در
 * TrickAreaAndHand.kt. کارت‌های غیرقابل‌بازی کم‌رنگ و غیرقابل‌لمس می‌شن.
 *
 * دو انیمیشن اضافه شده:
 *  ۱) وقتی دست کاملاً عوض می‌شه (دور جدید)، کارت‌ها یکی‌یکی با تأخیر از
 *     پایین میز به سمت جای خودشون تو فن پخش می‌شن (deal-in).
 *  ۲) وقتی کارتی زده می‌شه، قبل از حذف واقعی از state، به سمت بالا/میز
 *     پرتاب می‌شه و محو می‌شه (play-out)، بعد onCardClick واقعی صدا زده
 *     می‌شه تا TrickArea هم‌زمان انیمیشن ورودش رو شروع کنه.
 */
export function PlayerHandArc({ cards, playableIds, isMyTurn, onCardClick }) {
  const containerRef = useRef(null);
  const [availableWidth, setAvailableWidth] = useState(360);
  const [hoveredId, setHoveredId] = useState(null);
  const [playingId, setPlayingId] = useState(null);
  const [dealtIds, setDealtIds] = useState(() => new Set(cards.map((c) => c.id)));
  const dealTimersRef = useRef([]);
  const prevIdsRef = useRef(new Set());

  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      setAvailableWidth(entries[0].contentRect.width);
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // تشخیص "دست کاملاً جدید" (شروع دور بعدی): وقتی هیچ‌کدوم از id های فعلی
  // تو دست قبلی نبودن، یعنی دست تازه پخش شده - پس همه رو با تأخیر نشون بده.
  useEffect(() => {
    const currentIds = cards.map((c) => c.id);
    const prevIds = prevIdsRef.current;
    const isFreshHand = currentIds.length > 0 && currentIds.every((id) => !prevIds.has(id));

    dealTimersRef.current.forEach(clearTimeout);
    dealTimersRef.current = [];

    if (isFreshHand) {
      setDealtIds(new Set());
      currentIds.forEach((id, i) => {
        const t = setTimeout(() => {
          setDealtIds((prev) => new Set(prev).add(id));
        }, i * DEAL_STAGGER_MS);
        dealTimersRef.current.push(t);
      });
    } else {
      setDealtIds((prev) => {
        const next = new Set(prev);
        currentIds.forEach((id) => next.add(id));
        return next;
      });
    }

    prevIdsRef.current = new Set(currentIds);
    return () => dealTimersRef.current.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards.map((c) => c.id).join(',')]);

  const count = cards.length;
  const overlap =
    count > 1
      ? Math.min(Math.max((availableWidth - CARD_WIDTH) / (count - 1), MIN_VISIBLE_SLICE), CARD_WIDTH * 0.7)
      : 0;
  const totalWidth = Math.max(CARD_WIDTH + overlap * Math.max(count - 1, 0), CARD_WIDTH);
  const overflows = totalWidth > availableWidth;

  function handleCardClick(id) {
    if (playingId) return; // یه کارت درحال پرتابه - از دوبار زدن جلوگیری کن
    setPlayingId(id);
    setTimeout(() => {
      onCardClick(id);
      setPlayingId(null);
    }, CARD_PLAY_ANIM_MS);
  }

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
            const isHovered = hoveredId === card.id;
            const isPlaying = playingId === card.id;
            const isDealt = dealtIds.has(card.id);

            let liftPx = 0;
            let scale = 1;
            let opacity = 1;
            let rotation = angle;

            if (isPlaying) {
              // پرتاب رو به بالا، کمی بزرگ‌تر، و محو - به سمت میز
              liftPx = -96;
              scale = 1.08;
              opacity = 0;
              rotation = angle * 0.3;
            } else if (isHovered && playable) {
              liftPx = -20;
              scale = 1.06;
            }

            if (!isDealt) {
              // نوبت پخش این کارت هنوز نرسیده: پایین میز، نامرئی، کمی کوچیک‌تر
              liftPx = 130;
              scale = 0.7;
              opacity = 0;
            }

            return (
              <PlayingCard
                key={card.id}
                card={card}
                width={CARD_WIDTH}
                height={CARD_HEIGHT}
                enabled={playable && !playingId}
                dimmed={!playable}
                elevated={playable && (isHovered || isPlaying)}
                rotationDeg={rotation}
                translateYForArc={arcLift}
                translateX={xOffset}
                translateYExtra={liftPx}
                scale={scale}
                onClick={playable ? handleCardClick : undefined}
                onMouseEnter={playable ? () => setHoveredId(card.id) : undefined}
                onMouseLeave={playable ? () => setHoveredId((h) => (h === card.id ? null : h)) : undefined}
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 12,
                  opacity,
                  zIndex: isHovered || isPlaying ? 20 : index,
                  transition: !isDealt
                    ? 'none'
                    : isPlaying
                      ? 'transform 0.19s cubic-bezier(0.4,0,0.7,0.4), opacity 0.19s ease-in'
                      : 'transform 0.4s cubic-bezier(0.22,1,0.36,1), opacity 0.35s ease-out, box-shadow 0.18s ease-out',
                  pointerEvents: playable ? 'auto' : 'none',
                }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
