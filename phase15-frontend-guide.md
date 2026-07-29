# فاز ۱۵ — راهنمای پیاده‌سازی فرانت‌اند (آموزش داخل‌برنامه‌ای حکم ۴ نفره)

این راهنما مخصوص کسیه که می‌خواد سمت کلاینت (وب/اندروید - هرکدوم، چون همه‌چیز
از طریق همون سوکت مشترکه) صفحه‌ی آموزش رو پیاده‌سازی کنه. بک‌اند کامل و
تست‌شده‌ست (`src/game/hokm/tutorial/` + رویدادهای `tutorial:*` در
`socketHandler.js`)؛ این سند فقط **قرارداد بین فرانت و بک‌اند** رو توضیح
می‌ده - چه چیزی بفرست، چه چیزی برگرده، و دقیقاً کِی هرکدوم اتفاق می‌افته.

## اصل مهم: این یک room واقعی نیست

برخلاف بازی معمولی (`room:create` → `room:join` → `game:start` → ...)، آموزش
اصلاً به `room` یا Redis وصل نیست. یک session کاملاً in-memory و تک‌کاربره‌ست
که فقط به همون socket connection جاری وصله. یعنی:

- نیازی به ساختن room، پیداکردن حریف، یا مدیریت seat نیست.
- اگه کاربر وسط آموزش قطع بشه (یا صفحه رو ببنده)، session گم می‌شه - این
  عمدیه؛ آموزش چیزی نیست که «پیشرفتش» ارزش نگه‌داشتن داشته باشه. کافیه
  دوباره از اول `tutorial:start` بزنی.
- سناریو **همیشه دقیقاً یکسانه**: کاربر (seat 0) همیشه حاکم می‌شه، حکم همیشه
  پیک (♠) انتخاب می‌شه، و همون ۹ دست با همون کارت‌ها بازی می‌شه. این طراحی
  عمدیه (تصمیم محصول) تا آموزش قابل‌پیش‌بینی و همیشه یک تجربه باشه.

## جریان کلی (state machine)

آموزش از این مراحل رد می‌شه؛ هر مرحله یک `stepName` مشخص داره که در هر
`tutorial:state` می‌بینی:

```
HAKEM_INTRO  →  CHOOSE_HOKM  →  PLAYING_TRICK (×۹ دست)  →  FINISHED
```

| stepName | یعنی چی | کاربر چیکار می‌کنه |
|---|---|---|
| `HAKEM_INTRO` | تازه یک آس به کاربر رسیده و حاکم شده | دکمه‌ی «مرحله‌ی بعد» رو می‌زنه → `tutorial:next_step` |
| `CHOOSE_HOKM` | باید خال حکم رو انتخاب کنه | خال پیک رو انتخاب می‌کنه → `tutorial:choose_hokm` |
| `PLAYING_TRICK` | وسط بازی‌کردن یکی از ۹ دست | کارتی که راهنما گفته رو می‌زنه → `tutorial:play_card` (یا اگه نوبت ربات‌هاست، فقط صبر می‌کنه) |
| `FINISHED` | دور تموم شد، تیم کاربر به ۷ دست رسید | دکمه‌ی «شروع بازی واقعی» - از اینجا به بعد کار فرانته (هدایت به matchmaking/room واقعی) |

نکته‌ی مهم: تو مرحله‌ی `PLAYING_TRICK`، بعضی وقت‌ها نوبت خودِ کاربره و
بعضی‌وقت‌ها نوبت یکی از ۳ «ربات ساکت»ه (که خودکار و بدون هیچ اکشنی از فرانت
بازی می‌کنن). فیلد `tutorial.isWaitingForUser` تو هر `tutorial:state`
دقیقاً همینو مشخص می‌کنه - **همیشه قبل از فعال‌کردن دکمه‌ی زدن کارت این
فیلد رو چک کن.**

## رویدادهای Emit (فرانت → سرور)

### `tutorial:start`
شروع (یا ری‌استارت) یک session آموزشی جدید. بدون payload.

```js
socket.emit('tutorial:start');
```

بلافاصله یک `tutorial:state` با `stepName: 'HAKEM_INTRO'` برمی‌گرده.

### `tutorial:next_step`
فقط وقتی `stepName === 'HAKEM_INTRO'`ه معتبره - یعنی کاربر پیام معرفی حاکم
رو خونده و می‌خواد بره سراغ انتخاب حکم. بدون payload.

```js
socket.emit('tutorial:next_step');
```

### `tutorial:choose_hokm`
فقط وقتی `stepName === 'CHOOSE_HOKM'`ه معتبره. **فقط پیک (`SPADES`) قبول
می‌شه** - هر خال دیگه‌ای با کد خطای `WRONG_SUIT` رد می‌شه (این طبیعیه؛ اگه
UI انتخاب خال رو دقیقاً مثل صفحه‌ی بازی واقعی نشون بدی، احتمالاً کاربر یکی
از ۴ خال رو می‌زنه - فرانت مجبور نیست از قبل خال‌های دیگه رو غیرفعال کنه،
سرور خودش enforce می‌کنه، ولی برای تجربه‌ی بهتر می‌تونی بقیه‌ی خال‌ها رو
غیرفعال/کم‌رنگ نشون بدی چون تو این آموزش فقط یک خال «درسته»).

```js
socket.emit('tutorial:choose_hokm', { suit: 'SPADES' });
```

### `tutorial:play_card`
فقط وقتی `stepName === 'PLAYING_TRICK'` **و** `tutorial.isWaitingForUser
=== true`ه معتبره. باید دقیقاً همون کارتی باشه که سرور برای این لحظه
اسکریپت کرده - هر کارت دیگه‌ای (حتی اگه طبق قوانین معمول بازی «قانونی» باشه)
با کد خطای `WRONG_CARD` رد می‌شه.

```js
socket.emit('tutorial:play_card', { cardId: 'A_HEARTS' });
```

**چطور بفهمی کدوم کارت رو باید بزنی؟** لازم نیست حدس بزنی - همیشه دقیقاً
دستِ فعلی کاربر (`tutorial:state` → `hands[0]`) رو نشون بده و بذار خودش
هر کارتی که می‌خواد بزنه رو انتخاب کنه؛ اگه اشتباه بود سرور رد می‌کنه و
پیام راهنما (`tutorial.message`) دقیقاً می‌گه چرا و باید چیکار کنه. یعنی UI
نیازی نداره از قبل بدونه «کارت درست» کدومه - این خودِ enforcement سمت
سروره که تجربه‌ی آموزشی رو می‌سازه.

### `tutorial:exit`
کاربر از آموزش خارج می‌شه (مثلاً دکمه‌ی «رد کردن آموزش» یا برگشت به منو).
session سمت سرور پاک می‌شه. بدون payload، بدون پاسخ.

```js
socket.emit('tutorial:exit');
```

## رویدادهای Listen (سرور → فرانت)

### `tutorial:state`
بعد از هر اکشنی (چه کاربر چه ربات) این رویداد کامل‌ترین snapshot از وضعیت
فعلی رو می‌فرسته - همیشه از دید seat 0 (کاربر).

```jsonc
{
  "phase": "PLAYING",              // فاز موتور واقعی بازی: HAKEM_SELECTION | HOKM_SELECTION | PLAYING | ROUND_OVER
  "hakemSeat": 0,                  // همیشه ۰ در آموزش
  "hokmSuit": "SPADES",            // قبل از انتخاب حکم: null
  "hands": {
    "0": [ { "rank": "A", "suit": "HEARTS", "id": "A_HEARTS" }, /* ... */ ],
    "1": { "cardCount": 13 },      // دست بقیه فقط تعداد کارت (نه محتوا) - دقیقاً مثل بازی واقعی
    "2": { "cardCount": 13 },
    "3": { "cardCount": 13 }
  },
  "currentTrick": [ { "seat": 0, "card": { "rank": "A", "suit": "HEARTS", "id": "A_HEARTS" } } ],
  "ledSuit": "HEARTS",
  "turnSeat": 1,
  "scoreState": { "tricksWon": { "0": 1, "1": 0 }, "tricksPlayed": 1 },
  "roundResult": null,             // بعد از پایان دور: { winningTeam, ... }
  "yourTeam": 0,
  "tutorial": {
    "stepName": "PLAYING_TRICK",
    "message": "این‌بار حریف گشنیز زد ولی تو گشنیز نداری...",  // متن فارسیِ راهنمای همین لحظه
    "isWaitingForUser": true,
    "finished": false
  }
}
```

فیلدهای بالای `tutorial` (یعنی `phase`, `hands`, `currentTrick`, `ledSuit`,
`turnSeat`, `scoreState`, `roundResult`, `yourTeam`) دقیقاً همون ساختار
`game:state` بازی واقعیه - اگه کامپوننت‌های میز بازی (`TrickArea`,
`PlayerHandArc`, و امثالش) رو از قبل برای `game:state` نوشتی، همون‌ها رو
عیناً برای `tutorial:state` هم استفاده کن. فقط یک چیز اضافه شده: خودِ
`tutorial: {...}` که مخصوص همین حالته.

توجه: نمونه‌ی بالا مربوط به بعد از `tutorial:choose_hokm`ه (یعنی
`phase: "PLAYING"` و دست ۱۳تایی کاربر پر شده). بلافاصله بعد از
`tutorial:start` (تو مرحله‌ی `HAKEM_INTRO`)، هنوز `phase` برابر
`"HOKM_SELECTION"`ه و `hands["0"]` یک آرایه‌ی خالیه (چون دست کامل فقط بعد
از انتخاب حکم پخش می‌شه - دقیقاً مثل بازی واقعی). یعنی تا قبل از
`tutorial:choose_hokm`، صفحه‌ی میز فقط باید معرفی حاکم رو نشون بده، نه
کارت‌های دست رو.

### `tutorial:card_played`
هر بار یک کارت زده می‌شه (چه کاربر چه یکی از ربات‌ها) قبل از `tutorial:state`
همین رویداد میاد - برای انیمیشن «کارت روی میز گذاشته شد».

```jsonc
{
  "seat": 0,
  "card": { "rank": "A", "suit": "HEARTS", "id": "A_HEARTS" },
  "trickComplete": false,          // true اگه این چهارمین کارت این دست بود
  "trickJustCompleted": {          // فقط وقتی trickComplete=true؛ وگرنه null
    "winningSeat": 0,
    "teachKeyOfCompletedTrick": "LEAD_AND_WIN"
  }
}
```

`teachKeyOfCompletedTrick` رو می‌تونی نادیده بگیری (بیشتر برای دیباگ/لاگ
داخلیه) - پیام واقعی که باید نشون بدی همیشه از `tutorial:state` بعدی میاد
(`tutorial.message`).

### `error`
مثل بقیه‌ی جاهای سوکت، با `{ message, code }`. کدهای مخصوص آموزش:

| code | یعنی چی |
|---|---|
| `TUTORIAL_NOT_STARTED` | قبل از `tutorial:start` یک اکشن دیگه فرستادی |
| `WRONG_STEP` | این اکشن مال مرحله‌ی فعلی نیست (مثلاً `tutorial:choose_hokm` وقتی هنوز تو `HAKEM_INTRO`ای) |
| `WRONG_SUIT` | خالی غیر از پیک انتخاب کردی |
| `NOT_HAKEM` | (نباید عملاً پیش بیاد چون همیشه seat 0 حاکمه) |
| `WRONG_CARD` | کارتی غیر از کارتِ اسکریپت‌شده‌ی این لحظه فرستادی |
| `NOT_YOUR_TURN` | الان نوبت یکی از ربات‌هاست، نه کاربر |
| `INVALID_PARAMS` | `suit`/`cardId` رو نفرستادی |

هیچ‌کدوم از این خطاها «فاجعه» نیستن - همه‌شون یعنی UI اجازه داده کاربر یک
اکشن نامعتبر بفرسته؛ بهترین واکنش نمایش دوباره‌ی `tutorial.message` فعلیه
(«نه، الان باید فلان کارت رو بزنی») نه یک popup خطای عمومی.

## سناریوی زمان‌بندی نوبت ربات‌ها

وقتی کاربر یک اکشن معتبر می‌فرسته (`tutorial:choose_hokm` یا
`tutorial:play_card`) و نوبت بعدی مال یکی از ۳ ربات ساکته، سرور **خودش**،
با ~۷۰۰ میلی‌ثانیه فاصله بین هر کارت، پشت‌سرهم `tutorial:card_played` +
`tutorial:state` می‌فرسته تا دوباره نوبت به کاربر برسه (یا تا آخر دور، اگه
دست آخر ربات‌ها round رو تموم کنه). یعنی فرانت **کاری برای اجرای نوبت ربات
لازم نیست انجام بده** - فقط باید listener هاش رو باز نگه داره و هر
`tutorial:card_played` که رسید، انیمیشن مربوطه رو بزنه. توصیه:

- وقتی `tutorial.isWaitingForUser === false`ه، دکمه‌های کارت رو غیرفعال کن
  (کاربر نباید بتونه وسط نوبت ربات‌ها کارت بزنه - هرچند سرور هم همینو رد
  می‌کنه، ولی تجربه‌ی بهتر اینه که UI از اول اجازه ندی).
- برای هر `tutorial:card_played` یک انیمیشن کوتاه «کارت روی میز» بزن؛ چون
  سرور خودش تأخیر ۷۰۰ms بین کارت‌های ربات می‌ذاره، معمولاً نیازی به تأخیر
  اضافه‌ی خودِ فرانت نیست.

## نمونه پیاده‌سازی (React/JS - قابل تطبیق با Kotlin هم)

```js
socket.on('tutorial:state', (state) => {
  gameStore.setState(state); // همون store ای که برای game:state استفاده می‌کردی
});

socket.on('tutorial:card_played', ({ seat, card, trickComplete, trickJustCompleted }) => {
  animateCardOnTable(seat, card);
  if (trickComplete) {
    showTrickWinnerBadge(trickJustCompleted.winningSeat);
  }
});

socket.on('error', ({ message, code }) => {
  if (code?.startsWith('TUTORIAL') || ['WRONG_STEP','WRONG_SUIT','WRONG_CARD','NOT_YOUR_TURN'].includes(code)) {
    showInlineHint(message); // نه یک modal خطای عمومی
    return;
  }
  showGenericError(message);
});

// شروع
function startTutorial() {
  socket.emit('tutorial:start');
}

// دکمه‌ی «مرحله‌ی بعد» (فقط موقع HAKEM_INTRO فعاله)
function onNextStepPressed() {
  socket.emit('tutorial:next_step');
}

// انتخاب حکم (فقط موقع CHOOSE_HOKM فعاله)
function onSuitPicked(suit) {
  socket.emit('tutorial:choose_hokm', { suit });
}

// زدن کارت (فقط وقتی PLAYING_TRICK و isWaitingForUser===true فعاله)
function onCardTapped(cardId) {
  if (!tutorialState.tutorial.isWaitingForUser) return; // UI-level guard
  socket.emit('tutorial:play_card', { cardId });
}

// وقتی stepName === 'FINISHED' شد
function onStartRealGamePressed() {
  socket.emit('tutorial:exit');
  navigateTo('/matchmaking'); // یا هر مسیری که بازی واقعی رو شروع می‌کنه
}
```

## چک‌لیست پیاده‌سازی UI (طبق charter و چک‌لیست فاز ۱۵)

- [ ] گزینه‌ی «آموزش» در صفحه‌ی حکم ۴ نفره - با تپ روی این، `tutorial:start`
      emit بشه و به صفحه‌ی میز بازی (همون کامپوننت واقعی، نه صفحه‌ی جدا)
      هدایت بشه.
- [ ] راهنمای مرحله‌ای: یک نوار/باکس ثابت (مثلاً پایین یا بالای میز) که
      همیشه `tutorial.message` فعلی رو نشون بده؛ با تغییر `tutorial:state`
      خودکار آپدیت بشه.
- [ ] قفل‌کردن اکشن‌های غیرمرتبط: وقتی `isWaitingForUser === false`ه یا
      کارت درست فعلی مشخصه، بقیه‌ی کارت‌ها/خال‌ها رو غیرفعال یا کم‌رنگ کن
      (سرور enforce می‌کنه، ولی UI باید همون محدودیت رو از قبل نشون بده تا
      کاربر گیج نشه).
- [ ] دکمه‌ی «مرحله‌ی بعد» فقط تو `HAKEM_INTRO` نمایش داده بشه.
- [ ] وقتی `stepName === 'FINISHED'`ه، یک صفحه/باکس پایانی با دکمه‌ی «شروع
      بازی واقعی» نشون بده (متن `STEP_MESSAGES.FINISHED` از قبل تو همون
      `tutorial.message` هست).
- [ ] تست با چند کاربر تازه‌کار واقعی (طبق چک‌لیست charter) - از اونجایی که
      سناریو همیشه ثابته، این تست فقط روی خودِ تجربه‌ی UI/متن راهنماها تمرکز
      داره، نه روی منطق بازی (که از قبل با ۳۳ تست خودکار پوشش داده شده).

## این زیرساخت برای بازی‌های بعدی هم هست

`TutorialEngine`/`dealRigger`/الگوی event های `tutorial:*` طوری نوشته شده
که برای فاز ۱۹ به بعد (آموزش بازی‌های دیگه) هم قابل‌استفاده‌ی مجدد باشه - فقط
کافیه یک `script.js` مشابه (با دیل/دست‌های مخصوص اون بازی) نوشته بشه. اگه
موقع پیاده‌سازی فاز ۱۹ به بعد به این سند برگشتی، ساختار کلی (state machine،
`tutorial:state`/`tutorial:card_played`، enforcement سمت سرور) همینه - فقط
جزئیات بازی فرق می‌کنه.
