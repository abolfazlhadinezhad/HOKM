// تست end-to-end برای سناریوی «۱ انسان + room:add_bot برای ۳ صندلی دیگه»
// دقیقاً همون چیزی که multi-player-test.html با دکمه‌ی «+ ربات» فراهم می‌کنه.

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'e2e-test-secret';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'e2e-test-refresh-secret';
process.env.NODE_ENV = 'test';

const Module = require('module');
const RedisMock = require('ioredis-mock');
const originalRequire = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === 'ioredis') return RedisMock;
  return originalRequire.apply(this, arguments);
};

const http = require('http');
const express = require('express');
const cors = require('cors');
const { io: ioClient } = require('socket.io-client');
const jwt = require('jsonwebtoken');
const setupSocket = require('../src/sockets');

function makeToken(userId, username) {
  return jwt.sign({ sub: userId, username, type: 'access' }, process.env.JWT_ACCESS_SECRET, { expiresIn: '15m' });
}

function waitForEvent(socket, event, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for "${event}"`)), timeoutMs);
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
  const httpServer = http.createServer(app);
  setupSocket(httpServer);
  await new Promise((resolve) => httpServer.listen(0, resolve));
  const port = httpServer.address().port;
  const url = `http://localhost:${port}`;
  console.log(`✅ سرور تستی روی ${url} بالا اومد`);

  const token = makeToken('e2e-host', 'میزبان تک‌نفره');
  const hostSocket = ioClient(url, { auth: { token }, reconnection: false });
  await waitForEvent(hostSocket, 'connect');
  console.log('✅ میزبان وصل شد');

  let latestGameState = null;
  let latestRoomState = null;
  hostSocket.on('game:state', (d) => { latestGameState = d; });
  hostSocket.on('room:state', (d) => { latestRoomState = d; });

  const roomStatePromise = waitForEvent(hostSocket, 'room:state');
  await emitWithAck(hostSocket, 'room:create', { mode: 'CASUAL' });
  await roomStatePromise;
  console.log('✅ اتاق ساخته شد، میزبان صندلی 0');

  // صندلی‌های ۱ تا ۳ رو با ربات پر کن (دقیقاً کاری که دکمه‌ی «+ ربات» در HTML انجام می‌ده)
  for (const seat of [1, 2, 3]) {
    const roomStateAfterBot = waitForEvent(hostSocket, 'room:state');
    await emitWithAck(hostSocket, 'room:add_bot', { seat, difficulty: 'HARD' });
    await roomStateAfterBot;
    console.log(`✅ ربات به صندلی ${seat} اضافه شد`);
  }

  if (!latestRoomState.room.seats.every((s) => s.userId)) {
    throw new Error('انتظار داشتم هر ۴ صندلی پر باشه');
  }
  console.log('✅ هر ۴ صندلی پره (۱ انسان + ۳ ربات)');

  // بازی رو شروع کن - چون ۳ نفر ربات‌ان، احتمال بالایی هست حاکم هم ربات باشه،
  // که یعنی botRunner باید خودش حکم رو انتخاب کنه و بازی رو تا جایی که نوبت
  // میزبان انسان برسه پیش ببره، بدون این‌که ما دستی کاری کنیم.
  const gameStartedPromise = waitForEvent(hostSocket, 'game:started');
  hostSocket.emit('game:start');
  const started = await gameStartedPromise;
  console.log('✅ game:started دریافت شد. hakemSeat =', started.hakemSeat);

  // صبر کن تا ربات‌ها (اگه لازم بود) نوبت‌های خودکارشون رو انجام بدن
  // (botRunner بین هر اکشن ۶۰۰-۱۴۰۰ میلی‌ثانیه تاخیر مصنوعی داره)
  await new Promise((r) => setTimeout(r, 2500));

  if (!latestGameState) {
    throw new Error('هیچ game:state دریافت نشد');
  }
  console.log(`✅ بعد از تاخیر: فاز = ${latestGameState.phase}, نوبت = صندلی ${latestGameState.turnSeat}`);

  if (started.hakemSeat === 0) {
    // میزبان خودش حاکمه - باید دستی خال رو انتخاب کنه
    console.log('👑 میزبان (صندلی ۰) حاکمه - دستی خال رو انتخاب می‌کنیم');
    const hokmPromise = waitForEvent(hostSocket, 'game:hokm_chosen');
    hostSocket.emit('game:choose_hokm', { suit: 'HEARTS' });
    await hokmPromise;
  } else {
    // یکی از ربات‌ها حاکمه - botRunner باید قبلاً خودکار خال رو انتخاب کرده باشه
    if (latestGameState.phase !== 'PLAYING') {
      throw new Error(`انتظار داشتم ربات حاکم (صندلی ${started.hakemSeat}) خودکار خال رو انتخاب کنه و فاز PLAYING بشه، ولی فاز فعلی: ${latestGameState.phase}`);
    }
    console.log(`✅ ربات حاکم (صندلی ${started.hakemSeat}) خودکار خال رو انتخاب کرد: ${latestGameState.hokmSuit}`);
  }

  await new Promise((r) => setTimeout(r, 500));

  // حالا باید فاز PLAYING باشه
  if (latestGameState.phase !== 'PLAYING') {
    throw new Error(`انتظار فاز PLAYING بود ولی ${latestGameState.phase} دریافت شد`);
  }
  console.log('✅ فاز PLAYING شد، ۱۳ کارت پخش شده');

  // حلقه: تا وقتی دور تموم بشه یا نوبت میزبان بشه، صبر کن (ربات‌ها خودکار بازی می‌کنن)
  let roundOver = false;
  hostSocket.on('game:round_over', () => { roundOver = true; });

  let iterations = 0;
  const MAX_ITERATIONS = 200; // ۵۲ کارت کل، با تاخیر رباتی ۶۰۰-۱۴۰۰ms هر کدوم - باید کافی باشه
  while (!roundOver && iterations < MAX_ITERATIONS) {
    iterations += 1;
    await new Promise((r) => setTimeout(r, 300));

    if (latestGameState.phase === 'PLAYING' && latestGameState.turnSeat === 0) {
      // نوبت میزبان انسانه - یه کارت مجاز بزن
      const hand = latestGameState.hands[0];
      const ledSuit = latestGameState.ledSuit;
      let cardToPlay = hand[0];
      if (ledSuit) {
        const followSuit = hand.find((c) => c.suit === ledSuit);
        if (followSuit) cardToPlay = followSuit;
      }
      hostSocket.emit('game:play_card', { cardId: cardToPlay.id });
      console.log(`🎯 میزبان کارت زد: ${cardToPlay.id}`);
    }
  }

  if (!roundOver) {
    throw new Error('دور در حد انتظار تموم نشد (ترکیب انسان+ربات)');
  }
  console.log('✅ دور با موفقیت تموم شد (سناریوی ۱ انسان + ۳ ربات)');
  console.log('🎉 room:add_bot + botRunner خودکار دقیقاً مثل چیزی که multi-player-test.html استفاده می‌کنه کار می‌کنه.\n');

  hostSocket.disconnect();
  httpServer.close();
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ شکست خورد:', err);
  process.exit(1);
});
