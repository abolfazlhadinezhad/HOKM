// سرویس شاپ - فاز ۱۰
// مسئولیت: لیست آیتم‌های قابل‌خرید (طرح کارت، تم میز، آواتار، ...)، خرید یک
// آیتم (کسر سکه/الماس از کیف‌پول + اضافه‌کردن به inventory کاربر)، و فعال‌سازی
// یک آیتم خریداری‌شده در پروفایل کاربر (شخصی‌سازی واقعی - همون فیلدهای
// active*ItemId که در Profile تعریف شدن).

const prisma = require('../config/prisma');
const walletService = require('./wallet.service');

class ShopError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'ShopError';
    this.statusCode = statusCode;
  }
}

// نگاشت هر دسته‌ی آیتم شاپ به فیلد متناظرش در Profile - برای وقتی که کاربر
// می‌خواد یک آیتم خریداری‌شده رو "فعال" کنه (بپوشه/استفاده کنه). دسته‌هایی که
// اینجا نیستن (مثلاً EMOTE، SOUND_EFFECT، WIN_ANIMATION) صرفاً در inventory
// جمع می‌شن و فعال‌سازی single-slot ندارن - در بازی از بین همه‌ی مالکیت‌شده‌ها انتخاب می‌شن.
const ACTIVATABLE_CATEGORY_TO_PROFILE_FIELD = {
  CARD_BACK: 'activeCardBackItemId',
  TABLE_THEME: 'activeTableThemeItemId',
  BACKGROUND: 'activeBackgroundItemId',
  AVATAR_FRAME: 'activeAvatarFrameItemId',
  USERNAME_COLOR: 'activeUsernameColorItemId',
};

/**
 * لیست آیتم‌های فعال شاپ رو برمی‌گردونه (isActive=true و در بازه‌ی
 * availableFrom/availableUntil در صورت وجود)، به‌همراه این‌که کاربر جاری
 * (اگه userId داده بشه) هر کدوم رو از قبل داره یا نه.
 */
async function listShopItems({ userId, category } = {}) {
  const now = new Date();

  const items = await prisma.shopItem.findMany({
    where: {
      isActive: true,
      ...(category ? { category } : {}),
      AND: [
        { OR: [{ availableFrom: null }, { availableFrom: { lte: now } }] },
        { OR: [{ availableUntil: null }, { availableUntil: { gte: now } }] },
      ],
    },
    orderBy: [{ category: 'asc' }, { createdAt: 'asc' }],
  });

  let ownedItemIds = new Set();
  if (userId) {
    const owned = await prisma.userInventoryItem.findMany({
      where: { userId, shopItemId: { in: items.map((i) => i.id) } },
      select: { shopItemId: true },
    });
    ownedItemIds = new Set(owned.map((o) => o.shopItemId));
  }

  return items.map((item) => ({
    id: item.id,
    name: item.name,
    description: item.description,
    category: item.category,
    priceCoin: item.priceCoin,
    priceGem: item.priceGem,
    imageUrl: item.imageUrl,
    isLimitedTime: item.isLimitedTime,
    availableUntil: item.availableUntil,
    owned: ownedItemIds.has(item.id),
  }));
}

/**
 * آیتم‌های موجود در inventory کاربر رو برمی‌گردونه، به‌همراه این‌که در حال
 * حاضر فعاله یا نه (بر اساس فیلدهای active*ItemId در Profile).
 */
async function getUserInventory({ userId }) {
  const [entries, profile] = await Promise.all([
    prisma.userInventoryItem.findMany({
      where: { userId },
      include: { shopItem: true },
      orderBy: { acquiredAt: 'desc' },
    }),
    prisma.profile.findUnique({ where: { userId } }),
  ]);

  return entries.map((entry) => {
    const profileField = ACTIVATABLE_CATEGORY_TO_PROFILE_FIELD[entry.shopItem.category];
    const isActive = profileField && profile ? profile[profileField] === entry.shopItemId : false;

    return {
      inventoryId: entry.id,
      shopItemId: entry.shopItemId,
      name: entry.shopItem.name,
      category: entry.shopItem.category,
      imageUrl: entry.shopItem.imageUrl,
      acquiredAt: entry.acquiredAt,
      source: entry.source,
      isActive,
    };
  });
}

/**
 * خرید یک آیتم شاپ: کسر ارز از کیف‌پول (اولویت با سکه اگه priceCoin موجود
 * باشه؛ کلاینت می‌تونه صراحتاً currencyType بخواد) + ثبت مالکیت در
 * UserInventoryItem. اتمی (یک $transaction) - یا هر دو انجام می‌شن یا هیچ‌کدوم.
 *
 * @param {object} params
 * @param {string} params.userId
 * @param {string} params.shopItemId
 * @param {'COIN'|'GEM'} [params.currencyType] - اگه آیتم با هر دو ارز قابل‌خریده و
 *   کاربر می‌خواد مشخص کنه با کدوم بخره. اگه ندی، هر ارزی که آیتم قیمت داشته باشه
 *   استفاده می‌شه (ترجیح با سکه اگه هر دو قیمت داشته باشه).
 */
async function purchaseItem({ userId, shopItemId, currencyType }) {
  const item = await prisma.shopItem.findUnique({ where: { id: shopItemId } });
  if (!item || !item.isActive) {
    throw new ShopError('آیتم پیدا نشد یا دیگه در دسترس نیست', 404);
  }

  const alreadyOwned = await prisma.userInventoryItem.findUnique({
    where: { userId_shopItemId: { userId, shopItemId } },
  });
  if (alreadyOwned) {
    throw new ShopError('این آیتم قبلاً خریداری شده', 409);
  }

  // تعیین این‌که با کدوم ارز خریداری بشه
  let resolvedCurrency = currencyType;
  if (!resolvedCurrency) {
    resolvedCurrency = item.priceCoin != null ? 'COIN' : 'GEM';
  }

  const price = resolvedCurrency === 'COIN' ? item.priceCoin : item.priceGem;
  if (price == null) {
    throw new ShopError(`این آیتم با ${resolvedCurrency === 'COIN' ? 'سکه' : 'الماس'} قابل‌خرید نیست`, 400);
  }

  const result = await prisma.$transaction(async (tx) => {
    const { wallet } = await walletService.debit(
      {
        userId,
        currencyType: resolvedCurrency,
        amount: price,
        type: 'SPEND_SHOP',
        metadata: { shopItemId, itemName: item.name },
      },
      tx,
    );

    const inventoryEntry = await tx.userInventoryItem.create({
      data: { userId, shopItemId, source: 'PURCHASE' },
    });

    return { wallet, inventoryEntry };
  });

  return {
    item,
    inventoryId: result.inventoryEntry.id,
    coinBalance: result.wallet.coinBalance,
    gemBalance: result.wallet.gemBalance,
  };
}

/**
 * یک آیتم مالکیت‌شده رو در پروفایل کاربر "فعال" می‌کنه (مثلاً به‌عنوان طرح
 * پشت کارت جاری انتخابش می‌کنه). فقط دسته‌هایی که یک active-slot در Profile
 * دارن قابل فعال‌سازی‌ان (نگاه کن به ACTIVATABLE_CATEGORY_TO_PROFILE_FIELD).
 */
async function activateItem({ userId, shopItemId }) {
  const owned = await prisma.userInventoryItem.findUnique({
    where: { userId_shopItemId: { userId, shopItemId } },
    include: { shopItem: true },
  });
  if (!owned) {
    throw new ShopError('این آیتم رو نداری - اول باید بخریش', 403);
  }

  const profileField = ACTIVATABLE_CATEGORY_TO_PROFILE_FIELD[owned.shopItem.category];
  if (!profileField) {
    throw new ShopError('این نوع آیتم قابل‌فعال‌سازی نیست', 400);
  }

  const updatedProfile = await prisma.profile.upsert({
    where: { userId },
    update: { [profileField]: shopItemId },
    create: { userId, [profileField]: shopItemId },
  });

  return updatedProfile;
}

module.exports = {
  ShopError,
  ACTIVATABLE_CATEGORY_TO_PROFILE_FIELD,
  listShopItems,
  getUserInventory,
  purchaseItem,
  activateItem,
};
