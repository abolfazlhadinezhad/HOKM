import { useEffect } from 'react';
import { socketBus } from '../socket/socketManager';

/**
 * به یک رویداد socketBus گوش می‌ده و در unmount خودکار پاک‌سازی می‌کنه.
 * اگه handler خودش یک تابع cleanup برگردونه (مثلاً یک setTimeout که با
 * clearTimeout پاک می‌شه - دقیقاً مثل الگوی useEffect)، قبل از اجرای دوباره‌ی
 * handler برای رویداد بعدی، و همچنین موقع unmount، خودکار صدا زده می‌شه.
 * بدون این، اگه یک رویداد جدید قبل از تموم شدن timeout رویداد قبلی برسه،
 * timeout قدیمی هرگز پاک نمی‌شد و بعداً state تازه‌تر رو زیر پا می‌ذاشت.
 */
export function useSocketEvent(event, handler, deps = []) {
  useEffect(() => {
    let cleanup;
    const wrapped = (payload) => {
      if (typeof cleanup === 'function') cleanup();
      cleanup = handler(payload);
    };
    const off = socketBus.on(event, wrapped);
    return () => {
      off();
      if (typeof cleanup === 'function') cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
