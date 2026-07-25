import apiClient from './client';

export const chatApi = {
  listRecentConversations: (limit = 30) => apiClient.get('/chat/direct', { params: { limit } }),
  getDirectHistory: (otherUserId, params = {}) => apiClient.get(`/chat/direct/${otherUserId}`, { params }),
  getClanHistory: (clanId, params = {}) => apiClient.get(`/chat/clan/${clanId}`, { params }),
};

export const voiceApi = {
  getIceServers: () => apiClient.get('/voice/ice-servers'),
};
