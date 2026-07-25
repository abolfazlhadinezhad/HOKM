import apiClient from './client';

export const authApi = {
  guestLogin: (deviceId) => apiClient.post('/auth/guest', { deviceId }),
  linkPhone: (phoneNumber, code) => apiClient.post('/auth/link-phone', { phoneNumber, code }),
  requestOtp: (phoneNumber) => apiClient.post('/auth/request-otp', { phoneNumber }),
  verifyOtp: (phoneNumber, code) => apiClient.post('/auth/verify-otp', { phoneNumber, code }),
  refresh: (refreshToken) => apiClient.post('/auth/refresh', { refreshToken }),
  logout: (refreshToken) => apiClient.post('/auth/logout', { refreshToken }),
  me: () => apiClient.get('/auth/me'),
};
