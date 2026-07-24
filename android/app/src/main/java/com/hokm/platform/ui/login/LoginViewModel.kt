package com.hokm.platform.ui.login

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.hokm.platform.HokmApp
import kotlinx.coroutines.launch

class LoginViewModel(application: Application) : AndroidViewModel(application) {
    private val authRepository = (application as HokmApp).container.authRepository

    var isLoading by mutableStateOf(false)
        private set

    var errorMessage by mutableStateOf<String?>(null)
        private set

    fun requestOtp(phoneNumber: String, onOtpSent: (String) -> Unit = {}) {
        viewModelScope.launch {
            isLoading = true
            errorMessage = null
            try {
                authRepository.requestOtp(phoneNumber)
                onOtpSent(phoneNumber)
            } catch (e: Exception) {
                errorMessage = e.message ?: "خطا در ارسال کد"
            } finally {
                isLoading = false
            }
        }
    }

    fun verifyOtp(phoneNumber: String, code: String, onSuccess: () -> Unit) {
        viewModelScope.launch {
            isLoading = true
            errorMessage = null
            try {
                authRepository.verifyOtp(phoneNumber, code)
                onSuccess()
            } catch (e: Exception) {
                errorMessage = e.message ?: "کد نادرست است"
            } finally {
                isLoading = false
            }
        }
    }

    /** ارتقای حساب مهمان جاری با شماره‌ی تایید‌شده - از صفحه‌ی پروفایل/تنظیمات صدا زده می‌شه. */
    fun linkPhone(phoneNumber: String, code: String, onSuccess: () -> Unit) {
        viewModelScope.launch {
            isLoading = true
            errorMessage = null
            try {
                authRepository.linkPhone(phoneNumber, code)
                onSuccess()
            } catch (e: Exception) {
                errorMessage = e.message ?: "کد نادرست است"
            } finally {
                isLoading = false
            }
        }
    }
}
