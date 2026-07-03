package com.hokm.platform.data.remote

import com.hokm.platform.BuildConfig
import com.hokm.platform.util.TokenManager
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.util.concurrent.TimeUnit

object ApiClient {

    fun create(tokenManager: TokenManager): AuthApi {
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

        val client = OkHttpClient.Builder()
            .addInterceptor(authInterceptor)
            .addInterceptor(loggingInterceptor)
            .connectTimeout(30, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build()

        val retrofit = Retrofit.Builder()
            .baseUrl(BuildConfig.BASE_URL)
            .client(client)
            .addConverterFactory(GsonConverterFactory.create())
            .build()

        return retrofit.create(AuthApi::class.java)
    }
}
