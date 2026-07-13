// تست‌های unit برای shop.service.js (فاز ۱۰)

jest.mock('../config/prisma', () => ({
  shopItem: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
  },
  userInventoryItem: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
  },
  profile: {
    findUnique: jest.fn(),
    upsert: jest.fn(),
  },
  $transaction: jest.fn(),
}));

jest.mock('../services/wallet.service', () => ({
  debit: jest.fn(),
}));

const prisma = require('../config/prisma');
const walletService = require('../services/wallet.service');
const shopService = require('../services/shop.service');

beforeEach(() => {
  jest.clearAllMocks();
});

describe('shop.service — listShopItems', () => {
  test('بدون userId: owned همیشه false هست و query مالکیت زده نمی‌شه', async () => {
    prisma.shopItem.findMany.mockResolvedValue([
      { id: 'item1', name: 'کارت طلایی', category: 'CARD_BACK', priceCoin: 100, priceGem: null, isLimitedTime: false },
    ]);

    const items = await shopService.listShopItems({});
    expect(items[0].owned).toBe(false);
    expect(prisma.userInventoryItem.findMany).not.toHaveBeenCalled();
  });

  test('با userId: آیتم‌های مالکیت‌شده owned=true می‌شن', async () => {
    prisma.shopItem.findMany.mockResolvedValue([
      { id: 'item1', name: 'کارت طلایی', category: 'CARD_BACK', priceCoin: 100, priceGem: null, isLimitedTime: false },
      { id: 'item2', name: 'میز چوبی', category: 'TABLE_THEME', priceCoin: 200, priceGem: null, isLimitedTime: false },
    ]);
    prisma.userInventoryItem.findMany.mockResolvedValue([{ shopItemId: 'item1' }]);

    const items = await shopService.listShopItems({ userId: 'u1' });
    expect(items.find((i) => i.id === 'item1').owned).toBe(true);
    expect(items.find((i) => i.id === 'item2').owned).toBe(false);
  });
});

describe('shop.service — purchaseItem', () => {
  test('خرید موفق با سکه: debit و ثبت inventory اتمی انجام می‌شه', async () => {
    prisma.shopItem.findUnique.mockResolvedValue({
      id: 'item1', name: 'کارت طلایی', isActive: true, priceCoin: 300, priceGem: null,
    });
    prisma.userInventoryItem.findUnique.mockResolvedValue(null);

    prisma.$transaction.mockImplementation(async (fn) => {
      const tx = {
        userInventoryItem: { create: jest.fn().mockResolvedValue({ id: 'inv1' }) },
      };
      walletService.debit.mockResolvedValue({ wallet: { coinBalance: 700, gemBalance: 0 } });
      return fn(tx);
    });

    const result = await shopService.purchaseItem({ userId: 'u1', shopItemId: 'item1' });

    expect(walletService.debit).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1', currencyType: 'COIN', amount: 300, type: 'SPEND_SHOP' }),
      expect.anything(),
    );
    expect(result.coinBalance).toBe(700);
  });

  test('آیتمی که فقط با الماس قابل‌خریده و currencyType مشخص نشده: خودکار GEM انتخاب می‌شه', async () => {
    prisma.shopItem.findUnique.mockResolvedValue({
      id: 'item2', name: 'قاب الماسی', isActive: true, priceCoin: null, priceGem: 20,
    });
    prisma.userInventoryItem.findUnique.mockResolvedValue(null);
    prisma.$transaction.mockImplementation(async (fn) => {
      const tx = { userInventoryItem: { create: jest.fn().mockResolvedValue({ id: 'inv2' }) } };
      walletService.debit.mockResolvedValue({ wallet: { coinBalance: 0, gemBalance: 5 } });
      return fn(tx);
    });

    await shopService.purchaseItem({ userId: 'u1', shopItemId: 'item2' });

    expect(walletService.debit).toHaveBeenCalledWith(
      expect.objectContaining({ currencyType: 'GEM', amount: 20 }),
      expect.anything(),
    );
  });

  test('آیتم قبلاً خریداری‌شده: ShopError با statusCode 409', async () => {
    prisma.shopItem.findUnique.mockResolvedValue({ id: 'item1', isActive: true, priceCoin: 300 });
    prisma.userInventoryItem.findUnique.mockResolvedValue({ id: 'already-owned' });

    await expect(
      shopService.purchaseItem({ userId: 'u1', shopItemId: 'item1' }),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  test('آیتم پیدا نشد یا غیرفعاله: ShopError با statusCode 404', async () => {
    prisma.shopItem.findUnique.mockResolvedValue(null);
    await expect(
      shopService.purchaseItem({ userId: 'u1', shopItemId: 'not-exist' }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test('درخواست خرید با ارزی که آیتم قیمت نداره: خطای 400', async () => {
    prisma.shopItem.findUnique.mockResolvedValue({ id: 'item1', isActive: true, priceCoin: 300, priceGem: null });
    prisma.userInventoryItem.findUnique.mockResolvedValue(null);

    await expect(
      shopService.purchaseItem({ userId: 'u1', shopItemId: 'item1', currencyType: 'GEM' }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('shop.service — activateItem', () => {
  test('آیتم مالکیت‌شده رو در پروفایل فعال می‌کنه', async () => {
    prisma.userInventoryItem.findUnique.mockResolvedValue({
      id: 'inv1', shopItemId: 'item1', shopItem: { category: 'CARD_BACK' },
    });
    prisma.profile.upsert.mockResolvedValue({ userId: 'u1', activeCardBackItemId: 'item1' });

    const profile = await shopService.activateItem({ userId: 'u1', shopItemId: 'item1' });

    expect(prisma.profile.upsert).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      update: { activeCardBackItemId: 'item1' },
      create: { userId: 'u1', activeCardBackItemId: 'item1' },
    });
    expect(profile.activeCardBackItemId).toBe('item1');
  });

  test('آیتمی که مالک نیست: خطای 403', async () => {
    prisma.userInventoryItem.findUnique.mockResolvedValue(null);
    await expect(
      shopService.activateItem({ userId: 'u1', shopItemId: 'not-owned' }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('دسته‌ای که قابل‌فعال‌سازی نیست (مثلاً EMOTE): خطای 400', async () => {
    prisma.userInventoryItem.findUnique.mockResolvedValue({
      id: 'inv2', shopItemId: 'item2', shopItem: { category: 'EMOTE' },
    });
    await expect(
      shopService.activateItem({ userId: 'u1', shopItemId: 'item2' }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
