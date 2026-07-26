package com.hokm.platform.data.remote

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Query

// ============================================================================
// کیف‌پول
// ============================================================================

data class WalletSummaryDto(
    val coinBalance: Int,
    val gemBalance: Int,
    val updatedAt: String?,
)

data class TransactionDto(
    val id: String,
    val currencyType: String, // "COIN" | "GEM"
    val amount: Int, // مثبت = واریز، منفی = برداشت
    val type: String, // یکی از مقادیر enum TransactionType سمت سرور
    val balanceAfter: Int,
    val createdAt: String,
)

data class TransactionHistoryDto(
    val transactions: List<TransactionDto>,
    val total: Int,
    val limit: Int,
    val offset: Int,
)

// ============================================================================
// جایزه‌ی روزانه
// ============================================================================

data class DailyRewardStatusDto(
    val claimedToday: Boolean,
    val currentStreak: Int,
    val nextRewardCoin: Int,
    val nextStreakDay: Int,
    val todayRewardCoin: Int?,
)

data class DailyRewardClaimDto(
    val rewardCoin: Int,
    val streakDay: Int,
    val coinBalance: Int,
    val gemBalance: Int,
)

// ============================================================================
// شاپ
// ============================================================================

data class ShopItemDto(
    val id: String,
    val name: String,
    val description: String?,
    val category: String, // یکی از مقادیر enum ShopItemCategory
    val priceCoin: Int?,
    val priceGem: Int?,
    val imageUrl: String?,
    val isLimitedTime: Boolean,
    val availableUntil: String?,
    val owned: Boolean,
)

data class ShopItemsResponseDto(val items: List<ShopItemDto>)

data class InventoryItemDto(
    val inventoryId: String,
    val shopItemId: String,
    val name: String,
    val category: String,
    val imageUrl: String?,
    val acquiredAt: String,
    val source: String?,
    val isActive: Boolean,
)

data class InventoryResponseDto(val items: List<InventoryItemDto>)

data class PurchaseItemRequest(val shopItemId: String, val currencyType: String? = null)

/**
 * شکل خروجی POST /shop/purchase برای فیلد item - سرور اینجا ردیف خام
 * prisma.shopItem.findUnique() رو برمی‌گردونه (بدون owned)، برخلاف
 * ShopItemDto (خروجی GET /shop/items) که owned رو صراحتاً محاسبه و اضافه می‌کنه.
 */
data class PurchasedShopItemDto(
    val id: String,
    val name: String,
    val description: String?,
    val category: String,
    val priceCoin: Int?,
    val priceGem: Int?,
    val imageUrl: String?,
    val isLimitedTime: Boolean,
    val availableUntil: String?,
)

data class PurchaseItemResponseDto(
    val item: PurchasedShopItemDto,
    val inventoryId: String,
    val coinBalance: Int,
    val gemBalance: Int,
)

data class ActivateItemRequest(val shopItemId: String)

data class ActivateItemResponseDto(val profile: ProfileDto)

data class ProfileDto(
    val id: String,
    val userId: String,
    val displayName: String?,
    val avatarUrl: String?,
    val activeAvatarFrameItemId: String?,
    val activeCardBackItemId: String?,
    val activeTableThemeItemId: String?,
    val activeBackgroundItemId: String?,
    val activeUsernameColorItemId: String?,
    val bio: String?,
    val countryCode: String?,
)

// ============================================================================
// پرداخت (زرین‌پال)
// ============================================================================

data class GemPackageDto(
    val id: String,
    val name: String,
    val gemAmount: Int,
    val priceToman: Int,
    val isActive: Boolean,
    val sortOrder: Int,
)

data class GemPackagesResponseDto(val packages: List<GemPackageDto>)

data class CreatePaymentRequest(val gemPackageId: String)

data class CreatePaymentResponseDto(
    val orderId: String,
    val authority: String,
    val paymentUrl: String,
)

interface EconomyApi {
    // --- کیف‌پول ---

    /** GET /api/wallet/me - موجودی سکه/الماس کاربر جاری */
    @GET("wallet/me")
    suspend fun getMyWallet(): WalletSummaryDto

    /** GET /api/wallet/transactions - تاریخچه‌ی تراکنش‌ها (جدیدترین اول) */
    @GET("wallet/transactions")
    suspend fun getTransactions(
        @Query("limit") limit: Int = 50,
        @Query("offset") offset: Int = 0,
    ): TransactionHistoryDto

    // --- جایزه‌ی روزانه ---

    /** GET /api/daily-reward/status */
    @GET("daily-reward/status")
    suspend fun getDailyRewardStatus(): DailyRewardStatusDto

    /** POST /api/daily-reward/claim - اگه قبلاً امروز claim شده باشه، خطای HTTP 409 برمی‌گرده */
    @POST("daily-reward/claim")
    suspend fun claimDailyReward(): DailyRewardClaimDto

    // --- شاپ ---

    /** GET /api/shop/items?category= - category اختیاریه؛ null یعنی همه‌ی دسته‌ها */
    @GET("shop/items")
    suspend fun getShopItems(@Query("category") category: String? = null): ShopItemsResponseDto

    /** GET /api/shop/inventory */
    @GET("shop/inventory")
    suspend fun getMyInventory(): InventoryResponseDto

    /** POST /api/shop/purchase - اگه موجودی کافی نباشه HTTP 402 برمی‌گرده */
    @POST("shop/purchase")
    suspend fun purchaseItem(@Body request: PurchaseItemRequest): PurchaseItemResponseDto

    /** POST /api/shop/activate */
    @POST("shop/activate")
    suspend fun activateItem(@Body request: ActivateItemRequest): ActivateItemResponseDto

    // --- پرداخت (خرید الماس با پول واقعی) ---

    /** GET /api/payment/gem-packages - عمومی، نیازی به لاگین نداره */
    @GET("payment/gem-packages")
    suspend fun getGemPackages(): GemPackagesResponseDto

    /** POST /api/payment/request - اگه درگاه پیکربندی نشده باشه HTTP 503 برمی‌گرده */
    @POST("payment/request")
    suspend fun createPaymentRequest(@Body request: CreatePaymentRequest): CreatePaymentResponseDto
}