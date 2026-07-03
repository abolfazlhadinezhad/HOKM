package com.hokm.platform.data.repository

import com.hokm.platform.data.remote.AuthApi
import com.hokm.platform.data.remote.RefreshRequest
import com.hokm.platform.data.remote.RequestOtpRequest
import com.hokm.platform.data.remote.VerifyOtpRequest
import com.hokm.platform.domain.User
import com.hokm.platform.util.TokenManager

class AuthRepository(
    private val authApi: AuthApi,
    private val tokenManager: TokenManager,
) {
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

        return response.isNewUser
    }

    suspend fun getCurrentUser(): User {
        val response = authApi.me()
        return User(
            id = response.user.id,
            username = response.user.username,
            phoneNumber = response.user.phoneNumber,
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
