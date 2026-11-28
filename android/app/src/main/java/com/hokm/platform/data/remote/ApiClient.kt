package com.hokm.platform.data.remote

import com.hokm.platform.BuildConfig
import com.hokm.platform.util.TokenManager
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import kotlinx.coroutines.runBlocking
import java.util.concurrent.TimeUnit

object ApiClient {

    /**
     * یک نمونه‌ی Retrofit مشترک می‌سازه (همون OkHttpClient با auth interceptor
     * برای همه‌ی سرویس‌ها به اشتراک گذاشته می‌شه). سرویس‌های Retrofit جدید
     * (مثل RankApi) رو با retrofit.create(...) از همین نمونه بساز، نیازی به
     * OkHttpClient/Retrofit.Builder جدید نیست.
     */
    private fun buildRetrofit(tokenManager: TokenManager): Retrofit {
        val authInterceptor = Interceptor { chain ->
            val original = chain.request()
            if (original.header("Authorization") != null) {
                return@Interceptor chain.proceed(original)
            }
            tokenManager.accessToken?.let { token ->
                chain.proceed(
                    original.newBuilder()
                        .addHeader("Authorization", "Bearer $token")
                        .build()
                )
            } ?: chain.proceed(original)
        }

        // لاگ کامل body (شامل توکن‌ها و کد OTP) فقط تو build دیباگ فعاله
        // تا اطلاعات حساس تو Logcat نسخه‌ی release لو نره
        val loggingInterceptor = HttpLoggingInterceptor().apply {
            level = if (BuildConfig.DEBUG) {
                HttpLoggingInterceptor.Level.BODY
            } else {
                HttpLoggingInterceptor.Level.NONE
            }
        }

        // Keep refresh traffic on a separate client so a failed refresh cannot
        // recursively invoke this authenticator. OkHttp serializes overlapping
        // 401 responses through AccessTokenAuthenticator and reuses the rotated token.
        val refreshApi = buildRefreshApi()
        val tokenAuthenticator = AccessTokenAuthenticator(tokenManager) { refreshToken ->
            runBlocking { refreshApi.refresh(RefreshRequest(refreshToken)) }
        }

        val client = OkHttpClient.Builder()
            .addInterceptor(authInterceptor)
            .authenticator(tokenAuthenticator)
            .addInterceptor(loggingInterceptor)
            .connectTimeout(30, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build()

        return Retrofit.Builder()
            .baseUrl(BuildConfig.BASE_URL)
            .client(client)
            .addConverterFactory(GsonConverterFactory.create())
            .build()
    }

    private fun buildRefreshApi(): AuthApi {
        val refreshClient = OkHttpClient.Builder()
            .connectTimeout(30, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build()

        return Retrofit.Builder()
            .baseUrl(BuildConfig.BASE_URL)
            .client(refreshClient)
            .addConverterFactory(GsonConverterFactory.create())
            .build()
            .create(AuthApi::class.java)
    }

    fun create(tokenManager: TokenManager): AuthApi {
        return buildRetrofit(tokenManager).create(AuthApi::class.java)
    }

    fun createRankApi(tokenManager: TokenManager): RankApi {
        return buildRetrofit(tokenManager).create(RankApi::class.java)
    }

    fun createEconomyApi(tokenManager: TokenManager): EconomyApi {
        return buildRetrofit(tokenManager).create(EconomyApi::class.java)
    }

    fun createFriendApi(tokenManager: TokenManager): FriendApi {
        return buildRetrofit(tokenManager).create(FriendApi::class.java)
    }

    fun createClanApi(tokenManager: TokenManager): ClanApi {
        return buildRetrofit(tokenManager).create(ClanApi::class.java)
    }

    fun createChatApi(tokenManager: TokenManager): ChatApi {
        return buildRetrofit(tokenManager).create(ChatApi::class.java)
    }
}
