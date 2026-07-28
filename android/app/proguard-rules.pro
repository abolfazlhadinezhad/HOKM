# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.kts.
-keep class org.webrtc.** { *; }
-dontwarn org.webrtc.**

# ─────────────────────────────────────────────────────────────────────────
# فاز ۱۴ - قوانین لازم برای فعال‌کردن isMinifyEnabled=true بدون شکستن رفتار.
#
# نکته‌ی مهم: کلاس‌های data زیر پوشه‌ی domain/ هیچ @SerializedName ندارن -
# یعنی Gson مستقیماً بر اساس اسم property های Kotlin (که هم‌نام فیلدهای JSON
# سرورن) matching می‌کنه. اگه R8 این کلاس‌ها یا فیلدهاشون رو rename/remove کنه،
# deserialization بی‌سروصدا شکست می‌خوره (فیلد null/پیش‌فرض برمی‌گرده، نه کرش) -
# دقیقاً همون نوع باگی که تشخیصش سخته. پس کل پکیج domain رو keep می‌کنیم.
# ─────────────────────────────────────────────────────────────────────────
-keep class com.hokm.platform.domain.** { *; }
-keepclassmembers class com.hokm.platform.domain.** { *; }

# Retrofit: امضای generic متدهای suspend (Call<T>/Response<T>) باید حفظ بشه،
# وگرنه Retrofit در runtime نمی‌تونه نوع بدنه‌ی response رو resolve کنه.
-keepattributes Signature
-keepattributes *Annotation*
-keepattributes Exceptions
-keep interface com.hokm.platform.data.remote.** { *; }
-if interface * { @retrofit2.http.* <methods>; }
-keep,allowobfuscation interface <1>

# Gson: TypeToken و فیلدهای generic نیاز به Signature دارن (بالا keep شده).
-keep class com.google.gson.reflect.TypeToken { *; }
-keep class * extends com.google.gson.reflect.TypeToken

# Socket.IO / Engine.IO از reflection برای parse کردن event payload ها استفاده
# می‌کنه؛ کتابخانه خودش عمدتاً safe-guarded هست ولی warning های شناخته‌شده‌ی
# OkHttp/okio (وابستگی‌های ترانزیتیو Socket.IO) رو خاموش می‌کنیم.
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn javax.annotation.**

# AndroidX/Compose runtime کلاس‌های خودشون keep-rule داخلی (consumer-rules)
# دارن؛ نیازی به قانون دستی اضافه نیست.
