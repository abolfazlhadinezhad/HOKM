import { SUITS } from '../../utils/domain';

export function FeltTableBackground({ children }) {
  return (
    <div
      className="relative h-full w-full"
      style={{ background: 'linear-gradient(180deg, #0B1220, #0F172A)' }}
    >
      <div
        className="absolute inset-2 rounded-[45%] sm:mx-2 my-6"
        style={{
          boxShadow: '0 24px 48px -8px rgba(0,0,0,0.8)',
          background: 'radial-gradient(circle, #1F6E4A, #124A31 60%, #0A2E1E 100%)',
          border: '6px solid #3B2415',
        }}
      />
      {children}
    </div>
  );
}

export function TurnGlow({ active }) {
  return (
    <div
      className={`pointer-events-none absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full transition-all duration-500 ${
        active ? 'animate-turn-pulse' : ''
      }`}
      style={{
        opacity: active ? 1 : 0,
        transform: `translate(-50%, -50%) scale(${active ? 1 : 0.7})`,
        background: 'radial-gradient(circle, rgba(250,204,21,0.55), transparent 70%)',
      }}
    />
  );
}

export function OpponentPod({ seatLabel, username, cardCount, isHakem, isTurn, horizontal = false, isBot = false }) {
  const avatar = (
    <div className="relative flex items-center justify-center">
      <TurnGlow active={isTurn} />
      <div
        className="relative flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-dark-700 to-dark-800 text-base font-bold text-light-100 transition-all duration-300 ease-out"
        style={{
          boxShadow: isTurn ? '0 10px 20px -4px rgba(0,0,0,0.6)' : '0 3px 6px -2px rgba(0,0,0,0.5)',
          border: isTurn ? '2px solid #FACC15' : '1px solid rgba(255,255,255,0.15)',
          transform: isTurn ? 'scale(1.08) translateY(-2px)' : 'scale(1) translateY(0)',
        }}
      >
        {seatLabel}
      </div>
    </div>
  );

  const meta = (
    <div className="flex flex-col items-center text-center">
      <div className="flex items-center gap-1">
        {isBot && <span className="text-[10px]">🤖</span>}
        <span className="max-w-[80px] truncate text-xs text-light-100">{username || 'در انتظار...'}</span>
      </div>
      <div className="flex items-center gap-1">
        {isHakem && <span className="text-xs font-bold text-accentyellow-400">حاکم</span>}
        {cardCount > 0 && <span className="text-[10px] text-light-300">🂠×{cardCount}</span>}
      </div>
    </div>
  );

  if (horizontal) {
    return (
      <div className="flex items-center gap-2">
        {avatar}
        {meta}
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-1">
      {avatar}
      {meta}
    </div>
  );
}

export function HokmBadge({ suit }) {
  if (!suit) return null;
  const info = SUITS[suit] || SUITS.SPADES;
  const color = info.color === 'red' ? '#DC2626' : '#0F172A';
  return (
    <div
      key={suit}
      className="flex items-center gap-1 rounded-full bg-white px-2.5 py-1 animate-badge-pop"
      style={{ boxShadow: '0 4px 12px -2px rgba(0,0,0,0.4)' }}
    >
      <span style={{ color }} className="text-base font-bold">
        {info.symbol}
      </span>
      <span className="text-xs font-medium" style={{ color: '#111827' }}>
        حکم: {info.faLabel}
      </span>
    </div>
  );
}
