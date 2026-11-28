package com.hokm.platform.data.remote

import com.hokm.platform.util.AuthTokenStore
import okhttp3.Authenticator
import okhttp3.Request
import okhttp3.Response
import okhttp3.Route

/** Refresh an expired bearer token once, while serializing concurrent 401s. */
internal class AccessTokenAuthenticator(
    private val tokenStore: AuthTokenStore,
    private val refreshTokens: (refreshToken: String) -> RefreshResponse,
) : Authenticator {
    override fun authenticate(route: Route?, response: Response): Request? {
        if (responseCount(response) >= MAX_AUTH_ATTEMPTS) return null

        val request = response.request
        val failedAuthorization = request.header(AUTHORIZATION_HEADER) ?: return null
        if (!failedAuthorization.startsWith(BEARER_PREFIX)) return null
        val failedAccessToken = failedAuthorization.removePrefix(BEARER_PREFIX)
        if (request.url.encodedPath.endsWith(REFRESH_PATH)) return null

        return synchronized(tokenStore) {
            val currentAccessToken = tokenStore.accessToken
            if (!currentAccessToken.isNullOrBlank() && currentAccessToken != failedAccessToken) {
                return@synchronized request.newBuilder()
                    .header(AUTHORIZATION_HEADER, "$BEARER_PREFIX$currentAccessToken")
                    .build()
            }

            val refreshToken = tokenStore.refreshToken ?: return@synchronized null
            try {
                val refreshed = refreshTokens(refreshToken)
                tokenStore.saveAuthTokens(refreshed.accessToken, refreshed.refreshToken)
                request.newBuilder()
                    .header(AUTHORIZATION_HEADER, "$BEARER_PREFIX${refreshed.accessToken}")
                    .build()
            } catch (_: Exception) {
                tokenStore.clearAll()
                null
            }
        }
    }

    private fun responseCount(response: Response): Int {
        var count = 1
        var prior = response.priorResponse
        while (prior != null) {
            count++
            prior = prior.priorResponse
        }
        return count
    }

    private companion object {
        const val AUTHORIZATION_HEADER = "Authorization"
        const val BEARER_PREFIX = "Bearer "
        const val REFRESH_PATH = "/auth/refresh"
        const val MAX_AUTH_ATTEMPTS = 2
    }
}
