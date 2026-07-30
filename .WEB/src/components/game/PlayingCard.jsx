import { SUITS } from '../../utils/domain';

/**
 * یک کارت بازی با ظاهر شبه‌سه‌بعدی - معادل PlayingCardView.kt.
 * transform شامل چرخش (برای چیدمان فن‌مانند دست) و جابه‌جایی عمودی (قوس دست) هست.
 */
export function PlayingCard({
  card,
  width = 56,
  height = 80,
  faceDown = false,
  enabled = true,
  dimmed = false,
  elevated = false,
  rotationDeg = 0,
  translateYForArc = 0,
  translateX = 0,
  translateYExtra = 0,
  scale = 1,
  onClick,
  onMouseEnter,
  onMouseLeave,
  style = {},
}) {
  const suit = SUITS[card?.suit] || SUITS.SPADES;
  const suitColor = suit.color === 'red' ? '#991B1B' : '#1E293B';
  const fontSize = width * 0.24;

  const transform = `translate(${translateX}px, ${translateYForArc + translateYExtra}px) rotate(${rotationDeg}deg) scale(${scale})`;

  return (
    <div
      onClick={enabled && onClick ? () => onClick(card.id) : undefined}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={`absolute rounded-lg will-change-transform ${enabled && onClick ? 'cursor-pointer' : ''}`}
      style={{
        width,
        height,
        transform,
        transition:
          'transform 0.22s cubic-bezier(0.34,1.56,0.64,1), box-shadow 0.18s ease-out, opacity 0.2s ease-out',
        boxShadow: elevated
          ? '0 16px 26px -6px rgba(0,0,0,0.65), 0 2px 6px rgba(0,0,0,0.3)'
          : '0 5px 10px -3px rgba(0,0,0,0.5)',
        background: faceDown
          ? 'linear-gradient(135deg, #1D4ED8, #1E3A8A)'
          : 'linear-gradient(135deg, #FFFFFF, #F1F1F4)',
        border: faceDown ? '1px solid #3B5BDB' : `1.5px solid ${enabled ? '#D1D5DB' : '#E5E7EB'}`,
        opacity: dimmed ? 0.45 : 1,
        ...style,
      }}
    >
      {faceDown ? (
        <div
          className="absolute rounded"
          style={{
            inset: 5,
            border: '1px solid rgba(96,165,250,0.6)',
          }}
        />
      ) : (
        <>
          <div className="absolute left-[3px] top-[2px] flex flex-col items-center leading-none" style={{ color: suitColor }}>
            <span style={{ fontSize, fontWeight: 700, lineHeight: 1 }}>{card.rank}</span>
            <span style={{ fontSize, lineHeight: 1 }}>{suit.symbol}</span>
          </div>
          <div
            className="absolute bottom-[2px] right-[3px] flex flex-col items-center leading-none"
            style={{ color: suitColor, transform: 'rotate(180deg)' }}
          >
            <span style={{ fontSize, fontWeight: 700, lineHeight: 1 }}>{card.rank}</span>
            <span style={{ fontSize, lineHeight: 1 }}>{suit.symbol}</span>
          </div>
          <div
            className="absolute inset-0 flex items-center justify-center"
            style={{ color: suitColor, opacity: 0.55, fontSize: width * 0.4 }}
          >
            {suit.symbol}
          </div>
        </>
      )}
    </div>
  );
}

/** نسخه‌ی فشرده برای نمایش تعداد کارت باقی‌مانده‌ی حریف - فقط پشت کارت. */
export function FaceDownStack({ count, cardWidth = 30, cardHeight = 42 }) {
  const shown = Math.min(count, 5);
  return (
    <div className="relative" style={{ width: cardWidth + shown * 6, height: cardHeight }}>
      {Array.from({ length: shown }).map((_, i) => (
        <PlayingCard
          key={i}
          card={{ id: `back${i}`, suit: 'SPADES', rank: '?' }}
          faceDown
          width={cardWidth}
          height={cardHeight}
          translateX={i * 6}
        />
      ))}
    </div>
  );
}
