# فاز ۱۴ — بهینه‌سازی عملکرد اندروید

این سند خلاصه‌ی کاری‌یه که برای بخش اندروید فاز ۱۴ انجام شد: بررسی دستی کد
(همون‌طور که در فیکس‌های بک‌اند، بدون پروفایلر خودکار چون پروژه Gradle
کامل - wrapper/settings.gradle/version catalog - آپلود نشده بود و امکان
اجرای واقعی اپ روی امولاتور در sandbox نبود).

## خلاصه‌ی فیکس‌ها

### ۱. غیرفعال بودن R8 shrink/minify روی بیلد release (بیشترین تاثیر)

`build.gradle.kts` روی `isMinifyEnabled = false` تنظیم شده بود، یعنی هیچ
shrink/obfuscate/optimize ای روی بیلد release اجرا نمی‌شد. نتیجه:

- کل `androidx.material.icons.extended` (کتابخانه‌ای که هزاران آیکون داره
  ولی این اپ فقط چندتاشون رو استفاده می‌کنه) بدون shrink داخل APK می‌موند
- کلاس‌های استفاده‌نشده حذف نمی‌شدن → APK بزرگ‌تر، زمان بارگذاری کلاس‌ها در
  startup بیشتر - دقیقاً همون آیتم چک‌لیست «کاهش زمان بارگذاری اولیه‌ی اپ»

**فیکس:** `isMinifyEnabled = true` و `isShrinkResources = true` شد.

**نکته‌ی مهم امنیتی/ریسک این فیکس:** فعال‌کردن R8 بدون keep-rule درست
می‌تونه اپ رو silent بشکنه، نه crash کنه. مشخصاً: کلاس‌های `data class`
زیر `domain/` (که خروجی/ورودی Gson هستن) هیچ‌کدوم `@SerializedName` ندارن -
Gson مستقیماً بر اساس اسم property مچ می‌کنه. اگه R8 این فیلدها رو rename
کنه، deserialization بی‌سروصدا شکست می‌خوره (فیلد `null`/پیش‌فرض برمی‌گرده،
نه exception). به همین خاطر `proguard-rules.pro` این قوانین رو گرفت:

- `-keep class com.hokm.platform.domain.** { *; }` (و keepclassmembers) -
  همه‌ی مدل‌های Gson دست‌نخورده می‌مونن
- `-keepattributes Signature/*Annotation*/Exceptions` + قانون مخصوص
  اینترفیس‌های `@retrofit2.http.*` زیر `data/remote/` - امضای generic که
  Retrofit در runtime برای resolve کردن نوع بدنه‌ی response بهش نیاز داره
- `TypeToken` گرفته شد
- `-dontwarn` برای okhttp/okio/javax.annotation (وابستگی‌های ترانزیتیو
  Socket.IO که warning‌های بی‌ضرر می‌دن)
- قانون قبلی WebRTC (`org.webrtc.**`) دست‌نخورده موند - چون از JNI استفاده
  می‌کنه، از قبل درست بود.

فایل‌ها: `build.gradle.kts`, `proguard-rules.pro`

**⚠️ این فیکس تست نشده.** چون Gradle wrapper/settings.gradle/version
catalog (`libs.versions.toml`) بخشی از فایل‌های آپلودشده نبودن، و sandbox
هم به Google Maven/dl.google.com دسترسی نداره، امکان اجرای واقعی
`./gradlew assembleRelease` نبود. **قبل از انتشار حتماً یک بیلد release
کامل بگیر و مسیرهای حساس رو دستی تست کن:** لاگین/refresh token
(`AuthRepository`)، ساخت room و یک match کامل تا آخر (`GameState` parsing)،
کیف‌پول (`WalletSummary`)، و یک اتصال ویس‌چت. اگه هرکدوم مقدار `null`ی
نشون دادن که قبلاً نبود، احتمالاً یک کلاس/فیلد دیگه هم به keep-rule نیاز
داره.

### ۲. تخصیص مجدد Brush در هر recomposition، در `PlayingCardView`

دو گرادیانت (روی کارت و پشت کارت) کاملاً ثابت بودن و به هیچ پارامتری
وابسته نبودن، ولی هر بار که `PlayingCardView` recompose می‌شد (که برای
کارت‌های دست و وسط میز، به‌خاطر انیمیشن‌های `graphicsLayer`/
`animateFloatAsState` مدام اتفاق می‌افته) این دو `Brush.linearGradient` از
نو ساخته می‌شدن. چون این کامپوننت هم برای تا ۱۳ کارت دست بازیکن و هم برای
کارت‌های وسط میز صدا زده می‌شه، این یعنی تخصیص شیء بی‌خودی که با تعداد
کارت‌های در حال انیمیشن ضرب می‌شه.

**فیکس:** دو گرادیانت به ثابت‌های سطح فایل (`FACE_DOWN_GRADIENT`,
`FACE_UP_GRADIENT`) تبدیل شدن که فقط یک‌بار ساخته می‌شن.

فایل: `src/main/java/com/hokm/platform/ui/game/PlayingCardView.kt`

## چیزهایی که بررسی شدن ولی مشکل واقعی نبودن

- **`jsonToMap`/`jsonToList` در `SocketManager`** (تبدیل بازگشتی
  `JSONObject`/`JSONArray` به `Map`/`List` عمومی روی هر رویداد سوکت): در
  نگاه اول شبیه معادل اندرویدی فیکس شماره‌ی ۱ بک‌اند (GET/parse اضافه‌ی
  Redis) به‌نظر می‌رسید، ولی برخلاف بک‌اند - که `room.game` شامل
  `trickHistory`/`roundHistory` کامله و با طول match بزرگ می‌شه - payload
  سمت اندروید از قبل کوچیکه: طبق کامنت خودِ کد، دست حریف‌ها فقط
  `{cardCount}` میاد نه لیست کامل کارت، و `currentTrick` حداکثر ۴ کارته.
  این deep-copy هزینه‌ی محسوسی نداره؛ دست نخورد.
- **Eager instantiation ی `VoiceChatManager` در `AppContainer`**: نگرانی
  اولیه این بود که راه‌اندازی JNI/WebRTC (`PeerConnectionFactory`) موقع
  باز شدن اپ اتفاق بیفته. چک شد که `initializeIfNeeded()` (تنها جایی که
  واقعاً JNI صدا زده می‌شه) فقط lazy و از `VoiceChatViewModel.
  startLocalAudio()` فراخوانی می‌شه - ساخت خودِ کلاس `VoiceChatManager`
  هیچ کار سنگینی نمی‌کنه. این بخش از قبل درست بود.
- **`PlayerHandArc`/`TrickArea`** (چیدمان و انیمیشن دست/میز): منطق
  overlap/زاویه/arc با کامنت‌های رگرسیون قبلی (فاصله‌ی کارت‌ها، مارکر
  گوشه‌ای) مستند شده و به‌نظر درست میاد؛ مشکل عملکردی مشخصی توش پیدا نشد.

## چیزی که عمداً بررسی/تغییر داده نشد

- **بخش وب (React)**: هیچ فایلی از پروژه‌ی وب آپلود نشده بود، پس آیتم
  «بهینه‌سازی نسخه‌ی وب از نظر حجم باندل و سرعت رندر» از چک‌لیست دست‌نخورده
  موند.
- **تست واقعی روی دستگاه/امولاتور** (زمان بارگذاری اولیه‌ی قبل/بعد، مصرف
  حافظه/باتری Compose recomposition، اندازه‌ی نهایی APK قبل/بعد minify):
  هیچ‌کدوم قابل‌اجرا نبودن چون پروژه‌ی Gradle کامل نبود و sandbox به
  Google Maven دسترسی نداشت. این‌ها باید رو سیستم خودت (که قبلاً
  `./gradlew` روش کار کرده) اجرا بشن - دقیقاً مثل تست بار بک‌اند.

## پیشنهاد بعدی

بعد از این‌که یک بیلد release گرفتی:
1. اندازه‌ی APK قبل/بعد رو مقایسه کن (`ls -la app-release.apk` قبل و بعد
   از این تغییر، یا `bundletool` اگه از AAB استفاده می‌کنی).
2. مسیرهای حساس بالا رو دستی تست کن (لاگین، room، match کامل، کیف‌پول،
   ویس‌چت).
3. اگه بخوای عمیق‌تر بری، فعال‌کردن Layout Inspector's recomposition
   counts (یا `Modifier.Node` tracing) روی `GameScreen` حین یک match واقعی
   می‌تونه نشون بده آیا کامپوننت‌های دیگه‌ای هم (غیر از `PlayingCardView`)
   بیشتر از لازم recompose می‌شن.
