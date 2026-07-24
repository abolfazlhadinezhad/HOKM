package com.hokm.platform.data.repository

import com.hokm.platform.data.remote.AuthApi
import com.hokm.platform.data.remote.GuestLoginRequest
import com.hokm.platform.data.remote.LinkPhoneRequest
import com.hokm.platform.data.remote.RefreshRequest
import com.hokm.platform.data.remote.RequestOtpRequest
import com.hokm.platform.data.remote.VerifyOtpRequest
import com.hokm.platform.domain.User
import com.hokm.platform.util.TokenManager

class AuthRepository(
    private val authApi: AuthApi,
    private val tokenManager: TokenManager,
) {
    /**
     * ورود مهمان - همون چیزیه که اپ موقع لانچ (قبل از رسیدن به منو) صدا می‌زنه.
     * نیازی به هیچ ورودی از کاربر نیست؛ deviceId خودکار از TokenManager گرفته می‌شه.
     */
    suspend fun loginAsGuest() {
        val deviceId = tokenManager.getOrCreateDeviceId()
        val response = authApi.guestLogin(GuestLoginRequest(deviceId))

        tokenManager.saveAuthTokens(response.accessToken, response.refreshToken)
        tokenManager.userId = response.user.id
        tokenManager.username = response.user.username
        tokenManager.isGuest = response.user.isGuest
    }

    /**
     * ارتقای حساب مهمان جاری با شماره‌ی تایید‌شده - حساب و پیشرفت فعلی حفظ
     * می‌شه، فقط isGuest false و phoneNumber پر می‌شه. برای صفحه‌ی تنظیمات.
     */
    suspend fun linkPhone(phoneNumber: String, code: String) {
        val response = authApi.linkPhone(LinkPhoneRequest(phoneNumber, code))
        tokenManager.username = response.user.username
        tokenManager.isGuest = response.user.isGuest
    }

    suspend fun requestOtp(phoneNumber: String) {
        val response = authApi.requestOtp(RequestOtpRequest(phoneNumber))
        if (response.message.isEmpty()) {
            throw Exception("ارسال کد ناموفق بود")
        }
    }

    suspend fun verifyOtp(phoneNumber: String, code: String): Boolean {
        val response = authApi.verifyOtp(VerifyOtpRequest(phoneNumber, code))

        tokenManager.saveAuthTokens(response.accessToken, response.refreshToken)
        tokenManager.userId = response.user.id
        tokenManager.username = response.user.username
        tokenManager.isGuest = response.user.isGuest

        return response.isNewUser
    }

    suspend fun getCurrentUser(): User {
        val response = authApi.me()
        return User(
            id = response.user.id,
            username = response.user.username,
            phoneNumber = response.user.phoneNumber,
            isGuest = response.user.isGuest,
        )
    }

    suspend fun refreshToken(): Boolean {
        val refreshToken = tokenManager.refreshToken ?: return false
        return try {
            val response = authApi.refresh(RefreshRequest(refreshToken))
            tokenManager.saveAuthTokens(response.accessToken, response.refreshToken)
            true
        } catch (e: Exception) {
            tokenManager.clearAll()
            false
        }
    }

    suspend fun logout() {
        val refreshToken = tokenManager.refreshToken
        if (refreshToken != null) {
            try {
                authApi.logout(com.hokm.platform.data.remote.LogoutRequest(refreshToken))
            } catch (_: Exception) {
                // Best effort
            }
        }
        tokenManager.clearAll()
    }
}
