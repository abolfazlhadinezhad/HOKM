plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "com.hokm.platform"
    compileSdk = 35
    buildToolsVersion = "36.1.0"

    defaultConfig {
        applicationId = "com.hokm.platform"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

        // Backend server URL — override via BuildConfig or local.properties
        // 10.0.2.2 = آدرس ویژه‌ی Android Emulator (AVD) که به لوکال‌هاست کامپیوتر میزبان (ویندوز) اشاره می‌کنه
        // اگه روی دستگاه فیزیکی (نه امولاتور) تست می‌کنی، باید این رو به IP واقعی لن ویندوزت تغییر بدی (مثلاً 192.168.x.x)
        buildConfigField("String", "BASE_URL", "\"http://10.0.2.2:3000/api/\"")
        buildConfigField("String", "SOCKET_URL", "\"http://10.0.2.2:3000\"")
    }

    buildTypes {
        release {
            // فاز ۱۴ - قبلاً false بود یعنی هیچ R8 shrink/obfuscate/optimize روی
            // بیلد release اجرا نمی‌شد: کلاس‌های استفاده‌نشده (از جمله کل
            // androidx.material.icons.extended که خیلی حجیمه) کامل داخل APK
            // می‌موندن و زمان بارگذاری کلاس‌ها در startup هم بیشتر می‌شد.
            // isShrinkResources هم نیاز به minifyEnabled=true داره و منابع
            // استفاده‌نشده (drawable/values) رو حذف می‌کنه.
            // قبل از فعال‌کردن این، قوانین keep لازم (Gson model ها بدون
            // @SerializedName، امضای generic Retrofit، Socket.IO) به
            // proguard-rules.pro اضافه شد - حتماً بعد از این تغییر یک بیلد
            // release کامل + تست‌های اصلی (لاگین، ساخت room، یک match کامل،
            // کیف‌پول) اجرا بشه چون شکست خوردن این‌ها silent می‌تونه باشه
            // (فیلد null برمی‌گرده، نه کرش).
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }
}

dependencies {
    testImplementation(libs.junit)

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)

    // Compose
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.ui)
    implementation(libs.androidx.ui.graphics)
    implementation(libs.androidx.ui.tooling.preview)
    implementation(libs.androidx.material3)
    implementation(libs.androidx.material.icons.extended)
    implementation(libs.androidx.navigation.compose)
    debugImplementation(libs.androidx.ui.tooling)

    // Networking
    implementation(libs.retrofit)
    implementation(libs.retrofit.gson)
    implementation(libs.okhttp.logging)
    implementation(libs.gson)

    // Socket.IO
    implementation(libs.socket.io.client)

    // Secure storage
    implementation(libs.encrypted.shared.prefs)
	
	// فاز ۱۲ - WebRTC (سیگنالینگ mesh صوتی)
    // نسخه‌ی 1.3.10: هم‌ترازی صفحه‌ی حافظه‌ی ۱۶KB (16 KB page size) برای arm64-v8a/x86_64 رو پوشش می‌ده -
    // نسخه‌ی قدیمی‌تر 1.1.1 باعث هشدار «not compatible with 16 KB devices» روی libjingle_peerconnection_so.so می‌شد.
    // قبل از انتشار نهایی حتماً از mvnrepository.com/artifact/io.getstream/stream-webrtc-android چک کن که
    // نسخه‌ی جدیدتری منتشر نشده باشه.
    implementation("io.getstream:stream-webrtc-android:1.3.10")
}
