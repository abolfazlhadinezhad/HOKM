package com.hokm.platform.ui.wallet

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import com.hokm.platform.domain.DailyRewardClaim
import com.hokm.platform.domain.DailyRewardStatus
import com.hokm.platform.domain.WalletSummary
import com.hokm.platform.domain.WalletTransaction
import kotlinx.coroutines.launch

class WalletViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val economyRepository = app.container.economyRepository

    var wallet by mutableStateOf<WalletSummary?>(null)
        private set

    var isLoadingWallet by mutableStateOf(false)
        private set

    var transactions by mutableStateOf<List<WalletTransaction>>(emptyList())
        private set

    var isLoadingTransactions by mutableStateOf(false)
        private set

    private var transactionsOffset = 0
    private var hasMoreTransactions = true
    private val transactionsPageSize = 30

    var dailyRewardStatus by mutableStateOf<DailyRewardStatus?>(null)
        private set

    var isClaimingDailyReward by mutableStateOf(false)
        private set

    /** غیر-null بعد از claim موفق - برای نمایش یک انیمیشن/دیالوگ "جایزه گرفتی". کالر بعد از نمایش، dismissClaimResult رو صدا بزنه. */
    var lastClaimResult by mutableStateOf<DailyRewardClaim?>(null)
        private set

    var errorMessage by mutableStateOf<String?>(null)
        private set

    fun loadInitial() {
        if (wallet != null) return
        refreshWallet()
        loadDailyRewardStatus()
        loadMoreTransactions(reset = true)
    }

    fun refreshWallet() {
        viewModelScope.launch {
            isLoadingWallet = true
            errorMessage = null
            try {
                wallet = economyRepository.getMyWallet()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در دریافت موجودی"
            } finally {
                isLoadingWallet = false
            }
        }
    }

    fun loadDailyRewardStatus() {
        viewModelScope.launch {
            try {
                dailyRewardStatus = economyRepository.getDailyRewardStatus()
            } catch (_: Exception) {
                // Best effort - کارت جایزه‌ی روزانه صرفاً یه پیش‌نمایشه، شکستش نباید کل صفحه رو خراب کنه.
            }
        }
    }

    fun claimDailyReward() {
        if (isClaimingDailyReward || dailyRewardStatus?.claimedToday == true) return
        viewModelScope.launch {
            isClaimingDailyReward = true
            errorMessage = null
            try {
                val result = economyRepository.claimDailyReward()
                lastClaimResult = result
                wallet = wallet?.copy(coinBalance = result.coinBalance, gemBalance = result.gemBalance)
                    ?: WalletSummary(coinBalance = result.coinBalance, gemBalance = result.gemBalance)
                loadDailyRewardStatus()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در دریافت جایزه‌ی روزانه"
            } finally {
                isClaimingDailyReward = false
            }
        }
    }

    fun dismissClaimResult() {
        lastClaimResult = null
    }

    fun loadMoreTransactions(reset: Boolean = false) {
        if (isLoadingTransactions) return
        if (!reset && !hasMoreTransactions) return

        if (reset) {
            transactionsOffset = 0
            hasMoreTransactions = true
        }

        viewModelScope.launch {
            isLoadingTransactions = true
            errorMessage = null
            try {
                val page = economyRepository.getTransactions(limit = transactionsPageSize, offset = transactionsOffset)
                transactions = if (reset) page.transactions else transactions + page.transactions
                transactionsOffset += page.transactions.size
                hasMoreTransactions = page.hasMore
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در دریافت تاریخچه‌ی تراکنش‌ها"
            } finally {
                isLoadingTransactions = false
            }
        }
    }
}