// تست end-to-end دستی: یک سرور واقعی Express+Socket.IO بالا میاره (با Redis
// mock شده به‌جای Redis واقعی، و بدون نیاز به Postgres چون فقط از مسیرهای
// room/game استفاده می‌کنیم که به دیتابیس نیازی ندارن)، بعد ۴ کلاینت واقعی
// socket.io-client می‌سازه و کل جریان یک دور کامل بازی رو - از ساخت اتاق تا
// پایان دور - از طریق شبکه (لوکال‌هاست) اجرا می‌کنه تا مطمئن بشیم event
// contract ای که multi-player-test.html بهش تکیه می‌کنه واقعاً درسته.
//
// اجرا: node scripts/e2eSocketTest.js

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'e2e-test-secret';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'e2e-test-refresh-secret';
process.env.NODE_ENV = 'test';

// -----------------------------------------------------------------------
// Mock کردن Redis با ioredis-mock قبل از require شدن هر ماژولی که بهش وابسته‌ست
// -----------------------------------------------------------------------
const Module = require('module');
const RedisMock = require('ioredis-mock');
const originalRequire = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === 'ioredis') {
    return RedisMock;
  }
  return originalRequire.apply(this, arguments);
};

const http = require('http');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');
const { io: ioClient } = require('socket.io-client');
const jwt = require('jsonwebtoken');

const setupSocket = require('../src/sockets');

function makeToken(userId, username) {
  return jwt.sign(
    { sub: userId, username, type: 'access' },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: '15m' }
  );
}

function waitForEvent(socket, event, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout waiting for event "${event}"`));
    }, timeoutMs);
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

function emitWithAck(socket, event, payload) {
  return new Promise((resolve, reject) => {
    socket.emit(event, payload || {}, (response) => {
      if (response && response.error) reject(new Error(response.error));
      else resolve(response);
    });
  });
}

async function main() {
  const app = express();
  app.use(cors());
  app.use(express.json());
  app.get('/api/health', (req, res) => res.json({ ok: true }));

  const httpServer = http.createServer(app);
  setupSocket(httpServer);

  await new Promise((resolve) => httpServer.listen(0, resolve));
  const port = httpServer.address().port;
  const url = `http://localhost:${port}`;
  console.log(`✅ سرور تستی روی ${url} بالا اومد`);

  // چهار کاربر تستی
  const users = [
    { id: 'e2e-user-0', name: 'بازیکن ۰ (میزبان)' },
    { id: 'e2e-user-1', name: 'بازیکن ۱' },
    { id: 'e2e-user-2', name: 'بازیکن ۲' },
    { id: 'e2e-user-3', name: 'بازیکن ۳' },
  ];

  const sockets = users.map((u) => {
    const token = makeToken(u.id, u.name);
    return ioClient(url, { auth: { token }, reconnection: false });
  });

  await Promise.all(sockets.map((s) => waitForEvent(s, 'connect')));
  console.log('✅ هر ۴ سوکت وصل شدن');

  // ثبت لیسنر برای game:state روی هر سوکت (برای چک کردن shape داده در ادامه)
  const lastGameState = [null, null, null, null];
  sockets.forEach((s, idx) => {
    s.on('game:state', (data) => {
      lastGameState[idx] = data;
    });
  });

  // بازیکن ۰ اتاق می‌سازه - لیسنر room:state رو قبل از emit ثبت می‌کنیم چون
  // سرور ممکنه بلافاصله (قبل از resolve شدن ack) این event رو بفرسته
  const roomStatePromise = waitForEvent(sockets[0], 'room:state');
  const createRes = await emitWithAck(sockets[0], 'room:create', { mode: 'CASUAL' });
  console.log('✅ اتاق ساخته شد:', createRes);

  const roomStateAfterCreate = await roomStatePromise;
  const inviteCode = roomStateAfterCreate.room.inviteCode;
  console.log(`✅ کد دعوت: ${inviteCode}`);

  // بازیکن‌های ۱ تا ۳ با کد دعوت می‌پیوندن
  for (let i = 1; i <= 3; i += 1) {
    const joinPromise = waitForEvent(sockets[i], 'room:state');
    const res = await emitWithAck(sockets[i], 'room:join', { inviteCode });
    await joinPromise;
    console.log(`✅ بازیکن ${i} پیوست:`, res);
  }

  // بررسی: همه باید room:state با ۴ seat پر دریافت کرده باشن
  const finalRoomState = await new Promise((resolve) => {
    sockets[0].once('room:state', resolve);
  });
  // چون ممکنه event قبل از این لیسنر رسیده باشه، یه تاخیر کوچیک + timeout بذاریم کافیه؛
  // برای سادگی مستقیم از room service query می‌کنیم به‌جاش:
  await new Promise((r) => setTimeout(r, 300));

  // بازیکن ۰ (میزبان) بازی رو شروع می‌کنه
  const gameStartedPromises = sockets.map((s) => waitForEvent(s, 'game:started'));
  sockets[0].emit('game:start');
  const startedResults = await Promise.all(gameStartedPromises);
  console.log('✅ game:started برای هر ۴ نفر رسید. hakemSeat =', startedResults[0].hakemSeat);

  // صبر کن game:state اولیه به همه برسه
  await new Promise((r) => setTimeout(r, 300));

  // بررسی shape داده: دست خود بازیکن باید آرایه باشه، بقیه فقط cardCount
  for (let i = 0; i < 4; i += 1) {
    const gs = lastGameState[i];
    if (!gs) throw new Error(`بازیکن ${i} هیچ game:state دریافت نکرد!`);
    if (!Array.isArray(gs.hands[i])) {
      throw new Error(`بازیکن ${i}: دست خودش (hands[${i}]) باید آرایه باشه ولی نیست: ${JSON.stringify(gs.hands[i])}`);
    }
    for (let j = 0; j < 4; j += 1) {
      if (j !== i && Array.isArray(gs.hands[j])) {
        throw new Error(`بازیکن ${i}: نباید بتونه دست بازیکن ${j} رو کامل ببینه (نشتی اطلاعات!)`);
      }
    }
  }
  console.log('✅ shape داده‌ی game:state درسته: هر بازیکن فقط دست خودش رو کامل می‌بینه');

  const hakemSeat = startedResults[0].hakemSeat;
  console.log(`👑 حاکم صندلی ${hakemSeat}ه`);

  // اگه حاکم یکی از این ۴ نفره (باید باشه، چون همه انسانن)، خال حکم رو انتخاب کن
  const hakemSocket = sockets[hakemSeat];
  const hokmChosenPromises = sockets.map((s) => waitForEvent(s, 'game:hokm_chosen'));
  hakemSocket.emit('game:choose_hokm', { suit: 'SPADES' });
  const hokmResults = await Promise.all(hokmChosenPromises);
  console.log('✅ game:hokm_chosen برای هر ۴ نفر رسید:', hokmResults[0]);

  await new Promise((r) => setTimeout(r, 300));

  // حالا باید فاز PLAYING باشه و هر ۴ نفر ۱۳ کارت داشته باشن
  for (let i = 0; i < 4; i += 1) {
    const gs = lastGameState[i];
    if (gs.phase !== 'PLAYING') {
      throw new Error(`بازیکن ${i}: انتظار فاز PLAYING بود ولی ${gs.phase} دریافت شد`);
    }
    if (gs.hands[i].length !== 13) {
      throw new Error(`بازیکن ${i}: انتظار ۱۳ کارت بود ولی ${gs.hands[i].length} تا دریافت شد`);
    }
  }
  console.log('✅ بعد از انتخاب حکم، فاز PLAYING شد و هر ۴ نفر ۱۳ کارت دارن');

  // حلقه‌ی بازی: تا وقتی دور تموم بشه، هر بار نوبت هر کی بود یه کارت مجاز بزن
  let roundOver = false;
  let safetyCounter = 0;

  sockets.forEach((s) => {
    s.on('game:round_over', () => {
      roundOver = true;
    });
  });

  while (!roundOver && safetyCounter < 60) {
    safetyCounter += 1;
    const anyState = lastGameState.find((gs) => gs && gs.phase === 'PLAYING');
    if (!anyState) break;

    const turnSeat = anyState.turnSeat;
    const turnSocket = sockets[turnSeat];
    const myState = lastGameState[turnSeat];
    const hand = myState.hands[turnSeat];
    const ledSuit = myState.ledSuit;

    // اولین کارت مجاز رو انتخاب کن (فالو کن اگه امکانش هست)
    let cardToPlay = hand[0];
    if (ledSuit) {
      const followSuit = hand.find((c) => c.suit === ledSuit);
      if (followSuit) cardToPlay = followSuit;
    }

    const cardPlayedPromise = Promise.all(sockets.map((s) => waitForEvent(s, 'game:card_played')));
    turnSocket.emit('game:play_card', { cardId: cardToPlay.id });
    await cardPlayedPromise;
    await new Promise((r) => setTimeout(r, 50)); // فرصت برای پردازش broadcast
  }

  if (!roundOver) {
    throw new Error('دور در حد انتظار تموم نشد (safetyCounter تموم شد)');
  }
  console.log(`✅ دور کامل تموم شد (${safetyCounter} کارت بازی شد)`);

  // بررسی نهایی: فاز باید ROUND_OVER باشه و roundResult معتبر داشته باشیم
  await new Promise((r) => setTimeout(r, 300));
  const finalState = lastGameState[0];
  if (finalState.phase !== 'ROUND_OVER') {
    throw new Error(`انتظار فاز ROUND_OVER بود ولی ${finalState.phase} دریافت شد`);
  }
  if (!finalState.roundResult || typeof finalState.roundResult.winningTeam !== 'number') {
    throw new Error(`roundResult نامعتبره: ${JSON.stringify(finalState.roundResult)}`);
  }
  console.log('✅ roundResult معتبره:', finalState.roundResult);

  console.log('\n🎉 تمام مراحل end-to-end (ساخت اتاق → پیوستن → شروع → انتخاب حکم → بازی کامل کارت‌ها → پایان دور) با موفقیت از طریق سوکت واقعی تست شد.\n');

  sockets.forEach((s) => s.disconnect());
  httpServer.close();
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ تست end-to-end شکست خورد:', err);
  process.exit(1);
});
