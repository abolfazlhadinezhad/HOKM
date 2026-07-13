package com.hokm.platform.ui.shop

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import com.hokm.platform.domain.CurrencyType
import com.hokm.platform.domain.InventoryItem
import com.hokm.platform.domain.ShopItem
import com.hokm.platform.domain.ShopItemCategory
import com.hokm.platform.domain.WalletSummary
import kotlinx.coroutines.launch

enum class ShopTab { STORE, INVENTORY }

class ShopViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val economyRepository = app.container.economyRepository

    var selectedTab by mutableStateOf(ShopTab.STORE)
        private set

    var selectedCategory by mutableStateOf<ShopItemCategory?>(null) // null = همه‌ی دسته‌ها
        private set

    var items by mutableStateOf<List<ShopItem>>(emptyList())
        private set

    var isLoadingItems by mutableStateOf(false)
        private set

    var inventory by mutableStateOf<List<InventoryItem>>(emptyList())
        private set

    var isLoadingInventory by mutableStateOf(false)
        private set

    var wallet by mutableStateOf<WalletSummary?>(null)
        private set

    /** shopItemId ای که الان در حال خرید/فعال‌سازیه - برای نمایش لودینگ فقط روی همون کارت. */
    var pendingItemId by mutableStateOf<String?>(null)
        private set

    var errorMessage by mutableStateOf<String?>(null)
        private set

    /** پیام موفقیت گذرا (مثلاً "خریداری شد!") - کالر بعد از نمایش، dismissMessage رو صدا بزنه. */
    var successMessage by mutableStateOf<String?>(null)
        private set

    /** وقتی موجودی برای خرید کافی نباشه، این true می‌شه تا UI دیالوگ "برو کیف‌پول/شاپ الماس" نشون بده. */
    var insufficientFundsFor by mutableStateOf<ShopItem?>(null)
        private set

    fun loadInitial() {
        refreshWallet()
        loadItems()
    }

    fun selectTab(tab: ShopTab) {
        if (selectedTab == tab) return
        selectedTab = tab
        if (tab == ShopTab.INVENTORY && inventory.isEmpty()) {
            loadInventory()
        }
    }

    fun selectCategory(category: ShopItemCategory?) {
        if (selectedCategory == category) return
        selectedCategory = category
        loadItems()
    }

    private fun refreshWallet() {
        viewModelScope.launch {
            try {
                wallet = economyRepository.getMyWallet()
            } catch (_: Exception) {
                // اگه موجودی لود نشه، دکمه‌های خرید همچنان قابل‌کلیکن؛ سرور خودش موجودی ناکافی رو رد می‌کنه.
            }
        }
    }

    private fun loadItems() {
        viewModelScope.launch {
            isLoadingItems = true
            errorMessage = null
            try {
                items = economyRepository.getShopItems(category = selectedCategory)
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در دریافت آیتم‌های شاپ"
            } finally {
                isLoadingItems = false
            }
        }
    }

    fun loadInventory() {
        viewModelScope.launch {
            isLoadingInventory = true
            errorMessage = null
            try {
                inventory = economyRepository.getMyInventory()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در دریافت اقلام شما"
            } finally {
                isLoadingInventory = false
            }
        }
    }

    fun purchaseItem(item: ShopItem, currencyType: CurrencyType? = null) {
        if (pendingItemId != null) return
        viewModelScope.launch {
            pendingItemId = item.id
            errorMessage = null
            try {
                val (coinBalance, gemBalance) = economyRepository.purchaseItem(item.id, currencyType)
                wallet = WalletSummary(coinBalance = coinBalance, gemBalance = gemBalance)
                items = items.map { if (it.id == item.id) it.copy(owned = true) else it }
                successMessage = "«${item.name}» خریداری شد"
            } catch (e: Exception) {
                // خطای موجودی ناکافی (HTTP 402) رو جدا مدیریت می‌کنیم تا UI بتونه پیشنهاد
                // «شارژ کیف‌پول» بده، نه فقط یک پیام خطای خام.
                if (e.message?.contains("موجودی کافی نیست") == true || e.message?.contains("402") == true) {
                    insufficientFundsFor = item
                } else {
                    errorMessage = e.message ?: "خطا در خرید آیتم"
                }
            } finally {
                pendingItemId = null
            }
        }
    }

    fun activateItem(item: InventoryItem) {
        if (pendingItemId != null) return
        viewModelScope.launch {
            pendingItemId = item.shopItemId
            errorMessage = null
            try {
                economyRepository.activateItem(item.shopItemId)
                // بقیه‌ی آیتم‌های همون دسته رو غیرفعال کن (فقط یکی می‌تونه فعال باشه) و این یکی رو فعال کن
                inventory = inventory.map {
                    when {
                        it.shopItemId == item.shopItemId -> it.copy(isActive = true)
                        it.category == item.category -> it.copy(isActive = false)
                        else -> it
                    }
                }
                successMessage = "«${item.name}» فعال شد"
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در فعال‌سازی آیتم"
            } finally {
                pendingItemId = null
            }
        }
    }

    fun dismissInsufficientFunds() {
        insufficientFundsFor = null
    }

    fun dismissMessage() {
        successMessage = null
    }
}