package com.hokm.platform.data.remote

import com.hokm.platform.util.AuthTokenStore
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class AccessTokenAuthenticatorTest {
    @Test
    fun refreshesExpiredAccessTokenAndRetriesOriginalRequest() {
        val tokens = FakeTokenStore(access = "expired", refresh = "refresh-1")
        var usedRefreshToken: String? = null
        val authenticator = AccessTokenAuthenticator(tokens) { refreshToken ->
            usedRefreshToken = refreshToken
            RefreshResponse("fresh", "refresh-2")
        }

        val retry = authenticator.authenticate(null, unauthorized("expired"))

        assertEquals("refresh-1", usedRefreshToken)
        assertEquals("fresh", tokens.accessToken)
        assertEquals("refresh-2", tokens.refreshToken)
        assertEquals("Bearer fresh", retry?.header("Authorization"))
    }

    @Test
    fun reusesTokenRotatedBeforeA401IsHandled() {
        val tokens = FakeTokenStore(access = "fresh", refresh = "refresh-2")
        var refreshCalls = 0
        val authenticator = AccessTokenAuthenticator(tokens) {
            refreshCalls++
            RefreshResponse("unexpected", "unexpected")
        }

        val retry = authenticator.authenticate(null, unauthorized("expired"))

        assertEquals("Bearer fresh", retry?.header("Authorization"))
        assertEquals(0, refreshCalls)
    }

    @Test
    fun simultaneous401ResponsesShareOneRefresh() {
        val tokens = FakeTokenStore(access = "expired", refresh = "refresh-1")
        val refreshCalls = AtomicInteger()
        val refreshStarted = CountDownLatch(1)
        val secondRequestStarted = CountDownLatch(1)
        val allowRefreshToFinish = CountDownLatch(1)
        val authenticator = AccessTokenAuthenticator(tokens) {
            refreshCalls.incrementAndGet()
            refreshStarted.countDown()
            check(allowRefreshToFinish.await(5, TimeUnit.SECONDS))
            RefreshResponse("fresh", "refresh-2")
        }
        val executor = Executors.newFixedThreadPool(2)

        try {
            val first = executor.submit<Request?> { authenticator.authenticate(null, unauthorized("expired")) }
            assertTrue(refreshStarted.await(5, TimeUnit.SECONDS))
            val second = executor.submit<Request?> {
                secondRequestStarted.countDown()
                authenticator.authenticate(null, unauthorized("expired"))
            }
            assertTrue(secondRequestStarted.await(5, TimeUnit.SECONDS))
            allowRefreshToFinish.countDown()

            assertEquals("Bearer fresh", first.get(5, TimeUnit.SECONDS)?.header("Authorization"))
            assertEquals("Bearer fresh", second.get(5, TimeUnit.SECONDS)?.header("Authorization"))
            assertEquals(1, refreshCalls.get())
        } finally {
            allowRefreshToFinish.countDown()
            executor.shutdownNow()
        }
    }

    @Test
    fun doesNotRefreshAnUnauthenticatedRequest() {
        val tokens = FakeTokenStore(access = "expired", refresh = "refresh-1")
        var refreshCalls = 0
        val authenticator = AccessTokenAuthenticator(tokens) {
            refreshCalls++
            RefreshResponse("fresh", "refresh-2")
        }

        assertNull(authenticator.authenticate(null, unauthorized(null)))
        assertEquals(0, refreshCalls)
    }

    @Test
    fun doesNotRecursivelyRefreshTheRefreshEndpoint() {
        val tokens = FakeTokenStore(access = "expired", refresh = "refresh-1")
        var refreshCalls = 0
        val authenticator = AccessTokenAuthenticator(tokens) {
            refreshCalls++
            RefreshResponse("fresh", "refresh-2")
        }

        assertNull(authenticator.authenticate(null, unauthorized("expired", path = "/api/auth/refresh")))
        assertEquals(0, refreshCalls)
    }

    @Test
    fun stopsAfterOneAuthenticationRetry() {
        val tokens = FakeTokenStore(access = "fresh", refresh = "refresh-2")
        val authenticator = AccessTokenAuthenticator(tokens) {
            RefreshResponse("fresh", "refresh-2")
        }
        val firstFailure = unauthorized("expired")
        val secondFailure = unauthorized("fresh", prior = firstFailure)

        assertNull(authenticator.authenticate(null, secondFailure))
    }

    @Test
    fun clearsSessionWhenRefreshFails() {
        val tokens = FakeTokenStore(access = "expired", refresh = "revoked")
        val authenticator = AccessTokenAuthenticator(tokens) {
            throw IllegalStateException("refresh rejected")
        }

        assertNull(authenticator.authenticate(null, unauthorized("expired")))
        assertTrue(tokens.cleared)
    }

    private fun unauthorized(
        accessToken: String?,
        prior: Response? = null,
        path: String = "/profile",
    ): Response {
        val request = Request.Builder()
            .url("https://api.example.test$path")
            .apply { accessToken?.let { header("Authorization", "Bearer $it") } }
            .build()
        return Response.Builder()
            .request(request)
            .protocol(Protocol.HTTP_1_1)
            .code(401)
            .message("Unauthorized")
            .priorResponse(prior)
            .build()
    }

    private class FakeTokenStore(
        access: String?,
        refresh: String?,
    ) : AuthTokenStore {
        override var accessToken: String? = access
        override var refreshToken: String? = refresh
        var cleared = false

        override fun saveAuthTokens(accessToken: String, refreshToken: String) {
            this.accessToken = accessToken
            this.refreshToken = refreshToken
        }

        override fun clearAll() {
            accessToken = null
            refreshToken = null
            cleared = true
        }
    }
}
