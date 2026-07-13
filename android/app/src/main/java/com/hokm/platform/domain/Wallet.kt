package com.hokm.platform.domain

/** موجودی کیف‌پول کاربر - خروجی GET /api/wallet/me. */
data class WalletSummary(
    val coinBalance: Int,
    val gemBalance: Int,
)

/** نوع ارز - همون enum CurrencyType سمت سرور. */
enum class CurrencyType {
    COIN,
    GEM;

    companion object {
        fun fromRaw(raw: String?): CurrencyType = entries.find { it.name == raw } ?: COIN
    }
}

/** یک ردیف از تاریخچه‌ی تراکنش‌های کیف‌پول. */
data class WalletTransaction(
    val id: String,
    val currencyType: CurrencyType,
    val amount: Int, // مثبت = واریز، منفی = برداشت
    val type: String,
    val balanceAfter: Int,
    val createdAt: String,
) {
    val isCredit: Boolean get() = amount > 0

    /** توضیح فارسی نوع تراکنش برای نمایش در UI - اگه نوع ناشناخته بود، خودِ type خام برمی‌گرده. */
    val displayLabel: String
        get() = when (type) {
            "EARN_DAILY_LOGIN" -> "جایزه‌ی روزانه"
            "EARN_MATCH_REWARD" -> "پاداش بازی"
            "EARN_AD_REWARD" -> "تماشای تبلیغ"
            "EARN_QUEST" -> "پاداش چالش"
            "EARN_REFERRAL" -> "دعوت دوستان"
            "PURCHASE_IAP" -> "خرید الماس"
            "SPEND_SHOP" -> "خرید از شاپ"
            "SPEND_RANKED_ENTRY" -> "ورودی بازی رنک"
            "SPEND_GEM_TO_COIN" -> "تبدیل الماس به سکه"
            "ADMIN_ADJUSTMENT" -> "اصلاح توسط مدیریت"
            else -> type
        }
}

/** صفحه‌ی تاریخچه‌ی تراکنش‌ها (برای پیجینیشن ساده در UI). */
data class WalletTransactionPage(
    val transactions: List<WalletTransaction>,
    val total: Int,
    val limit: Int,
    val offset: Int,
) {
    val hasMore: Boolean get() = offset + transactions.size < total
}

/** وضعیت جایزه‌ی روزانه‌ی کاربر - خروجی GET /api/daily-reward/status. */
data class DailyRewardStatus(
    val claimedToday: Boolean,
    val currentStreak: Int,
    val nextRewardCoin: Int,
    val nextStreakDay: Int,
    val todayRewardCoin: Int?,
)

/** نتیجه‌ی claim کردن جایزه‌ی روزانه - خروجی POST /api/daily-reward/claim. */
data class DailyRewardClaim(
    val rewardCoin: Int,
    val streakDay: Int,
    val coinBalance: Int,
    val gemBalance: Int,
)

/** دسته‌بندی آیتم‌های شاپ - همون enum ShopItemCategory سمت سرور. */
enum class ShopItemCategory {
    CARD_BACK,
    TABLE_THEME,
    BACKGROUND,
    AVATAR_FRAME,
    AVATAR,
    USERNAME_COLOR,
    EMOTE,
    SOUND_EFFECT,
    WIN_ANIMATION;

    /** نام فارسی دسته برای نمایش در تب‌های شاپ. */
    val displayName: String
        get() = when (this) {
            CARD_BACK -> "پشت کارت"
            TABLE_THEME -> "تم میز"
            BACKGROUND -> "پس‌زمینه"
            AVATAR_FRAME -> "قاب آواتار"
            AVATAR -> "آواتار"
            USERNAME_COLOR -> "رنگ اسم"
            EMOTE -> "استیکر"
            SOUND_EFFECT -> "افکت صدا"
            WIN_ANIMATION -> "انیمیشن برد"
        }

    /**
     * آیا این دسته یک «اسلات فعال» در پروفایل داره (قابل فعال‌سازی با شاپ.activate)؟
     * دسته‌هایی مثل EMOTE/SOUND_EFFECT/WIN_ANIMATION/AVATAR فقط جمع می‌شن، فعال‌سازی
     * تکی ندارن (نگاه کن به توضیح ACTIVATABLE_CATEGORY_TO_PROFILE_FIELD سمت بک‌اند).
     */
    val isActivatable: Boolean
        get() = this in setOf(CARD_BACK, TABLE_THEME, BACKGROUND, AVATAR_FRAME, USERNAME_COLOR)

    companion object {
        fun fromRaw(raw: String?): ShopItemCategory = entries.find { it.name == raw } ?: CARD_BACK
    }
}

/** یک آیتم قابل‌خرید شاپ. */
data class ShopItem(
    val id: String,
    val name: String,
    val description: String?,
    val category: ShopItemCategory,
    val priceCoin: Int?,
    val priceGem: Int?,
    val imageUrl: String?,
    val isLimitedTime: Boolean,
    val availableUntil: String?,
    val owned: Boolean,
) {
    /** آیا این آیتم اصلاً قابل‌خریده (حداقل با یکی از دو ارز قیمت داره)؟ */
    val isPurchasable: Boolean get() = priceCoin != null || priceGem != null
}

/** یک آیتم مالکیت‌شده در inventory کاربر. */
data class InventoryItem(
    val inventoryId: String,
    val shopItemId: String,
    val name: String,
    val category: ShopItemCategory,
    val imageUrl: String?,
    val acquiredAt: String,
    val source: String?,
    val isActive: Boolean,
)

/** یک بسته‌ی قابل‌خرید الماس با پول واقعی (زرین‌پال). */
data class GemPackage(
    val id: String,
    val name: String,
    val gemAmount: Int,
    val priceToman: Int,
)

/** نتیجه‌ی POST /api/payment/request - آدرس درگاه برای باز کردن در WebView. */
data class PaymentRequestResult(
    val orderId: String,
    val authority: String,
    val paymentUrl: String,
)

/**
 * پاداش سکه‌ای که یک بازیکن بعد از پایان بازی گرفته - قسمتی از payload سوکت
 * game:match_over (فیلد coinRewards). فقط بازیکنان انسانی (نه ربات‌ها، نه کسی
 * که بازی رو رها کرده) این پاداش رو می‌گیرن.
 */
data class CoinReward(
    val userId: String,
    val seat: Int,
    val coinAwarded: Int,
    val coinBalance: Int,
)