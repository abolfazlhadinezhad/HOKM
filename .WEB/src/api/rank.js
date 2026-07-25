import apiClient from './client';

export const rankApi = {
  getSeason: () => apiClient.get('/rank/season'),
  getLeaderboard: (params = {}) => apiClient.get('/rank/leaderboard', { params }),
  getFriendsLeaderboard: (params = {}) => apiClient.get('/rank/leaderboard/friends', { params }),
  getMyRank: (gameType = 'HOKM') => apiClient.get('/rank/me', { params: { gameType } }),
  getUserRank: (userId, gameType = 'HOKM') => apiClient.get(`/rank/users/${userId}`, { params: { gameType } }),
};
