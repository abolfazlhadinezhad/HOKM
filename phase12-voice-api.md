# فاز ۱۲ — ویس‌چت (مستندات API بک‌اند)

این سند فقط بخش **بک‌اند** فاز ۱۲ رو پوشش می‌ده. رندر واقعی صدا (گرفتن
میکروفون، پخش صدای بازیکنان دیگه، UI میوت/نشانگر صحبت‌کردن) هنوز پیاده
نشده - سمت اندروید، فاز‌های بعدی.

## معماری

**WebRTC با توپولوژی mesh کامل** (Full Mesh Peer-to-Peer) - هر بازیکن یک
`RTCPeerConnection` مستقیم با هر بازیکن دیگه‌ی همون room برقرار می‌کنه.
چون یک room حکم حداکثر ۴ نفره‌ست، این یعنی حداکثر ۶ اتصال دوطرفه‌ی همزمان -
از نظر پهنای باند و پیچیدگی کاملاً قابل‌قبوله و نیازی به SFU/media server
جداگانه (مثل mediasoup یا LiveKit) نیست.

**نقش بک‌اند فقط signaling است**: رد و بدل کردن SDP offer/answer و ICE
candidate بین دو بازیکن، از طریق Socket.IO. خودِ جریان صدا هرگز از سرور
اصلی برنامه رد نمی‌شه - مستقیم بین دو کلاینت (یا با relay از طریق TURN، در
صورت نیاز شبکه) جابه‌جا می‌شه.

| بخش | فایل‌ها |
|---|---|
| منطق state ویس (عضویت/میوت/speaking) + پیکربندی ICE | `src/services/voice.service.js` |
| رویدادهای Socket.IO (signaling) | `src/sockets/socketHandler.js` (بخش «Voice Chat Events») |
| REST endpoint پیکربندی ICE | `src/controllers/voice.controller.js`, `src/routes/voice.routes.js` |

هیچ مدل دیتابیس جدیدی اضافه نشده - state کانال ویس کاملاً **in-memory**‌ است
(دقیقاً مثل `roomManager.js`)، چون لحظه‌ای‌ست: با ری‌استارت سرور یا قطع
اتصال، کلاینت با اتصال مجدد سوکت دوباره `voice:join` می‌زنه.

## متغیرهای محیطی جدید (`.env`) - اختیاری

```
TURN_SERVER_URL=""            # مثلاً "turn:turn.example.com:3478" یا چند آدرس با کاما
TURN_SERVER_USERNAME=""
TURN_SERVER_CREDENTIAL=""
```

بدون این‌ها، فقط STUN عمومی گوگل (`stun:stun.l.google.com:19302`) استفاده
می‌شه که برای اکثر شبکه‌ها (NAT ساده) کافیه. TURN فقط برای شبکه‌های
محدودتر لازم می‌شه (NAT متقارن، برخی محدودیت‌های شبکه‌ی موبایل ایران).

---

## REST Endpoint

| Method | Path | Auth | توضیح |
|---|---|---|---|
| GET | `/api/voice/ice-servers` | 🔒 | پیکربندی ICE servers (STUN/TURN) - قابل‌فراخوانی حتی قبل از اتصال سوکت |

پاسخ:
```json
{ "iceServers": [{ "urls": ["stun:stun.l.google.com:19302"] }] }
```

---

## رویدادهای Socket.IO

پیش‌نیاز همه‌ی رویدادهای زیر: کاربر باید همین الان در یک `room` نشسته باشه
(همون room بازی - کانال ویس مستقل تعریف نمی‌شه، همیشه به یک room بازی
متصله).

### `voice:join` (client → server, با callback)

وارد کانال صوتی room فعلی می‌شه.

**ورودی:** چیزی لازم نیست (`{}`)

**callback response:**
```json
{
  "iceServers": [{ "urls": ["stun:stun.l.google.com:19302"] }],
  "participants": [{ "userId": "...", "seat": 1, "muted": false, "speaking": false }]
}
```
`participants` لیست بازیکنانی‌ست که از قبل در کانال ویس بودن (نه شامل خودِ
کاربر) - کلاینت باید برای هرکدوم یک `RTCPeerConnection` بسازه و **offer
بفرسته** (initiator خودِ کلاینت تازه‌واردشونده‌ست، تا race دوطرفه‌ی offer
پیش نیاد).

**اثر جانبی:** به بازیکنانی که از قبل در کانال ویس بودن، رویداد
`voice:peer_joined` می‌فرسته (تا منتظر offer از عضو جدید بمونن) و به کل
room، `voice:participants` به‌روزشده رو broadcast می‌کنه.

### `voice:leave` (client → server)

خروج آگاهانه از کانال صوتی، بدون ترک خودِ room بازی. ورودی لازم نداره.
همچنین به‌صورت خودکار در این موارد صدا زده می‌شه: `room:leave`، و قطع
اتصال سوکت (`disconnect`).

**اثر جانبی:** به بقیه‌ی اعضای ویس، `voice:peer_left { roomId, userId }`
می‌فرسته (تا `RTCPeerConnection` مربوطه رو ببندن) و `voice:participants`
به‌روزشده رو به کل room broadcast می‌کنه.

### `voice:signal` (client → server، بدون callback)

رله‌ی پیام سیگنالینگ WebRTC (SDP offer/answer یا ICE candidate) بین دو
بازیکن. سرور محتوای `signal` رو تفسیر نمی‌کنه - فقط عیناً به سوکتِ
`targetUserId` تحویل می‌ده.

**ورودی:**
```json
{ "targetUserId": "...", "signal": { "type": "offer", "sdp": "..." } }
```

اعتبارسنجی سمت سرور: فرستنده باید خودش همین الان عضو کانال ویس همون room
باشه، و `targetUserId` هم باید در همون room بازی حضور داشته باشه - وگرنه
با کد خطای `NOT_IN_VOICE` یا `PEER_NOT_IN_ROOM` رد می‌شه (جلوگیری از سیگنال
دلخواه به هر کاربری در سراسر سرور).

**رویداد دریافتی روی کلاینت مقصد:**
```json
{ "fromUserId": "...", "signal": { "type": "offer", "sdp": "..." } }
```

### `voice:mute` (client → server، بدون callback)

قطع/وصل میکروفون خودش.

**ورودی:** `{ "muted": true }`

**اثر جانبی:** `voice:participants` به‌روزشده به کل room broadcast می‌شه.
میوت‌کردن، نشانگر `speaking` کاربر رو هم خودکار خاموش می‌کنه.

### `voice:speaking` (client → server، بدون callback)

نشانگر «در حال صحبت‌کردن». **سرور هیچ پردازش صوتی‌ای انجام نمی‌ده** - کلاینت
با voice-activity-detection محلی خودش (مثلاً بر اساس سطح صدای ورودی
میکروفون) تشخیص می‌ده و فقط رویداد تغییر وضعیت رو می‌فرسته. توصیه می‌شه
کلاینت این رویداد رو throttle کنه (مثلاً حداکثر هر ۳۰۰ میلی‌ثانیه یک‌بار)
تا ترافیک اضافی روی سوکت ایجاد نشه - این throttle سمت سرور اعمال نشده.

**ورودی:** `{ "speaking": true }`

**اثر جانبی:** `voice:speaking { userId, speaking }` به بقیه‌ی سوکت‌های
room (نه خودِ فرستنده) broadcast می‌شه. بازیکن میوت‌شده نمی‌تونه
`speaking: true` بشه (سرور به‌زور `false` نگه می‌داره).

### `voice:participants` (server → client، broadcast)

هر بار ترکیب کانال ویس تغییر کنه (join/leave/mute)، به **همه‌ی سوکت‌های
room** (نه فقط اعضای ویس) پخش می‌شه - چون بازیکنی که خودش هنوز وارد ویس
نشده هم باید بتونه نشانگر میکروفون/صحبت‌کردن رو کنار صندلی بقیه ببینه.

```json
{
  "roomId": "...",
  "participants": [
    { "userId": "...", "seat": 0, "muted": false, "speaking": true }
  ]
}
```

---

## نمونه فلوی کامل (۲ بازیکن)

```
Player A                          Server                          Player B
   |--- voice:join ------------------>|                                |
   |<-- callback: {iceServers, []} ---|                                |
   |                                   |<--- voice:join ----------------|
   |<-- voice:peer_joined(B) ----------|                                |
   |                                   |--- callback: {iceServers,[A]} ->|
   | (A می‌سازه RTCPeerConnection با B و offer می‌فرسته)                 |
   |--- voice:signal(target=B, offer)->|                                |
   |                                   |--- voice:signal(from=A, offer)->|
   |                                   |<-- voice:signal(target=A,answer)|
   |<-- voice:signal(from=B, answer) --|                                |
   | (ICE candidate‌ها هم از همین مسیر voice:signal رد و بدل می‌شن)      |
   | (اتصال P2P برقرار می‌شه - صدا مستقیم بین A و B، نه از سرور)          |
```

## نکات امنیتی رعایت‌شده

- `voice:signal` فقط بین دو نفری مجازه که هر دو **همین الان در همون room
  بازی** حضور دارن (نه هر دو userId دلخواه در کل سرور).
- فرستنده باید خودش عضو کانال ویس باشه (`voice:join` زده باشه) قبل از
  اینکه بتونه سیگنال بفرسته.
- سرور به محتوای SDP/ICE هیچ اعتمادی نمی‌کنه و صرفاً opaque relay می‌کنه -
  اعتبارسنجی امنیتی محتوای WebRTC (DTLS/SRTP) خودِ پروتکل WebRTC انجامش
  می‌ده.
- با خروج از room (`room:leave`) یا قطع اتصال (`disconnect`)، کاربر
  خودکار از کانال ویس هم خارج می‌شه - نشتی peer connection «یتیم» روی
  کلاینت‌های دیگه با `voice:peer_left` جلوگیری می‌شه.
