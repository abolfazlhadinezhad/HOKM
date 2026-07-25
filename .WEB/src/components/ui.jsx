export function Spinner({ size = 24, className = '' }) {
  return (
    <div
      className={`animate-spin rounded-full border-2 border-light-300/30 border-t-blue-500 ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

export function FullScreenLoader() {
  return (
    <div className="flex h-full w-full items-center justify-center bg-dark-900">
      <Spinner size={36} />
    </div>
  );
}

export function ErrorBanner({ message, className = '' }) {
  if (!message) return null;
  return (
    <div
      className={`flex items-center gap-2 rounded-xl bg-accentred-500/15 px-3.5 py-2.5 text-sm text-accentred-400 animate-fade-in ${className}`}
    >
      <span className="material-icon">⚠️</span>
      <span>{message}</span>
    </div>
  );
}

export function Button({ children, variant = 'primary', className = '', disabled, ...props }) {
  const base = 'rounded-xl font-semibold transition active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100';
  const variants = {
    primary: 'bg-blue-600 hover:bg-blue-700 text-white shadow-glow',
    ghost: 'bg-white/5 hover:bg-white/10 text-light-100',
    outline: 'border border-white/15 hover:bg-white/5 text-light-100',
    danger: 'bg-accentred-500 hover:bg-accentred-500/90 text-white',
    success: 'bg-accentgreen-500 hover:bg-accentgreen-500/90 text-white',
  };
  return (
    <button className={`${base} ${variants[variant]} ${className}`} disabled={disabled} {...props}>
      {children}
    </button>
  );
}

export function Card({ children, className = '', onClick }) {
  return (
    <div
      onClick={onClick}
      className={`rounded-2xl bg-white/[0.04] border border-white/[0.06] ${onClick ? 'cursor-pointer hover:bg-white/[0.06]' : ''} ${className}`}
    >
      {children}
    </div>
  );
}

export function Avatar({ username, size = 44, className = '' }) {
  const initial = username?.charAt(0)?.toUpperCase() || '?';
  return (
    <div
      className={`flex items-center justify-center rounded-full bg-blue-600 font-bold text-white ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {initial}
    </div>
  );
}

export function EmptyState({ icon = '📭', title, subtitle }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-16 text-center text-light-300">
      <div className="text-4xl">{icon}</div>
      {title && <div className="font-semibold text-light-200">{title}</div>}
      {subtitle && <div className="text-sm">{subtitle}</div>}
    </div>
  );
}

export function CoinBadge({ amount }) {
  return (
    <div className="flex items-center gap-1 rounded-full bg-accentyellow-400/15 px-2.5 py-1 text-sm font-bold text-accentyellow-400">
      <span>🪙</span>
      <span>{amount ?? '—'}</span>
    </div>
  );
}

export function GemBadge({ amount }) {
  return (
    <div className="flex items-center gap-1 rounded-full bg-blue-500/15 px-2.5 py-1 text-sm font-bold text-blue-400">
      <span>💎</span>
      <span>{amount ?? '—'}</span>
    </div>
  );
}
