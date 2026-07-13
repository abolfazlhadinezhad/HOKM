package com.hokm.platform.ui.wallet

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import com.hokm.platform.domain.GemPackage
import com.hokm.platform.domain.WalletSummary
import kotlinx.coroutines.launch

class GemStoreViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val economyRepository = app.container.economyRepository

    var packages by mutableStateOf<List<GemPackage>>(emptyList())
        private set

    var isLoading by mutableStateOf(false)
        private set

    /** غیر-null وقتی درخواست پرداخت با موفقیت ساخته شده - UI باید paymentUrl رو تو WebView باز کنه. */
    var activePaymentUrl by mutableStateOf<String?>(null)
        private set

    var isCreatingPayment by mutableStateOf(false)
        private set

    var errorMessage by mutableStateOf<String?>(null)
        private set

    var wallet by mutableStateOf<WalletSummary?>(null)
        private set

    fun loadInitial() {
        loadPackages()
        refreshWallet()
    }

    private fun loadPackages() {
        viewModelScope.launch {
            isLoading = true
            errorMessage = null
            try {
                packages = economyRepository.getGemPackages()
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در دریافت بسته‌های الماس"
            } finally {
                isLoading = false
            }
        }
    }

    fun refreshWallet() {
        viewModelScope.launch {
            try {
                wallet = economyRepository.getMyWallet()
            } catch (_: Exception) {
                // Best effort
            }
        }
    }

    fun startPurchase(gemPackage: GemPackage) {
        if (isCreatingPayment) return
        viewModelScope.launch {
            isCreatingPayment = true
            errorMessage = null
            try {
                val result = economyRepository.createPaymentRequest(gemPackage.id)
                activePaymentUrl = result.paymentUrl
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در اتصال به درگاه پرداخت"
            } finally {
                isCreatingPayment = false
            }
        }
    }

    /** وقتی WebView به صفحه‌ی نتیجه‌ی callback رسید - WebView رو ببند و موجودی رو تازه کن. */
    fun onPaymentFlowFinished() {
        activePaymentUrl = null
        refreshWallet()
    }

    fun dismissWebView() {
        activePaymentUrl = null
    }
}