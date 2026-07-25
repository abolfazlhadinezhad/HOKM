import apiClient from './client';

export const friendApi = {
  searchUsers: (q, limit) => apiClient.get('/friends/search', { params: { q, limit } }),
  listFriends: () => apiClient.get('/friends'),
  listIncoming: () => apiClient.get('/friends/requests/incoming'),
  listOutgoing: () => apiClient.get('/friends/requests/outgoing'),
  sendRequest: (receiverId) => apiClient.post('/friends/requests', { receiverId }),
  acceptRequest: (requestId) => apiClient.post(`/friends/requests/${requestId}/accept`),
  declineRequest: (requestId) => apiClient.post(`/friends/requests/${requestId}/decline`),
  cancelRequest: (requestId) => apiClient.delete(`/friends/requests/${requestId}`),
  removeFriend: (friendUserId) => apiClient.delete(`/friends/${friendUserId}`),
  blockUser: (userId) => apiClient.post('/friends/block', { userId }),
};
