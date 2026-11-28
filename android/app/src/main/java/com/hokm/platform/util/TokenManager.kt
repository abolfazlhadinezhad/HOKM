package com.hokm.platform.util

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import java.util.UUID

interface AuthTokenStore {
    var accessToken: String?
    var refreshToken: String?
    fun saveAuthTokens(accessToken: String, refreshToken: String)
    fun clearAll()
}

class TokenManager(context: Context) : AuthTokenStore {
    private val masterKey = MasterKey.Builder(context)
        .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
        .build()

    private val prefs: SharedPreferences = EncryptedSharedPreferences.create(
        context,
        "hokm_secure_prefs",
        masterKey,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
    )

    override var accessToken: String?
        get() = prefs.getString(KEY_ACCESS_TOKEN, null)
        set(value) = prefs.edit().putString(KEY_ACCESS_TOKEN, value).apply()

    override var refreshToken: String?
        get() = prefs.getString(KEY_REFRESH_TOKEN, null)
        set(value) = prefs.edit().putString(KEY_REFRESH_TOKEN, value).apply()

    var userId: String?
        get() = prefs.getString(KEY_USER_ID, null)
        set(value) = prefs.edit().putString(KEY_USER_ID, value).apply()

    var username: String?
        get() = prefs.getString(KEY_USERNAME, null)
        set(value) = prefs.edit().putString(KEY_USERNAME, value).apply()

    // آیا کاربر جاری مهمانه (بدون شماره‌ی تایید‌شده) یا حساب کامل داره.
    // بعد از ورود مهمان true، بعد از link کردن شماره یا verify-otp عادی false می‌شه.
    var isGuest: Boolean
        get() = prefs.getBoolean(KEY_IS_GUEST, false)
        set(value) = prefs.edit().putBoolean(KEY_IS_GUEST, value).apply()

    // شناسه‌ی یکتای دستگاه - فقط برای ورود مهمان استفاده می‌شه، اولین بار
    // که لازم بشه تولید و ذخیره می‌شه و دیگه هیچ‌وقت عوض نمی‌شه؛ همین باعث
    // می‌شه با نصب مجدد اپ روی همون گوشی (تا وقتی encrypted prefs پاک نشده)
    // بشه به همون حساب مهمان قبلی وصل شد.
    fun getOrCreateDeviceId(): String {
        val existing = prefs.getString(KEY_DEVICE_ID, null)
        if (existing != null) return existing
        val newId = UUID.randomUUID().toString()
        prefs.edit().putString(KEY_DEVICE_ID, newId).apply()
        return newId
    }

    fun hasTokens(): Boolean {
        return accessToken != null && refreshToken != null
    }

    override fun saveAuthTokens(accessToken: String, refreshToken: String) {
        this.accessToken = accessToken
        this.refreshToken = refreshToken
    }

    override fun clearAll() {
        // deviceId رو عمداً حفظ می‌کنیم تا بعد از logout، ورود مهمان بعدی
        // دوباره به همون حساب مهمان وصل بشه به‌جای ساخت یوزر جدید.
        val deviceId = prefs.getString(KEY_DEVICE_ID, null)
        prefs.edit().clear().apply()
        if (deviceId != null) {
            prefs.edit().putString(KEY_DEVICE_ID, deviceId).apply()
        }
    }

    companion object {
        private const val KEY_ACCESS_TOKEN = "access_token"
        private const val KEY_REFRESH_TOKEN = "refresh_token"
        private const val KEY_USER_ID = "user_id"
        private const val KEY_USERNAME = "username"
        private const val KEY_IS_GUEST = "is_guest"
        private const val KEY_DEVICE_ID = "device_id"
    }
}
