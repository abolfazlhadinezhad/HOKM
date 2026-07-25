export function ChatBubble({ message }) {
  return (
    <div className={`flex ${message.isMine ? 'justify-start' : 'justify-end'}`}>
      <div
        className={`max-w-[75%] rounded-2xl px-3.5 py-2 text-sm ${
          message.isMine ? 'bg-blue-600 text-white' : 'bg-white/[0.08] text-light-100'
        }`}
      >
        {!message.isMine && message.senderDisplayName && (
          <div className="mb-0.5 text-xs font-semibold text-blue-300">{message.senderDisplayName}</div>
        )}
        <div>{message.body}</div>
      </div>
    </div>
  );
}

export function ChatComposer({ value, onChange, onSend, disabled, placeholder = 'پیام بنویس...' }) {
  return (
    <div className="flex items-center gap-2 border-t border-white/10 px-3 py-2.5">
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            onSend();
          }
        }}
        placeholder={placeholder}
        className="flex-1 rounded-full bg-white/[0.06] px-4 py-2.5 text-light-100 outline-none focus:bg-white/[0.09]"
      />
      <button
        onClick={onSend}
        disabled={disabled || !value.trim()}
        className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-600 text-white disabled:opacity-40"
      >
        ➤
      </button>
    </div>
  );
}
