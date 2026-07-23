# راه‌اندازی ویس‌چت (فاز ۱۲) - سمت اندروید

این پروژه (همون‌طور که آپلود شده) هیچ فایل `build.gradle`/`build.gradle.kts`
نداره - فقط پوشه‌ی `src/` - پس نمی‌شه از اینجا وابستگی‌های جدید رو مستقیم به
پروژه اضافه کرد. کدهای فاز ۱۲ (`VoiceChatManager.kt` و بقیه‌ی فایل‌های پوشه‌ی
`voice/`) به کتابخانه‌ی رسمی **WebRTC اندروید گوگل** (پکیج `org.webrtc.*`)
وابسته‌ان که باید دستی به پروژه‌ی خودت اضافه کنی.

## ۱. وابستگی Gradle

به فایل `build.gradle.kts` (ماژول `app`) این خط رو اضافه کن:

```kotlin
dependencies {
    // ... بقیه‌ی وابستگی‌های موجود (Compose, Retrofit, socket.io-client و...)

    // فاز ۱۲ - WebRTC (سیگنالینگ mesh صوتی)
    implementation("io.getstream:stream-webrtc-android:1.1.1")
}
```

**چرا `stream-webrtc-android` به‌جای `org.webrtc:google-webrtc` مستقیم؟**
پکیج رسمی گوگل (`org.webrtc:google-webrtc`) دیگه به‌صورت فعال روی Maven
Central منتشر نمی‌شه و نسخه‌های موجودش قدیمی و rebuild-نشده‌ان. **stream-webrtc-android**
(ساخته‌شده توسط Stream، نه یک فورک دلخواه) دقیقاً همون کتابخانه‌ی بومی
WebRTC گوگل رو build و منتشر می‌کنه و **API اش کاملاً یکسان با `org.webrtc.*`**
هست (همون کلاس‌های `PeerConnectionFactory`, `PeerConnection`, `SessionDescription`,
`IceCandidate` و...) - یعنی کدهای این فاز (که همه از `org.webrtc.*` ایمپورت
می‌کنن) بدون هیچ تغییری باهاش کار می‌کنه. قبل از اضافه‌کردن، حتماً آخرین
نسخه رو از صفحه‌ی Maven این پکیج (mvnrepository.com/artifact/io.getstream/stream-webrtc-android)
یا ریلیزهای GitHub (github.com/GetStream/webrtc-android) چک کن، چون
شماره‌ی نسخه‌ی بالا ممکنه در زمان build شما قدیمی شده باشه.

اگه ترجیح می‌دی از پکیج رسمی گوگل استفاده کنی (مثلاً اگه سازمانت محدودیت
تأمین‌کننده‌ی ثالث داره)، باید یا خودت از سورس WebRTC گوگل build بگیری، یا
یک mirror معتبر دیگه (مثل `org.webrtc:google-webrtc` نسخه‌های قدیمی‌تر که
هنوز روی JCenter/Maven Central موجودن) پیدا کنی - در هر دو حالت، چون API
یکسانه، کدهای این فاز بدون تغییر کار می‌کنن.

## ۲. مجوز میکروفون

مجوزهای لازم (`RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`) از قبل به
`AndroidManifest.xml` اضافه شده‌ن. درخواست مجوز runtime هم داخل خودِ
`VoiceChatBar.kt` (با `rememberLauncherForActivityResult`) پیاده شده - نیازی
به کد اضافه در Activity نیست.

## ۳. ProGuard/R8 (در صورت فعال‌بودن minify برای build release)

اگه پروژه‌ات minification فعال داره، این قانون رو به `proguard-rules.pro`
اضافه کن (کتابخانه‌ی WebRTC از JNI و reflection داخلی زیاد استفاده می‌کنه):

```proguard
-keep class org.webrtc.** { *; }
-dontwarn org.webrtc.**
```

## ۴. فایل‌های این فاز

| فایل | مسئولیت |
|---|---|
| `data/socket/SocketEvents.kt` | ثابت‌های رویداد `voice:*` |
| `domain/Voice.kt` | مدل‌های داده (`VoiceParticipant`, `VoiceWindowReason`, `VoiceChatUiState`, ...) |
| `data/socket/SocketManager.kt` | متدهای `voiceJoin/voiceLeave/voiceSignal/voiceMute/voiceSpeaking` + لیسنرهای `voice:*` |
| `voice/VoiceChatManager.kt` | لایه‌ی WebRTC خام (mesh، بدون هیچ وابستگی به Compose/ViewModel) |
| `voice/VoiceChatViewModel.kt` | پل بین `SocketManager`+`VoiceChatManager` و UI (یک `VoiceChatUiState` واحد) |
| `voice/VoiceChatBar.kt` | خودِ UI (دکمه‌ی میکروفون + آواتار شرکت‌کنندگان + شمارش‌معکوس) |
| `di/AppContainer.kt` | `voiceChatManager` به‌عنوان singleton سطح اپ |

## ۵. رفتار فعال/غیرفعال شدن (خلاصه)

سرور (نه کلاینت) تعیین می‌کنه ویس کِی مجازه - `VoiceChatBar` صرفاً واکنش
نشون می‌ده:

- **اتاق‌انتظار روم PRIVATE** (قبل از شروع بازی): همیشه باز، تا حاکم دکمه‌ی
  «شروع بازی» رو بزنه.
- **وسط خودِ یک دست بازی**: همیشه بسته.
- **بین دو دست متوالی**: ۱۰ ثانیه باز.
- **بعد از پایان کل بازی**: ۳۰ ثانیه باز.

جزئیات کامل پروتکل (رویدادهای socket، ساختار JSON) در `phase12-voice-api.md`
سمت بک‌اند مستند شده.

## ۶. تست کردن

چون این محیط کامپایلر Kotlin نداره (فقط `java`، بدون `kotlinc`)، کدهای این
فاز *به‌صورت خودکار build/compile نشدن* - فقط با بازبینی دستی (imports،
balance آکولاد/پرانتز، تطابق signature) بررسی شدن. توصیه می‌شه بعد از اضافه‌
کردن وابستگی گرادل بالا، حتماً یک build کامل (`./gradlew assembleDebug`)
بگیری و با دو دستگاه/امولاتور واقعی یک تماس صوتی رو امتحان کنی قبل از انتشار.
