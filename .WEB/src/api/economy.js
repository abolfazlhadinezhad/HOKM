import apiClient from './client';

export const walletApi = {
  getMyWallet: () => apiClient.get('/wallet/me'),
  getTransactions: (params = {}) => apiClient.get('/wallet/transactions', { params }),
};

export const dailyRewardApi = {
  getStatus: () => apiClient.get('/daily-reward/status'),
  claim: () => apiClient.post('/daily-reward/claim'),
};

export const shopApi = {
  listItems: (category) => apiClient.get('/shop/items', { params: category ? { category } : {} }),
  getInventory: () => apiClient.get('/shop/inventory'),
  purchase: (shopItemId, currencyType) => apiClient.post('/shop/purchase', { shopItemId, currencyType }),
  activate: (shopItemId) => apiClient.post('/shop/activate', { shopItemId }),
};

export const paymentApi = {
  listGemPackages: () => apiClient.get('/payment/gem-packages'),
  createPaymentRequest: (gemPackageId) => apiClient.post('/payment/request', { gemPackageId }),
};
