# فاز ۱۰ — اقتصاد و شاپ (مستندات API بک‌اند)

این سند فقط بخش‌های **بک‌اند** فاز ۱۰ رو پوشش می‌ده. صفحات اپ اندروید (شاپ،
پرداخت، اعمال آیتم در UI بازی) هنوز پیاده نشدن.

## خلاصه‌ی چیزی که اضافه شده

| بخش | فایل‌ها |
|---|---|
| کیف‌پول (سکه/الماس) | `services/wallet.service.js`, `controllers/wallet.controller.js`, `routes/wallet.routes.js` |
| جایزه‌ی روزانه‌ی لاگین | `services/dailyReward.service.js`, `controllers/dailyReward.controller.js`, `routes/dailyReward.routes.js` |
| شاپ (خرید/فعال‌سازی آیتم) | `services/shop.service.js`, `controllers/shop.controller.js`, `routes/shop.routes.js` |
| درگاه پرداخت زرین‌پال (خرید الماس) | `services/payment.service.js`, `controllers/payment.controller.js`, `routes/payment.routes.js` |
| پاداش سکه‌ی پایان بازی | `services/matchReward.service.js` (از `sockets/socketHandler.js` صدا زده می‌شه، endpoint مستقیم نداره) |

مدل‌های جدید دیتابیس (`prisma/schema.prisma`): `DailyLoginClaim`, `GemPackage`,
`PaymentOrder`, `PaymentOrderStatus`. مدل‌های `CurrencyWallet`,
`CurrencyTransaction`, `ShopItem`, `UserInventoryItem` از قبل (فاز ۱) در
schema بودن ولی هیچ سرویس/route ای براشون نبود - این فاز اون‌ها رو فعال کرد.

## ⚠️ قدم لازم قبل از اجرا: migration و generate

```bash
npx prisma migrate dev --name phase10_economy
npx prisma generate
node prisma/seed.js   # اختیاری - آیتم شاپ و بسته‌ی الماس نمونه اضافه می‌کنه (فقط dev/test)
```

این محیط (sandbox) دسترسی شبکه به `binaries.prisma.sh` نداشت، پس migration
واقعی هیچ‌وقت اجرا نشد - schema فقط با بازبینی دستی چک شده. **حتماً روی
محیط خودتون این دستورات رو اجرا کنید** قبل از استفاده از فایل‌های این فاز.

## متغیرهای محیطی جدید (`.env`)

```
ZARINPAL_MERCHANT_ID="<merchant id از پنل زرین‌پال>"
ZARINPAL_SANDBOX="true"   # روی production حتماً false
ZARINPAL_CALLBACK_URL="https://yourdomain.com/api/payment/callback"
```

بدون این‌ها، `/api/payment/request` با خطای `503` رد می‌شه (بقیه‌ی endpoint
های اقتصاد بدون این متغیرها هم کار می‌کنن).

---

## Endpoint ها

همه‌ی مسیرها زیر `/api` هستن. `🔒` یعنی نیازمند هدر `Authorization: Bearer <token>`.

### کیف‌پول

| Method | Path | Auth | توضیح |
|---|---|---|---|
| GET | `/wallet/me` | 🔒 | موجودی سکه/الماس کاربر جاری |
| GET | `/wallet/transactions?limit=&offset=` | 🔒 | تاریخچه‌ی تراکنش‌ها (جدیدترین اول) |

### جایزه‌ی روزانه

| Method | Path | Auth | توضیح |
|---|---|---|---|
| GET | `/daily-reward/status` | 🔒 | `{claimedToday, currentStreak, nextRewardCoin, nextStreakDay, todayRewardCoin}` |
| POST | `/daily-reward/claim` | 🔒 | جایزه‌ی امروز رو می‌گیره؛ اگه قبلاً گرفته `409` |

جدول پاداش بر اساس streak (روز متوالی): `[50, 75, 100, 125, 150, 200, 300]`
سکه برای روزهای ۱ تا ۷، بعد از روز ۷ چرخه از نو شروع می‌شه. اگه یک روز رو از
دست بده، streak از روز ۱ ریست می‌شه.

### شاپ

| Method | Path | Auth | توضیح |
|---|---|---|---|
| GET | `/shop/items?category=` | اختیاری | لیست آیتم‌ها؛ اگه لاگین باشه فیلد `owned` هم داره |
| GET | `/shop/inventory` | 🔒 | آیتم‌های مالکیت‌شده‌ی کاربر + `isActive` |
| POST | `/shop/purchase` | 🔒 | body: `{shopItemId, currencyType?}` - کسر سکه/الماس + ثبت مالکیت |
| POST | `/shop/activate` | 🔒 | body: `{shopItemId}` - فعال‌سازی آیتم در پروفایل (مثلاً طرح پشت کارت جاری) |

`category` یکی از: `CARD_BACK`, `TABLE_THEME`, `BACKGROUND`, `AVATAR_FRAME`,
`AVATAR`, `USERNAME_COLOR`, `EMOTE`, `SOUND_EFFECT`, `WIN_ANIMATION`.

فقط دسته‌های دارای یک "اسلات فعال" در `Profile` قابل `activate` هستن:
`CARD_BACK`, `TABLE_THEME`, `BACKGROUND`, `AVATAR_FRAME`, `USERNAME_COLOR`.
بقیه (`EMOTE`, `SOUND_EFFECT`, `WIN_ANIMATION`, `AVATAR`) صرفاً در inventory
جمع می‌شن؛ فعلاً `AVATAR` فعال‌سازی مجزا نداره - این نکته باید موقع طراحی UI
اندروید در نظر گرفته بشه (شاید نیاز به فیلد جدید در Profile یا endpoint جدا).

### پرداخت (خرید الماس با پول واقعی - زرین‌پال)

| Method | Path | Auth | توضیح |
|---|---|---|---|
| GET | `/payment/gem-packages` | - | لیست بسته‌های الماس فعال |
| POST | `/payment/request` | 🔒 | body: `{gemPackageId}` → `{orderId, authority, paymentUrl}` |
| GET | `/payment/callback?orderId=&Authority=&Status=` | - | مقصد بازگشت از درگاه (خودِ زرین‌پال صداش می‌زنه) |

جریان کامل:
1. اپ `POST /payment/request` می‌زنه، `paymentUrl` رو می‌گیره.
2. اپ کاربر رو (WebView یا مرورگر) به `paymentUrl` می‌بره.
3. کاربر تو درگاه پرداخت می‌کنه، زرین‌پال به `callback_url` (با `orderId` در query که ما اضافه کردیم + `Authority`/`Status` که زرین‌پال اضافه می‌کنه) ریدایرکت می‌کنه.
4. بک‌اند خودکار `verifyPayment` رو صدا می‌زنه و یک صفحه‌ی HTML نتیجه نشون می‌ده.
5. اپ باید این صفحه رو در WebView تشخیص بده (یا deep link) و برگرده به صفحه‌ی کیف‌پول؛ `GET /wallet/me` تازه رو صدا بزنه تا موجودی جدید رو ببینه.

نکته‌ی امنیتی: مبلغ verify همیشه از `PaymentOrder.amountToman` (که موقع
`request` ثبت شده) خونده می‌شه، نه از هیچ ورودی کلاینت - غیرقابل دستکاریه.

---

## پاداش سکه‌ی پایان بازی (بدون endpoint مستقیم)

`matchReward.service.awardMatchRewards` از داخل `sockets/socketHandler.js`
(هم مسیر پایان عادی بازی، هم مسیر رهاشدن/abandoned) صدا زده می‌شه و نتیجه‌ش
در payload رویداد سوکت `game:match_over` به‌صورت فیلد `coinRewards` می‌آد:

```js
// payload نمونه‌ی game:match_over
{
  winningTeam: 0,
  setsWon: { "0": 7, "1": 4 },
  rankChanges: [...] | null,     // فقط برای RANKED
  coinRewards: [                  // برای همه‌ی mode ها
    { userId: "...", seat: 0, coinAwarded: 40, coinBalance: 540 },
    { userId: "...", seat: 2, coinAwarded: 40, coinBalance: 320 },
    { userId: "...", seat: 1, coinAwarded: 15, coinBalance: 210 },
    { userId: "...", seat: 3, coinAwarded: 15, coinBalance: 95 },
  ]
}
```

جدول پاداش (`REWARD_TABLE` در `matchReward.service.js`):

| Mode | برد | باخت |
|---|---|---|
| RANKED | ۴۰ | ۱۵ |
| CASUAL / PRIVATE | ۲۵ | ۱۰ |
| AI | ۱۰ | ۳ |

ربات‌ها (`seat.isBot === true`) و بازیکنی که باعث رها‌شدن بازی شده
(`abandonedSeat`) هرگز پاداش نمی‌گیرن.

---

## چیزهایی که هنوز باقی مونده (خارج از این پاس)

- **سمت اندروید کامل**: صفحه‌ی شاپ، صفحه‌ی جایزه‌ی روزانه، صفحه‌ی خرید
  الماس/WebView زرین‌پال، اعمال واقعی آیتم فعال (طرح پشت کارت/تم میز) در
  صفحه‌ی بازی.
- **پنل مدیریت آیتم‌های شاپ/بسته‌های الماس**: فعلاً فقط با ویرایش مستقیم
  دیتابیس یا `seed.js` قابل مدیریتن.
- **Rate limiting روی `/shop/purchase` و `/payment/request`**: فعلاً محدودیت
  خاصی روی تعداد درخواست نیست.
- **صفحه‌ی نتیجه‌ی پرداخت (`payment.controller.js` → `renderResultPage`)**
  فقط یک HTML ساده‌ست؛ طراحی نهایی (یا deep link به اپ) بعداً لازمه.
