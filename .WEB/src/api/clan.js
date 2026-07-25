import apiClient from './client';

export const clanApi = {
  create: (name, tag, description) => apiClient.post('/clans', { name, tag, description }),
  search: (q, limit) => apiClient.get('/clans/search', { params: { q, limit } }),
  getMyClan: () => apiClient.get('/clans/me'),
  getDetails: (clanId) => apiClient.get(`/clans/${clanId}`),
  join: (clanId) => apiClient.post(`/clans/${clanId}/join`),
  leave: () => apiClient.post('/clans/leave'),
  kickMember: (targetUserId) => apiClient.post(`/clans/members/${targetUserId}/kick`),
  setMemberRole: (targetUserId, role) => apiClient.post(`/clans/members/${targetUserId}/role`, { role }),
  transferLeadership: (targetUserId) => apiClient.post(`/clans/members/${targetUserId}/transfer-leadership`),
  getWeeklyLeaderboard: (limit) => apiClient.get('/clans/leaderboard/weekly', { params: { limit } }),
  getClanWeeklyScore: (clanId) => apiClient.get(`/clans/${clanId}/weekly-score`),
};
