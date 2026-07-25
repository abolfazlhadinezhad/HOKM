const ACCESS_KEY = 'hokm_access_token';
const REFRESH_KEY = 'hokm_refresh_token';

export function getAccessToken() {
  return localStorage.getItem(ACCESS_KEY);
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_KEY);
}

export function setTokens(accessToken, refreshToken) {
  if (accessToken) localStorage.setItem(ACCESS_KEY, accessToken);
  if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function clearTokens() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

export function hasTokens() {
  return Boolean(getAccessToken());
}

// deviceId پایدار برای ورود مهمان - دقیقاً همون نقشی که deviceId اندروید داره:
// اگه قبلاً یک‌بار ساخته شده، همون رو نگه می‌داریم تا کاربر با رفرش صفحه
// حساب مهمان جدید نگیره.
const DEVICE_ID_KEY = 'hokm_device_id';
export function getOrCreateDeviceId() {
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id = 'web-' + crypto.randomUUID();
    localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}
