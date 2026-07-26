// معادل Card.kt
export const SUITS = {
  SPADES: { symbol: '\u2660', faLabel: 'پیک', color: 'black' },
  HEARTS: { symbol: '\u2665', faLabel: 'دل', color: 'red' },
  DIAMONDS: { symbol: '\u2666', faLabel: 'خشت', color: 'red' },
  CLUBS: { symbol: '\u2663', faLabel: 'گشنیز', color: 'black' },
};

export const RANK_LABELS_FA = {
  2: '۲', 3: '۳', 4: '۴', 5: '۵', 6: '۶', 7: '۷', 8: '۸', 9: '۹', 10: '۱۰',
  J: 'سرباز', Q: 'بی‌بی', K: 'شاه', A: 'آس',
};

// معادل RankTier در Rank.kt
export const RANK_TIERS = {
  BRONZE: { faLabel: 'برنزی', color: '#CD7F32' },
  SILVER: { faLabel: 'نقره‌ای', color: '#AAB2BD' },
  GOLD: { faLabel: 'طلایی', color: '#F5C518' },
  DIAMOND: { faLabel: 'الماس', color: '#5EEAD4' },
  MASTER: { faLabel: 'استاد', color: '#EF4444' },
};

export function tierInfo(tier) {
  return RANK_TIERS[tier] || RANK_TIERS.BRONZE;
}

// ترتیب صعودی لیگ‌ها - معادل ordinal در enum class RankTier سمت اندروید.
// سرور didPromote/didDemote رو نمی‌فرسته (فقط tierBefore/tierAfter خام) -
// این ترتیب باید دقیقاً با ترتیب enum اندروید یکی باشه تا مقایسه‌ی ارتقا/افت
// درست دربیاد.
export const TIER_ORDER = ['BRONZE', 'SILVER', 'GOLD', 'DIAMOND', 'MASTER'];

export function tierOrdinal(tier) {
  const index = TIER_ORDER.indexOf(tier);
  return index === -1 ? 0 : index;
}

// معادل ClanRole در Clan.kt
export const CLAN_ROLES = {
  LEADER: 'رهبر',
  DEPUTY: 'معاون',
  MEMBER: 'عضو',
};

// معادل ShopItemCategory در Wallet.kt
export const SHOP_CATEGORIES = {
  CARD_BACK: 'پشت کارت',
  TABLE_THEME: 'تم میز',
  BACKGROUND: 'پس‌زمینه',
  AVATAR_FRAME: 'قاب آواتار',
  AVATAR: 'آواتار',
  USERNAME_COLOR: 'رنگ اسم',
  EMOTE: 'استیکر',
  SOUND_EFFECT: 'افکت صدا',
  WIN_ANIMATION: 'انیمیشن برد',
};

export const ACTIVATABLE_CATEGORIES = new Set([
  'CARD_BACK', 'TABLE_THEME', 'BACKGROUND', 'AVATAR_FRAME', 'USERNAME_COLOR',
]);

// معادل WalletTransaction.displayLabel در Wallet.kt
export const TRANSACTION_LABELS = {
  EARN_DAILY_LOGIN: 'جایزه‌ی روزانه',
  EARN_MATCH_REWARD: 'پاداش بازی',
  EARN_AD_REWARD: 'تماشای تبلیغ',
  EARN_QUEST: 'پاداش چالش',
  EARN_REFERRAL: 'دعوت دوستان',
  PURCHASE_IAP: 'خرید الماس',
  SPEND_SHOP: 'خرید از شاپ',
  SPEND_RANKED_ENTRY: 'ورودی بازی رنک',
  SPEND_GEM_TO_COIN: 'تبدیل الماس به سکه',
  ADMIN_ADJUSTMENT: 'اصلاح توسط مدیریت',
};

export function transactionLabel(type) {
  return TRANSACTION_LABELS[type] || type;
}

export const QUEUE_TYPES = {
  RANKED: 'رنک',
  CASUAL: 'کژوال',
};

// ترتیب قدرت کارت‌ها - از کم به زیاد
export const RANK_ORDER = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export function cardPower(rank) {
  return RANK_ORDER.indexOf(rank);
}

// حروف فارسی صندلی نسبی (شما، راست، روبرو، چپ)
export function relativeSeatLabel(seat, yourSeat) {
  if (yourSeat < 0) return `صندلی ${seat}`;
  const diff = (seat - yourSeat + 4) % 4;
  return ['شما', 'راست', 'روبرو', 'چپ'][diff];
}
