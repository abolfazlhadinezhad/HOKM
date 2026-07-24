package com.hokm.platform.ui.settings

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import com.hokm.platform.domain.User
import com.hokm.platform.domain.WalletSummary
import kotlinx.coroutines.launch

class ProfileViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val authRepository = app.container.authRepository
    private val economyRepository = app.container.economyRepository

    var user by mutableStateOf<User?>(null)
        private set

    var wallet by mutableStateOf<WalletSummary?>(null)
        private set

    var isLoading by mutableStateOf(false)
        private set

    var sessionExpired by mutableStateOf(false)
        private set

    fun loadUser() {
        viewModelScope.launch {
            isLoading = true
            try {
                user = authRepository.getCurrentUser()
            } catch (e: Exception) {
                sessionExpired = true
            } finally {
                isLoading = false
            }
        }
    }

    fun loadWallet() {
        viewModelScope.launch {
            try {
                wallet = economyRepository.getMyWallet()
            } catch (_: Exception) {
                // Best effort - مثل بقیه‌ی جاهای اپ، نبود موجودی نباید کل صفحه رو خراب کنه.
            }
        }
    }

    /** بعد از این‌که کاربر با موفقیت شماره‌شو لینک کرد، پروفایل رو تازه می‌کنیم تا isGuest=false نشون داده بشه. */
    fun onPhoneLinked() {
        loadUser()
    }

    fun logout(onLogout: () -> Unit) {
        viewModelScope.launch {
            app.container.socketManager.disconnect()
            authRepository.logout()
            onLogout()
        }
    }
}
