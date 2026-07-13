package com.hokm.platform.data.repository

import com.hokm.platform.data.remote.ActivateItemRequest
import com.hokm.platform.data.remote.CreatePaymentRequest
import com.hokm.platform.data.remote.EconomyApi
import com.hokm.platform.data.remote.GemPackageDto
import com.hokm.platform.data.remote.InventoryItemDto
import com.hokm.platform.data.remote.PurchaseItemRequest
import com.hokm.platform.data.remote.ShopItemDto
import com.hokm.platform.data.remote.TransactionDto
import com.hokm.platform.domain.CurrencyType
import com.hokm.platform.domain.DailyRewardClaim
import com.hokm.platform.domain.DailyRewardStatus
import com.hokm.platform.domain.GemPackage
import com.hokm.platform.domain.InventoryItem
import com.hokm.platform.domain.PaymentRequestResult
import com.hokm.platform.domain.ShopItem
import com.hokm.platform.domain.ShopItemCategory
import com.hokm.platform.domain.WalletSummary
import com.hokm.platform.domain.WalletTransaction
import com.hokm.platform.domain.WalletTransactionPage

class EconomyRepository(private val economyApi: EconomyApi) {

    // --- کیف‌پول ---

    suspend fun getMyWallet(): WalletSummary =
        economyApi.getMyWallet().let { WalletSummary(coinBalance = it.coinBalance, gemBalance = it.gemBalance) }

    suspend fun getTransactions(limit: Int = 50, offset: Int = 0): WalletTransactionPage {
        val dto = economyApi.getTransactions(limit = limit, offset = offset)
        return WalletTransactionPage(
            transactions = dto.transactions.map { it.toDomain() },
            total = dto.total,
            limit = dto.limit,
            offset = dto.offset,
        )
    }

    // --- جایزه‌ی روزانه ---

    suspend fun getDailyRewardStatus(): DailyRewardStatus =
        economyApi.getDailyRewardStatus().let {
            DailyRewardStatus(
                claimedToday = it.claimedToday,
                currentStreak = it.currentStreak,
                nextRewardCoin = it.nextRewardCoin,
                nextStreakDay = it.nextStreakDay,
                todayRewardCoin = it.todayRewardCoin,
            )
        }

    /**
     * جایزه‌ی امروز رو claim می‌کنه. اگه قبلاً امروز claim شده باشه، سرور HTTP 409
     * برمی‌گردونه که به‌صورت یک Exception از این تابع پرتاب می‌شه (کالر باید catch کنه).
     */
    suspend fun claimDailyReward(): DailyRewardClaim =
        economyApi.claimDailyReward().let {
            DailyRewardClaim(
                rewardCoin = it.rewardCoin,
                streakDay = it.streakDay,
                coinBalance = it.coinBalance,
                gemBalance = it.gemBalance,
            )
        }

    // --- شاپ ---

    suspend fun getShopItems(category: ShopItemCategory? = null): List<ShopItem> =
        economyApi.getShopItems(category = category?.name).items.map { it.toDomain() }

    suspend fun getMyInventory(): List<InventoryItem> =
        economyApi.getMyInventory().items.map { it.toDomain() }

    /**
     * خرید یک آیتم شاپ. currencyType رو null بگذار تا سرور خودش تصمیم بگیره
     * (ترجیح با سکه اگه آیتم با هر دو ارز قابل‌خریده)؛ برای انتخاب صریح، COIN یا GEM بده.
     * @return موجودی جدید (coinBalance/gemBalance) بعد از خرید
     * @throws Exception اگه موجودی کافی نباشه (HTTP 402) یا آیتم قبلاً خریداری شده (HTTP 409)
     */
    suspend fun purchaseItem(shopItemId: String, currencyType: CurrencyType? = null): Pair<Int, Int> {
        val result = economyApi.purchaseItem(
            PurchaseItemRequest(shopItemId = shopItemId, currencyType = currencyType?.name),
        )
        return result.coinBalance to result.gemBalance
    }

    /** فعال‌سازی یک آیتم مالکیت‌شده (مثلاً طرح پشت کارت جاری). */
    suspend fun activateItem(shopItemId: String) {
        economyApi.activateItem(ActivateItemRequest(shopItemId = shopItemId))
    }

    // --- پرداخت (خرید الماس با پول واقعی) ---

    suspend fun getGemPackages(): List<GemPackage> =
        economyApi.getGemPackages().packages.map { it.toDomain() }

    /** @throws Exception اگه درگاه پیکربندی نشده باشه (HTTP 503) یا زرین‌پال درخواست رو رد کنه */
    suspend fun createPaymentRequest(gemPackageId: String): PaymentRequestResult =
        economyApi.createPaymentRequest(CreatePaymentRequest(gemPackageId = gemPackageId)).let {
            PaymentRequestResult(orderId = it.orderId, authority = it.authority, paymentUrl = it.paymentUrl)
        }
}

private fun TransactionDto.toDomain() = WalletTransaction(
    id = id,
    currencyType = CurrencyType.fromRaw(currencyType),
    amount = amount,
    type = type,
    balanceAfter = balanceAfter,
    createdAt = createdAt,
)

private fun ShopItemDto.toDomain() = ShopItem(
    id = id,
    name = name,
    description = description,
    category = ShopItemCategory.fromRaw(category),
    priceCoin = priceCoin,
    priceGem = priceGem,
    imageUrl = imageUrl,
    isLimitedTime = isLimitedTime,
    availableUntil = availableUntil,
    owned = owned,
)

private fun InventoryItemDto.toDomain() = InventoryItem(
    inventoryId = inventoryId,
    shopItemId = shopItemId,
    name = name,
    category = ShopItemCategory.fromRaw(category),
    imageUrl = imageUrl,
    acquiredAt = acquiredAt,
    source = source,
    isActive = isActive,
)

private fun GemPackageDto.toDomain() = GemPackage(
    id = id,
    name = name,
    gemAmount = gemAmount,
    priceToman = priceToman,
)