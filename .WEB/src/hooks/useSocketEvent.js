import { useEffect } from 'react';
import { socketBus } from '../socket/socketManager';

/** به یک رویداد socketBus گوش می‌ده و در unmount خودکار پاک‌سازی می‌کنه. */
export function useSocketEvent(event, handler, deps = []) {
  useEffect(() => {
    const off = socketBus.on(event, handler);
    return off;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
