package com.hokm.platform.ui.menu

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import com.hokm.platform.domain.RankSummary
import com.hokm.platform.domain.User
import com.hokm.platform.domain.WalletSummary
import kotlinx.coroutines.launch

class MenuViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as HokmApp
    private val authRepository = app.container.authRepository
    private val rankRepository = app.container.rankRepository
    private val economyRepository = app.container.economyRepository
    private val socketManager = app.container.socketManager

    var user by mutableStateOf<User?>(null)
        private set

    var isLoading by mutableStateOf(false)
        private set

    var errorMessage by mutableStateOf<String?>(null)
        private set

    var sessionExpired by mutableStateOf(false)
        private set

    // خلاصه‌ی رتبه برای نمایش فشرده در منو - خطای این درخواست عمداً نادیده گرفته
    // می‌شه (rankSummary همون null می‌مونه) چون نبود این کارت نباید کل منو رو خراب کنه.
    var rankSummary by mutableStateOf<RankSummary?>(null)
        private set

    // موجودی سکه/الماس برای نمایش فشرده تو منو (فاز ۱۰) - مثل rankSummary، خطای
    // این درخواست عمداً بی‌سروصدا نادیده گرفته می‌شه؛ نبودش نباید کل منو رو خراب کنه.
    var wallet by mutableStateOf<WalletSummary?>(null)
        private set

    fun loadUser() {
        viewModelScope.launch {
            try {
                user = authRepository.getCurrentUser()
            } catch (e: Exception) {
                // توکن منقضی/نامعتبره. تلاش برای رفرش می‌کنیم؛ اگه نشد یعنی باید دوباره لاگین کنه.
                // توجه: این پروژه هنوز refresh interceptor خودکار روی OkHttp نداره (فاز بعدی)،
                // پس اینجا صریحاً یه بار تلاش می‌کنیم.
                val refreshed = authRepository.refreshToken()
                if (refreshed) {
                    try {
                        user = authRepository.getCurrentUser()
                    } catch (_: Exception) {
                        sessionExpired = true
                    }
                } else {
                    sessionExpired = true
                }
            }
        }
    }

    fun loadRankSummary() {
        viewModelScope.launch {
            try {
                rankSummary = rankRepository.getMyRank()
            } catch (_: Exception) {
                // Best effort - کارت رنک تو منو صرفاً یه پیش‌نمایشه، شکست خوردنش نباید مانع بقیه‌ی منو بشه.
            }
        }
    }

    fun loadWallet() {
        viewModelScope.launch {
            try {
                wallet = economyRepository.getMyWallet()
            } catch (_: Exception) {
                // Best effort - نبود موجودی نباید مانع بقیه‌ی منو بشه؛ کاربر تو کیف‌پول می‌تونه دوباره ببینه.
            }
        }
    }

    fun createRoom(mode: String = "CASUAL", botDifficulty: String? = null, onSuccess: (String) -> Unit) {
        viewModelScope.launch {
            isLoading = true
            errorMessage = null
            try {
                val roomId = socketManager.createRoom(mode = mode, botDifficulty = botDifficulty)
                onSuccess(roomId)
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در ساخت اتاق"
            } finally {
                isLoading = false
            }
        }
    }

    fun joinRoom(inviteCode: String, onSuccess: (String) -> Unit) {
        viewModelScope.launch {
            isLoading = true
            errorMessage = null
            try {
                val roomId = socketManager.joinRoom(inviteCode = inviteCode)
                onSuccess(roomId)
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در پیوستن به اتاق"
            } finally {
                isLoading = false
            }
        }
    }

    fun logout(onLogout: () -> Unit) {
        viewModelScope.launch {
            socketManager.disconnect()
            authRepository.logout()
            onLogout()
        }
    }
}
