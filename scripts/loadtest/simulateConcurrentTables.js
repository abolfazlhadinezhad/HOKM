// تست بار (load test) بک‌اند - فاز ۱۴ (بهینه‌سازی عملکرد)
//
// این اسکریپت N «میز» هم‌زمان شبیه‌سازی می‌کنه: هر میز یک اتصال واقعی
// Socket.IO (مثل یک کلاینت اندروید واقعی) داره که seat صفر رو می‌گیره، و
// بقیه‌ی seat ها با mode='AI' خودکار پر می‌شن با ربات (دقیقاً همون botRunner.js
// که در production هم اجرا می‌شه). هر میز به‌محض تموم‌شدن یک match، بلافاصله
// یک match جدید شروع می‌کنه - تا انتهای مدت تست، تا بار پیوسته و واقع‌گرایانه
// روی Redis/Postgres/Socket.IO اعمال بشه (نه فقط یک burst اولیه).
//
// مهم‌ترین معیاری که اندازه می‌گیره: تاخیر واقعی «حس‌شده» توسط بازیکن - یعنی
// از لحظه‌ای که game:play_card یا game:choose_hokm می‌فرسته تا لحظه‌ای که
// اولین game:state بعدیش می‌رسه. این دقیقاً همون مسیریه که فاز ۱۴ بهینه‌ش کرد
// (حذف GET/JSON.parse اضافه‌ی Redis در broadcastGameState) - پس این عدد باید
// قابل‌مقایسه باشه با قبل/بعد این فاز.
//
// اجرا:
//   node scripts/loadtest/simulateConcurrentTables.js
//   TABLES=50 DURATION_SEC=120 node scripts/loadtest/simulateConcurrentTables.js
//
// پیش‌نیاز: سرور باید در حال اجرا باشه (npm start یا npm run dev) و
// ALLOW_TEST_TOKEN=true در .env تنظیم شده باشه (فقط برای محیط تست/توسعه -
// هرگز روی production فعال نشه).
//
// نکته: این اسکریپت فقط مسیر Socket.IO/Redis/Postgres رو بار می‌ده. برای
// دیدن مصرف واقعی حافظه/CPU سرور در حین اجرا، موازی با این اسکریپت از یک
// ترمینال دیگه `ps -o rss,%cpu -p <pid سرور>` یا `redis-cli INFO memory` رو
// هم نگاه کن.

const { io: ioClient } = require('socket.io-client');

const SERVER_URL = process.env.SERVER_URL || 'http://localhost:3000';
const TABLE_COUNT = Number(process.env.TABLES || 20);
const DURATION_SEC = Number(process.env.DURATION_SEC || 60);
const RAMP_UP_MS = Number(process.env.RAMP_UP_MS || 50); // فاصله‌ی شروع بین میزها - جلوی یک burst همزمان دقیقاً روی یک تیک رو می‌گیره

const SUITS = ['SPADES', 'HEARTS', 'DIAMONDS', 'CLUBS'];

function percentile(sortedArr, p) {
  if (sortedArr.length === 0) return 0;
  const idx = Math.min(sortedArr.length - 1, Math.floor((p / 100) * sortedArr.length));
  return sortedArr[idx];
}

async function getTestToken(userId) {
  const res = await fetch(`${SERVER_URL}/api/auth/test-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, displayName: `loadtest_${userId.slice(0, 8)}` }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`test-token failed (${res.status}): ${text}`);
  }
  const data = await res.json();
  return data.token;
}

// انتخاب یک کارت قانونی از دست بازیکن: اگه ledSuit ست شده و کارتی از اون خال
// داریم باید همونو بزنیم (قانون حکم)، وگرنه هر کارتی مجازه.
function pickLegalCard(hand, ledSuit) {
  if (ledSuit) {
    const followSuit = hand.find((c) => c.suit === ledSuit);
    if (followSuit) return followSuit;
  }
  return hand[0];
}

function runTable(tableIndex, metrics, stopSignal) {
  return new Promise((resolve) => {
    const userId = `loadtest-${tableIndex}-${Date.now()}`;
    let socket;
    let matchesCompleted = 0;
    let pendingActionStartedAt = null;

    function recordActionLatency() {
      if (pendingActionStartedAt !== null) {
        metrics.actionLatenciesMs.push(Date.now() - pendingActionStartedAt);
        pendingActionStartedAt = null;
      }
    }

    function startNewMatch() {
      socket.emit('room:create', { mode: 'AI' }, (response) => {
        if (!response || response.error) {
          metrics.errors += 1;
          console.error(`[Table ${tableIndex}] room:create خطا داد:`, response?.error);
          scheduleNext();
          return;
        }
        socket.emit('game:start');
      });
    }

    function scheduleNext() {
      if (stopSignal.stopped) {
        socket.disconnect();
        resolve();
        return;
      }
      // یک فاصله‌ی کوچیک بین match ها - دقیقاً مثل بازیکن واقعی که چند
      // ثانیه بعد از دیدن match_over دکمه‌ی «بازی جدید» رو می‌زنه، نه اسپم پشت‌سرهم.
      setTimeout(startNewMatch, 200 + Math.random() * 300);
    }

    getTestToken(userId)
      .then((token) => {
        socket = ioClient(SERVER_URL, { auth: { token }, transports: ['websocket'] });

        socket.on('connect_error', (err) => {
          metrics.errors += 1;
          console.error(`[Table ${tableIndex}] connect_error:`, err.message);
        });

        socket.on('game:state', (state) => {
          if (stopSignal.stopped) return;
          recordActionLatency();

          const mySeat = 0;
          if (state.phase === 'HOKM_SELECTION' && state.hakemSeat === mySeat) {
            pendingActionStartedAt = Date.now();
            socket.emit('game:choose_hokm', { suit: SUITS[Math.floor(Math.random() * SUITS.length)] });
            return;
          }

          if (state.phase === 'PLAYING' && state.turnSeat === mySeat) {
            const hand = state.hands[mySeat];
            if (Array.isArray(hand) && hand.length > 0) {
              const card = pickLegalCard(hand, state.ledSuit);
              pendingActionStartedAt = Date.now();
              socket.emit('game:play_card', { cardId: card.id });
            }
          }
        });

        socket.on('game:match_over', () => {
          matchesCompleted += 1;
          metrics.matchesCompleted += 1;
          scheduleNext();
        });

        socket.on('error', (err) => {
          metrics.errors += 1;
          console.error(`[Table ${tableIndex}] error event:`, err);
        });

        socket.on('connect', () => {
          startNewMatch();
        });
      })
      .catch((err) => {
        metrics.errors += 1;
        console.error(`[Table ${tableIndex}] راه‌اندازی اولیه خطا داد:`, err.message);
        resolve();
      });
  });
}

async function main() {
  console.log(`شروع تست بار: ${TABLE_COUNT} میز هم‌زمان، به مدت ${DURATION_SEC} ثانیه، سرور ${SERVER_URL}`);

  const metrics = { matchesCompleted: 0, errors: 0, actionLatenciesMs: [] };
  const stopSignal = { stopped: false };

  const tablePromises = [];
  for (let i = 0; i < TABLE_COUNT; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => setTimeout(r, RAMP_UP_MS));
    tablePromises.push(runTable(i, metrics, stopSignal));
  }

  const reportInterval = setInterval(() => {
    const sorted = [...metrics.actionLatenciesMs].sort((a, b) => a - b);
    console.log(
      `[live] matches=${metrics.matchesCompleted} errors=${metrics.errors} ` +
        `p50=${percentile(sorted, 50)}ms p95=${percentile(sorted, 95)}ms actions=${sorted.length}`,
    );
  }, 5000);

  await new Promise((r) => setTimeout(r, DURATION_SEC * 1000));
  stopSignal.stopped = true;
  clearInterval(reportInterval);

  // به میزها یک مهلت کوتاه بده تا match در حال اجراشون رو تمیز جمع کنن (disconnect)
  await Promise.race([Promise.all(tablePromises), new Promise((r) => setTimeout(r, 5000))]);

  const sorted = [...metrics.actionLatenciesMs].sort((a, b) => a - b);
  console.log('\n=================== نتیجه‌ی تست بار ===================');
  console.log(`میزهای هم‌زمان:           ${TABLE_COUNT}`);
  console.log(`مدت تست:                  ${DURATION_SEC} ثانیه`);
  console.log(`match های کامل‌شده:        ${metrics.matchesCompleted}`);
  console.log(`match در دقیقه (تقریبی):   ${(metrics.matchesCompleted / (DURATION_SEC / 60)).toFixed(2)}`);
  console.log(`خطاها:                    ${metrics.errors}`);
  console.log(`تعداد اکشن‌های اندازه‌گیری‌شده (play_card/choose_hokm): ${sorted.length}`);
  console.log(`تاخیر اکشن → game:state بعدی:`);
  console.log(`  p50: ${percentile(sorted, 50)}ms`);
  console.log(`  p95: ${percentile(sorted, 95)}ms`);
  console.log(`  p99: ${percentile(sorted, 99)}ms`);
  console.log(`  max: ${sorted[sorted.length - 1] || 0}ms`);
  console.log('=========================================================\n');

  process.exit(metrics.errors > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('تست بار با خطا متوقف شد:', err);
  process.exit(1);
});
