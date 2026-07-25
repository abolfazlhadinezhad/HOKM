import { create } from 'zustand';
import { authApi } from '../api/auth';
import { setTokens, clearTokens, hasTokens, getOrCreateDeviceId, getRefreshToken } from '../utils/tokenStorage';
import { socketManager } from '../socket/socketManager';

export const useAuthStore = create((set, get) => ({
  user: null,
  isReady: false,
  isLoading: false,
  error: null,

  /** ورود مهمان خودکار موقع باز شدن اپ - اگه توکن موجود نباشه. */
  bootstrap: async () => {
    set({ isLoading: true });
    if (hasTokens()) {
      try {
        const { data } = await authApi.me();
        set({ user: data.user, isReady: true });
        socketManager.connect();
        return;
      } catch {
        clearTokens();
      }
    }
    try {
      const deviceId = getOrCreateDeviceId();
      const { data } = await authApi.guestLogin(deviceId);
      setTokens(data.accessToken, data.refreshToken);
      set({ user: data.user });
      socketManager.connect();
    } catch (err) {
      set({ error: err.message });
    } finally {
      set({ isReady: true });
    }
  },

  refreshMe: async () => {
    try {
      const { data } = await authApi.me();
      set({ user: data.user });
    } catch {
      // بی‌صدا - سشن ممکنه منقضی شده باشه
    }
  },

  requestOtp: async (phoneNumber) => {
    set({ isLoading: true, error: null });
    try {
      const { data } = await authApi.requestOtp(phoneNumber);
      return data;
    } catch (err) {
      set({ error: err.response?.data?.error || err.message });
      throw err;
    } finally {
      set({ isLoading: false });
    }
  },

  linkPhone: async (phoneNumber, code) => {
    set({ isLoading: true, error: null });
    try {
      const { data } = await authApi.linkPhone(phoneNumber, code);
      set({ user: data.user });
      return data;
    } catch (err) {
      set({ error: err.response?.data?.error || err.message });
      throw err;
    } finally {
      set({ isLoading: false });
    }
  },

  logout: async () => {
    const refreshToken = getRefreshToken();
    try {
      if (refreshToken) await authApi.logout(refreshToken);
    } catch {
      // ignore
    }
    clearTokens();
    socketManager.disconnect();
    set({ user: null, isReady: false });
    await get().bootstrap();
  },
}));