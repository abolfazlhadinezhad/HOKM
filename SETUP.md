# راهنمای راه‌اندازی (ویندوز)

> این پروژه رو کامل رو ویندوز و به‌صورت محلی (بدون سرور مجازی) پیش می‌بریم. جایی که قبلاً از pgAdmin استفاده کردی و فاز ۱ رو تموم کردی، همینجا مستند شده.

## ۱. نصب PostgreSQL (از طریق pgAdmin / نصب‌کننده‌ی رسمی ویندوز)

اگه هنوز نصب نکردی، از [postgresql.org/download/windows](https://www.postgresql.org/download/windows/) نصب‌کننده رو دانلود کن. این نصب‌کننده خودش **pgAdmin** رو هم همراه میاره.

بعد از نصب:

1. pgAdmin رو باز کن
2. روی سرورت (مثلاً `PostgreSQL 16`) کلیک کن و رمزی که موقع نصب گذاشتی رو وارد کن
3. راست‌کلیک روی `Databases` → `Create` → `Database...`
4. اسمش رو بذار `hokm_platform` و Save کن

(این کار قبلاً توسط خودت انجام شده ✅)

## ۲. تنظیم .env

فایل `.env` رو تو ریشه‌ی پروژه باز کن و `DATABASE_URL` رو با رمز واقعی خودت (همونی که تو pgAdmin وارد کردی) پر کن:

```
DATABASE_URL="postgresql://postgres:رمز_خودت@localhost:5432/hokm_platform?schema=public"
```

اگه رمزت کاراکتر خاص داره (`@`, `#`, `%` و...) باید URL-encode بشه — اگه به مشکل خوردی بگو تا کمک کنم.

## ۳. نصب dependencies

تو **PowerShell** یا ترمینال VS Code، داخل پوشه‌ی پروژه:

```powershell
npm install
```

## ۴. اجرای اولین migration

```powershell
npx prisma migrate dev --name init
```

این دستور:

- دیتابیس رو می‌سازه (اگه نساخته باشی)
- تمام جدول‌ها رو بر اساس schema.prisma می‌سازه
- Prisma Client رو generate می‌کنه

## ۵. بررسی جداول (اختیاری ولی توصیه‌شده)

```powershell
npx prisma studio
```

این یه رابط گرافیکی تو مرورگر باز می‌کنه که می‌تونی جدول‌ها و روابط رو ببینی.

## ۶. اجرای seed (داده‌ی نمونه)

بعد از این‌که `prisma/seed.js` رو بررسی کردی:

```powershell
node prisma/seed.js
```

## ۷. تست کوئری‌های آزمایشی

```powershell
node prisma/test-queries.js
```

---

## نکات مهم درباره‌ی این Schema

### چرا `Json` برای بعضی فیلدها؟

- `ruleSetJson` تو `GameSession`: چون قوانین سفارشی هر بازی متفاوته و نمی‌خوایم برای هر تنظیم یه ستون جدا بسازیم.
- `finalScoreJson` تو `GameResult`: ساختار امتیاز بین بازی‌های مختلف (حکم ۴نفره در مقابل بلوف) فرق می‌کنه.
- `eventsJson` تو `GameReplay`: کل تاریخچه‌ی رویدادهای بازی برای replay.

### چرا ELO جدا برای هر `gameType` هست؟

چون یه بازیکن ممکنه تو حکم استاد باشه ولی تازه شروع‌کننده‌ی بلوف — رنک هر بازی باید مستقل باشه. مدل `UserRank` این رو با `@@unique([userId, seasonId, gameType])` تضمین می‌کنه.

### چرا `CurrencyTransaction` جدا از `CurrencyWallet` هست؟

`CurrencyWallet` فقط موجودی فعلیه (برای خوندن سریع). `CurrencyTransaction` تاریخچه‌ی کامل هر تراکنشه — این برای audit، رفع اختلاف، و جلوگیری از تقلب حیاتیه. هر تراکنش `balanceAfter` رو هم ذخیره می‌کنه تا بشه صحت موجودی رو راستی‌آزمایی کرد.

### محدودیت قانونی/شرعی شرط‌بندی

همون‌طور که تو README اومده: هیچ مدلی برای انتقال مستقیم سکه/الماس بین دو بازیکن وجود نداره. `GameResultPlayer` فقط `scoreEarned` و `eloChange` داره — نه انتقال ارز. واریز سکه/الماس فقط از طریق `CurrencyTransaction` با نوع‌های مشخص (`EARN_*`, `PURCHASE_IAP`, `SPEND_*`) اتفاق می‌افته که همه یک‌طرفه از سیستم به کاربرن، نه بین دو کاربر.

### ClanWar و GameSession

یه `GameSession` می‌تونه اختیاری به یه `ClanWar` وصل باشه (`clanWarId`). این یعنی موتور بازی حکم نیازی نیست چیزی درباره‌ی کلن بدونه — منطق clan war یه لایه‌ی بالاتره که فقط تصمیم می‌گیره کدوم gameSession رو به کدوم war ربط بده.

## مرحله‌ی بعدی

بعد از این‌که مطمئن شدی migration درست اجرا شده و جدول‌ها ساخته شدن، فاز ۱ تمومه. می‌تونی بری سراغ فاز ۲ (راه‌اندازی بک‌اند پایه + اتصال به این دیتابیس از طریق Prisma Client).

---

# فاز ۲ — راه‌اندازی بک‌اند پایه

## ساختار پوشه‌ها

```
src/
  ├─ app.js              # تنظیمات Express (middleware, routes)
  ├─ server.js            # نقطه ورود اصلی - اجرای HTTP + Socket.IO
  ├─ config/
  │   ├─ prisma.js         # Prisma Client singleton
  │   └─ redis.js          # اتصال Redis
  ├─ routes/
  │   ├─ index.js          # جمع‌کننده‌ی مرکزی همه‌ی route ها
  │   └─ health.routes.js
  ├─ controllers/
  │   └─ health.controller.js
  ├─ services/             # منطق تجاری (فازهای بعدی پر می‌شه)
  ├─ sockets/
  │   └─ index.js          # راه‌اندازی پایه‌ی Socket.IO
  ├─ middlewares/
  │   └─ errorHandler.js
  └─ utils/                # توابع کمکی (فازهای بعدی)
```

## ۱. نصب Redis روی ویندوز

ساده‌ترین راه استفاده از **Memurai** (نسخه‌ی سازگار با Redis برای ویندوز) یا **WSL2** هست:

**گزینه‌ی الف - Memurai (ساده‌تر):**
از [memurai.com](https://www.memurai.com/get-memurai) نسخه‌ی رایگان Developer رو دانلود و نصب کن. بعد از نصب، به‌صورت خودکار روی پورت ۶۳۷۹ اجرا می‌شه (سرویس ویندوزی).

**گزینه‌ی ب - WSL2:**

```powershell
wsl --install
```

بعد داخل WSL:

```bash
sudo apt update && sudo apt install redis-server
sudo service redis-server start
```

هر دو گزینه باعث می‌شن `redis://localhost:6379` در دسترس باشه.

## ۲. آپدیت فایل `.env`

این خط‌ها رو به `.env` ت اضافه کن (کنار `DATABASE_URL`):

```
REDIS_URL="redis://localhost:6379"
PORT=3000
NODE_ENV=development
```

## ۳. نصب پکیج‌های جدید

```powershell
npm install
```

(چون `package.json` آپدیت شده و پکیج‌های express، socket.io، ioredis و... رو داره)

## ۴. اجرای سرور

```powershell
npm run dev
```

اگه همه‌چی درست باشه باید ببینی:

```
✅ Redis وصل شد
🚀 سرور روی پورت 3000 در حال اجراست
   http://localhost:3000
   Health check: http://localhost:3000/api/health
```

## ۵. تست Health Check

مرورگر رو باز کن یا با curl/Postman برو به:

```
http://localhost:3000/api/health
```

باید یه JSON با `"database": "ok"` و `"redis": "ok"` ببینی.

## ۶. تست Socket.IO

فایل `socket-test-client.html` رو مستقیم تو مرورگر باز کن (double-click کافیه). وقتی سرور روشنه، باید وضعیت "وصل شد ✅" رو ببینی. دکمه‌ی "فرستادن پیام تست" رو بزن و باید یه پاسخ از سرور تو لاگ صفحه ببینی.

## نکات مهم درباره‌ی این بخش

- **چرا Prisma Client singleton؟** چون در محیط توسعه با nodemon هر بار فایل عوض می‌شه ممکنه چند اتصال به دیتابیس باز بشه. با ذخیره‌ی instance روی `global`، از این مشکل جلوگیری می‌شه.
- **چرا Socket.IO فعلاً فقط `ping_test`/`pong_test` داره؟** طبق فاز ۲ در README، هنوز نباید منطق بازی وارد بشه — فقط باید مطمئن بشیم زیرساخت real-time درست کار می‌کنه. رویدادهای واقعی بازی (`join_room`, `play_card`, ...) تو فاز ۵ اضافه می‌شن.
- **چرا `errorHandler` آخرین middleware هست؟** تو Express، middleware های مدیریت خطا باید بعد از همه‌ی route ها ثبت بشن، وگرنه خطاها رو نمی‌گیرن.

## مرحله‌ی بعدی

بعد از این‌که health check و Socket.IO رو تست کردی، فاز ۲ تمومه. مرحله‌ی بعد **فاز ۳ — احراز هویت کاربر** با OTP و JWT هست.

---

# فاز ۳ — احراز هویت کاربر (OTP + JWT)

## فایل‌های جدید

```
src/
  ├─ utils/
  │   ├─ phoneNumber.js       # نرمال‌سازی و اعتبارسنجی شماره موبایل ایرانی
  │   └─ generateUsername.js  # ساخت یوزرنیم موقت برای کاربر تازه
  ├─ services/
  │   ├─ sms.service.js       # ارسال پیامک - فعلاً فقط provider "console" (mock)
  │   ├─ otp.service.js       # تولید/اعتبارسنجی OTP + rate-limit با Redis
  │   └─ token.service.js     # صدور/اعتبارسنجی JWT access و refresh
  ├─ middlewares/
  │   └─ auth.js               # میان‌افزار requireAuth برای route های محافظت‌شده
  ├─ controllers/
  │   └─ auth.controller.js
  └─ routes/
      └─ auth.routes.js
```

## نحوه‌ی کار فلو

1. کاربر شماره موبایلش رو می‌فرسته → `POST /api/auth/request-otp` → یه کد ۵رقمی تو کنسول سرور چاپ می‌شه (چون `OTP_SMS_PROVIDER=console`).
2. کاربر کد رو وارد می‌کنه → `POST /api/auth/verify-otp` → اگه کاربر با این شماره وجود نداشته باشه خودکار ساخته می‌شه (ثبت‌نام و ورود یک مسیرن). پاسخ شامل `accessToken` و `refreshToken` هست.
3. برای درخواست‌های محافظت‌شده، `accessToken` رو تو هدر `Authorization: Bearer <token>` بفرست.
4. وقتی `accessToken` منقضی شد (بعد از ۱۵ دقیقه)، با `POST /api/auth/refresh` و دادن `refreshToken`، یه جفت توکن جدید بگیر (توکن قدیمی باطل می‌شه - rotation).
5. برای خروج، `POST /api/auth/logout` با `refreshToken` - فقط همون refresh token رو باطل می‌کنه.

## چرا refresh token تو Redis ذخیره می‌شه نه دیتابیس؟

چون نیاز داریم بشه فوری باطلش کرد (logout، تشخیص سرقت توکن) بدون این‌که منتظر بمونیم امضای JWT خودش منقضی بشه (که ۳۰ روزه). هر refresh token یه `jti` (شناسه‌ی یکتا) داره که در Redis روی `refresh_token:<jti>` ذخیره می‌شه و مقدارش `userId` هست. وقتی توکن باطل می‌شه، همین کلید از Redis پاک می‌شه.

## چرا verify-otp هم ثبت‌نام هم ورود رو انجام می‌ده؟

چون تو اکثر اپ‌های مبتنی بر OTP، فرقی بین «کاربر جدید» و «کاربر قدیمی» از دید UX نیست - همیشه فقط شماره رو می‌گیری، کد می‌فرستی، کد رو تایید می‌کنی. اگه کاربر نبود می‌سازیمش. پاسخ `isNewUser: true/false` رو برمی‌گردونیم تا فرانت بتونه بعد از ثبت‌نام یه فلوی onboarding (مثلاً انتخاب یوزرنیم واقعی) نشون بده.

## تست دستی با curl (PowerShell)

```powershell
# ۱. درخواست کد
curl -X POST http://localhost:3000/api/auth/request-otp `
  -H "Content-Type: application/json" `
  -d '{\"phoneNumber\": \"09121234567\"}'
```

کد رو از لاگ کنسول سرور بردار (چون provider الان `console` هست)، بعد:

```powershell
# ۲. تایید کد (کد رو با همونی که تو کنسول چاپ شده جایگزین کن)
curl -X POST http://localhost:3000/api/auth/verify-otp `
  -H "Content-Type: application/json" `
  -d '{\"phoneNumber\": \"09121234567\", \"code\": \"12345\"}'
```

پاسخ شامل `accessToken` و `refreshToken` هست. بعد:

```powershell
# ۳. تست route محافظت‌شده
curl http://localhost:3000/api/auth/me `
  -H "Authorization: Bearer <accessToken اینجا>"
```

```powershell
# ۴. گرفتن توکن جدید
curl -X POST http://localhost:3000/api/auth/refresh `
  -H "Content-Type: application/json" `
  -d '{\"refreshToken\": \"<refreshToken اینجا>\"}'
```

```powershell
# ۵. خروج
curl -X POST http://localhost:3000/api/auth/logout `
  -H "Content-Type: application/json" `
  -d '{\"refreshToken\": \"<refreshToken اینجا>\"}'
```

## نکات امنیتی رعایت‌شده

- **rate-limit درخواست OTP**: هر شماره فقط هر ۶۰ ثانیه (`OTP_RESEND_COOLDOWN_SECONDS`) می‌تونه یه کد جدید بگیره.
- **محدودیت تلاش**: حداکثر ۵ تلاش اشتباه (`OTP_MAX_ATTEMPTS`) برای هر کد، بعدش باید کد جدید بگیره.
- **انقضای کد**: هر کد فقط ۱۲۰ ثانیه (`OTP_EXPIRES_IN_SECONDS`) معتبره.
- **یک‌بار‌مصرف بودن کد**: بعد از تایید موفق، `isUsed=true` می‌شه و دیگه قابل استفاده‌ی مجدد نیست؛ درخواست کد جدید هم کدهای قبلی و استفاده‌نشده رو باطل می‌کنه.
- **rotation در refresh**: هر بار که از `refreshToken` استفاده می‌شه، توکن قدیمی باطل و یکی جدید صادر می‌شه - جلوی استفاده‌ی مجدد از توکن دزدیده‌شده رو می‌گیره.
- **جداسازی access/refresh secret**: دو secret جدا برای دو نوع توکن، طبق `.env.example`.
- **چک isBanned**: هم موقع ورود و هم موقع refresh، وضعیت مسدودیت کاربر چک می‌شه.

## چیزی که هنوز نیست (فازهای بعدی)

- اتصال واقعی به ملی‌پیامک (`OTP_SMS_PROVIDER=melipayamak`) - فعلاً فقط throw می‌کنه که پیاده نشده.
- rate-limiter سطح HTTP (مثل express-rate-limit) روی کل API - این جزو سخت‌سازی امنیتی جامع‌تره، نه صرفاً فاز ۳.
- مدیریت نقش ادمین (admin/user separation) - اگه بعداً پنل مدیریتی جدا از این پلتفرم بخوای، باید مثل تجربه‌ی Tesign جدا از لاگین کاربر عادی پیاده بشه.

## مرحله‌ی بعدی

بعد از این‌که فلوی بالا رو با curl یا Postman تست کردی و همه‌چیز درست بود، فاز ۳ تمومه. مرحله‌ی بعد **فاز ۴ — منطق بازی حکم (فقط بک‌اند)** هست.

---

# فاز ۹ — سیستم رنک و امتیازدهی

## خلاصه

وقتی یک بازی با `mode: 'RANKED'` تموم می‌شه (یک تیم به ۷ ست می‌رسه)، `socketHandler.js` خودکار سرویس `rank.service.js` رو صدا می‌زنه تا:

1. یک `GameSession` + `GameResult` + `GameResultPlayer` در Postgres ثبت کنه (تاریخچه‌ی دائمی بازی).
2. امتیاز ELO هر ۴ بازیکن انسانی رو طبق فرمول استاندارد ELO (تیمی) به‌روزرسانی کنه.
3. لیگ (`RankTier`: BRONZE → SILVER → GOLD → DIAMOND → MASTER) هر بازیکن رو بر اساس امتیاز جدید تنظیم کنه.

بازی‌های `CASUAL` و `AI` هرگز روی امتیاز اثر نمی‌ذارن؛ فقط `RANKED`. بازیکن‌های ربات (`isBot: true`) از محاسبه‌ی امتیاز و ثبت رکورد حذف می‌شن - ربات‌ها رتبه ندارن.

## فرمول ELO

```
expectedScore(A, B) = 1 / (1 + 10^((eloB - eloA) / 400))
eloChange = round(K * (actualScore - expectedScore))
```

- `K = 32` (ضریب حساسیت - هر چی بزرگ‌تر، تغییر امتیاز هر بازی بزرگ‌تر)
- `actualScore` همیشه `1` برای تیم برنده و `0` برای تیم بازنده (نه امتیاز عددی مثل شطرنج، چون حکم بازی برد/باخت مطلقه)
- امتیاز هر **تیم** به‌جای هر بازیکن جداگانه محاسبه می‌شه: میانگین ELO دو بازیکن هم‌تیمی به‌عنوان "rating تیم" در فرمول استفاده می‌شه، بعد همون `eloChange` به هر دو بازیکن تیم اعمال می‌شه.
- امتیاز پایه‌ی هر بازیکن جدید: `1000`.

## دسته‌بندی لیگ (Tier)

| لیگ | حداقل امتیاز |
|---|---|
| BRONZE | ۰ |
| SILVER | ۱۱۰۰ |
| GOLD | ۱۲۵۰ |
| DIAMOND | ۱۵۰۰ |
| MASTER | ۱۸۰۰ |

## فصل (Season)

- همیشه دقیقاً یک فصل با `isActive: true` وجود داره؛ اگه سرور برای اولین بار بالا بیاد و هیچ فصلی نساخته باشی، اولین درخواست رنک خودکار یک فصل ۹۰روزه می‌سازه.
- `UserRank` هر کاربر **per-season** ذخیره می‌شه (کلید مرکب `userId+seasonId+gameType`) - یعنی امتیاز هر فصل جدا از فصل‌های قبلیه و فصل‌های قبلی برای آرشیو/تاریخچه باقی می‌مونن.
- برای بستن فصل جاری و شروع فصل جدید (امتیاز همه از نو از ۱۰۰۰ شروع می‌شه چون UserRank فصل جدید تازه ساخته می‌شه):
  ```bash
  npm run season:rotate            # فصل ۹۰ روزه (پیش‌فرض)
  npm run season:rotate -- 30       # فصل ۳۰ روزه سفارشی
  ```
  این دستور رو می‌شه با یک cron job در سرور واقعی زمان‌بندی کرد.

## API Endpoints

| Method | Endpoint | نیاز به لاگین | توضیح |
|---|---|---|---|
| GET | `/api/rank/season` | خیر | اطلاعات فصل جاری (نام، تاریخ شروع/پایان) |
| GET | `/api/rank/me` | بله | رتبه/آمار کاربر جاری (ELO، لیگ، تعداد بازی/برد، winRate، جایگاه در لیدربرد جهانی) |
| GET | `/api/rank/users/:userId` | خیر | رتبه/آمار یک کاربر دلخواه (برای دیدن پروفایل بازیکنان دیگه) |
| GET | `/api/rank/leaderboard?limit=&offset=` | خیر | لیدربرد جهانی فصل جاری (صفحه‌بندی‌شده، پیش‌فرض ۵۰ نفر) |
| GET | `/api/rank/leaderboard/friends` | بله | لیدربرد محدود به دوستان کاربر جاری (بر اساس `Friendship` از فاز ۱۱) |

### نمونه پاسخ `GET /api/rank/me`

```json
{
  "season": { "id": "...", "name": "فصل ۱", "startDate": "...", "endDate": "..." },
  "eloScore": 1240,
  "tier": "SILVER",
  "gamesPlayed": 18,
  "gamesWon": 11,
  "winRate": 61.1,
  "globalRank": 42
}
```

### نمونه پاسخ `GET /api/rank/leaderboard`

```json
{
  "season": { "id": "...", "name": "فصل ۱" },
  "entries": [
    { "rank": 1, "userId": "...", "username": "ali_hokm", "displayName": "علی", "avatarUrl": null, "eloScore": 1820, "tier": "MASTER", "gamesPlayed": 50, "gamesWon": 38 }
  ]
}
```

## چطور به بازی RANKED وصل می‌شه؟

بازیکن با `room:create` و `{ mode: 'RANKED' }` یک اتاق رنک می‌سازه (همون فلوی `room:join`/`game:start` معمولی). وقتی بازی با `game:play_card` به `matchOver` برسه، سرور خودکار:

1. `rankService.applyRankedMatchResult(...)` رو صدا می‌زنه.
2. نتیجه (تغییر ELO هر بازیکن) رو در فیلد `rankChanges` رویداد `game:match_over` قرار می‌ده:
   ```json
   {
     "winningTeam": 0,
     "setsWon": { "0": 7, "1": 4 },
     "rankChanges": [
       { "userId": "...", "seat": 0, "team": 0, "didWin": true, "eloBefore": 1000, "eloAfter": 1016, "eloChange": 16, "tierBefore": "BRONZE", "tierAfter": "BRONZE", "gamesPlayed": 1, "gamesWon": 1 }
     ]
   }
   ```
   اگه بازی `CASUAL`/`AI` بوده، `rankChanges` همیشه `null` است.

اگه ثبت رتبه به هر دلیلی (مثلاً قطعی دیتابیس) خطا بده، `game:match_over` باز هم emit می‌شه (بدون `rankChanges`) تا بازیکنان از پایان بازی مطلع بشن - خطا فقط لاگ می‌شه و مانع بقیه‌ی فلو نمی‌شه.

## فایل‌های این فاز

```
src/services/rank.service.js          # فرمول ELO، لیگ، فصل، اعمال نتیجه، لیدربرد
src/controllers/rank.controller.js    # هندلرهای HTTP
src/routes/rank.routes.js             # route های /api/rank/*
scripts/rotateSeason.js               # CLI برای چرخش فصل
src/__tests__/rank.service.test.js            # تست‌های واحد فرمول ELO/لیگ/فصل/لیدربرد
src/__tests__/socketHandler.rankedMatch.test.js  # تست integration هوک رنک در پایان بازی
```

تغییرات کوچک در فایل‌های فاز‌های قبلی:
- `src/sockets/socketHandler.js` — هوک فراخوانی `rank.service` در انتهای `matchOver`، به‌علاوه حفظ `game.startedAt` در تمام مسیرهایی که `room.game` رو دوباره می‌سازن (برای محاسبه‌ی درست `durationSeconds`).
- `src/services/room.service.js` — `startGame` حالا `room.game.startedAt` رو ثبت می‌کنه.
- `src/routes/index.js` — `router.use('/rank', rankRoutes)` اضافه شد.

## چیزی که هنوز نیست (فازهای بعدی)

- صفحه‌ی آمار بازیکن در اپ اندروید (UI مصرف‌کننده‌ی این API ها) - طبق تصمیم فعلی به بعد موکول شده.
- اعتبارسنجی مقدار `mode` روی `room:create` (الان هر رشته‌ای پذیرفته می‌شه؛ در عمل فقط `'RANKED'` اثر داره ولی بهتره سمت سرور به enum واقعی محدود بشه - جزو سخت‌سازی امنیتی جامع‌تر فاز ۱۵ است).
- امتیاز ELO فردی به‌جای میانگین تیمی (در حال حاضر هر دو بازیکن یک تیم دقیقاً یک مقدار eloChange می‌گیرن).