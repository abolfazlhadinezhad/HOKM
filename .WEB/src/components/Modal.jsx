export function Modal({ open, onClose, children, dismissible = true }) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6 animate-fade-in"
      onClick={() => dismissible && onClose?.()}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-dark-800 p-5 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
