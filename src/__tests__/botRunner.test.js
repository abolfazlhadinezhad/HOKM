// تست‌های unit برای botRunner.js - فاز ۸ (اجرای خودکار نوبت ربات‌ها روی سرور)
// gameState.repository (که به Redis وابسته‌ست) mock می‌شه تا تست‌ها بدون
// نیاز به یک اتصال واقعی Redis و به‌صورت deterministic اجرا بشن.

jest.mock('../services/gameState.repository', () => ({
  getRoom: jest.fn(),
  saveRoom: jest.fn(),
  withRoomLock: jest.fn((roomId, fn) => fn()),
}));

const { getRoom, saveRoom } = require('../services/gameState.repository');
const { HokmRoundEngine, HokmMatchEngine, PHASES } = require('../game/hokm');
const { scheduleBotTurnsIfNeeded, isBotSeat, getBotDifficulty } = require('../sockets/botRunner');

// botRunner.js از فاز ۹ به بعد به‌جای HokmRoundEngine خام، از HokmMatchEngine
// استفاده می‌کنه (که یک HokmRoundEngine رو داخل خودش نگه می‌داره تا چند دور
// پشت‌سرهم و شمارش ست‌ها هم مدیریت بشه). این کمک‌کننده یک HokmMatchEngine
// می‌سازه و به فاز HAKEM_SELECTION/HOKM_SELECTION/PLAYING دلخواه می‌رسونه.
function makeMatchEngine(rng) {
  return new HokmMatchEngine({ rng });
}

// rng ثابت که به ترتیب یک لیست از پیش‌تعیین‌شده مقادیر رو برمی‌گردونه؛
// برای اینکه dealForHakem/dealFullHands رفتار قابل‌پیش‌بینی داشته باشن.
function sequenceRng(values) {
  let i = 0;
  return () => {
    const v = values[i % values.length];
    i += 1;
    return v;
  };
}

function makeBotSeats(botSeats) {
  return [0, 1, 2, 3].map((seat) => ({
    seat,
    userId: botSeats.includes(seat) ? `bot:seat-${seat}` : `human:seat-${seat}`,
    displayName: botSeats.includes(seat) ? `ربات (MEDIUM)` : `بازیکن ${seat}`,
    isBot: botSeats.includes(seat),
    botDifficulty: botSeats.includes(seat) ? 'MEDIUM' : null,
  }));
}

function makeBroadcastFns() {
  return {
    broadcastGameState: jest.fn(),
    broadcastRoomState: jest.fn(),
    emitToRoom: jest.fn(),
  };
}

const fakeIo = {}; // botRunner فقط io رو دست‌نخورده پاس می‌ده به broadcastFns

// چند تا از تست‌های زیر (مخصوصاً اونایی که کل یک match یا کل یک دست رو با
// ربات جلو می‌برن) صدها iteration واقعی async انجام می‌دن. زمان timeout پیش‌فرض
// جست (۵۰۰۰ms) وقتی این فایل تنهایی اجرا بشه معمولاً کافیه، ولی وقتی کل سوییت
// (npm test) با هم اجرا می‌شه و CPU بین چند worker/test-suite تقسیم می‌شه، همین
// تست‌ها می‌تونن به‌سادگی از ۵ ثانیه بیشتر طول بکشن و timeout بگیرن - بدون این‌که
// واقعاً باگی وجود داشته باشه. برای جلوگیری از این false negative، timeout این
// فایل رو بالاتر می‌بریم.
jest.setTimeout(30000);

// botRunner بین هر اکشن ربات یک تاخیر مصنوعی ۶۰۰-۱۴۰۰ میلی‌ثانیه‌ای (randomDelay)
// می‌ذاره تا رفتار طبیعی‌تر به نظر برسه. برای اینکه تست‌ها سریع اجرا بشن، بدون
// اینکه منطق داخلی botRunner رو تغییر بدیم، global.setTimeout رو طوری موک
// می‌کنیم که فوری (roقع صفر) اجرا بشه - این جایگزین امن‌تری نسبت به fake timers
// کامل جسته چون تداخلی با پرامیس‌های واقعی getRoom/saveRoom نداره.
describe('botRunner', () => {
  let originalSetTimeout;

  beforeAll(() => {
    originalSetTimeout = global.setTimeout;
    global.setTimeout = (fn, _ms, ...args) => originalSetTimeout(fn, 0, ...args);
  });

  afterAll(() => {
    global.setTimeout = originalSetTimeout;
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  async function runAndAdvance(promiseFactory) {
    return promiseFactory();
  }

  describe('isBotSeat / getBotDifficulty', () => {
    test('isBotSeat true only for bot seats', () => {
      const room = { seats: makeBotSeats([1, 3]) };
      expect(isBotSeat(room, 0)).toBe(false);
      expect(isBotSeat(room, 1)).toBe(true);
      expect(isBotSeat(room, 2)).toBe(false);
      expect(isBotSeat(room, 3)).toBe(true);
    });

    test('getBotDifficulty falls back to MEDIUM when missing', () => {
      const room = {
        seats: [{ seat: 0, isBot: true, botDifficulty: null }],
      };
      expect(getBotDifficulty(room, 0)).toBe('MEDIUM');
    });

    test('getBotDifficulty returns configured difficulty', () => {
      const room = {
        seats: [{ seat: 0, isBot: true, botDifficulty: 'HARD' }],
      };
      expect(getBotDifficulty(room, 0)).toBe('HARD');
    });
  });

  describe('scheduleBotTurnsIfNeeded — فاز HOKM_SELECTION', () => {
    test('اگه حاکم ربات باشه، خودکار حکم انتخاب می‌کنه و broadcast می‌زنه', async () => {
      const engine = makeMatchEngine(sequenceRng([0.1, 0.2, 0.3, 0.4]));
      const { hakemSeat, revealSequence } = engine.dealForHakem();

      const room = {
        id: 'room-1',
        status: 'IN_PROGRESS',
        seats: makeBotSeats([hakemSeat]), // حاکم رباته
        game: { ...engine.toJSON(), lastRevealSequence: revealSequence },
      };

      getRoom.mockResolvedValue(room);
      saveRoom.mockResolvedValue(room);

      const broadcastFns = makeBroadcastFns();

      await runAndAdvance(() => scheduleBotTurnsIfNeeded(fakeIo, room.id, broadcastFns));

      expect(saveRoom).toHaveBeenCalled();
      expect(broadcastFns.emitToRoom).toHaveBeenCalledWith(
        room.id,
        'game:hokm_chosen',
        expect.objectContaining({ hokmSuit: expect.any(String) }),
      );
      expect(broadcastFns.broadcastGameState).toHaveBeenCalledWith(fakeIo, room.id);

      // engine باید واقعاً وارد فاز PLAYING شده باشه (چون بعد از انتخاب حکم، دست کامل پخش می‌شه)
      const savedRoom = saveRoom.mock.calls[0][0];
      const savedEngine = HokmMatchEngine.fromJSON(savedRoom.game);
      expect(savedEngine.roundEngine.phase).toBe(PHASES.PLAYING);
      expect(savedEngine.roundEngine.hokmSuit).toBeTruthy();
    });

    test('اگه حاکم انسان باشه، کاری انجام نمی‌ده', async () => {
      const engine = makeMatchEngine(sequenceRng([0.1, 0.2, 0.3, 0.4]));
      const { hakemSeat, revealSequence } = engine.dealForHakem();

      // seat های ربات فقط seat هایی که hakem نیستن
      const nonHakemSeats = [0, 1, 2, 3].filter((s) => s !== hakemSeat);
      const room = {
        id: 'room-2',
        status: 'IN_PROGRESS',
        seats: makeBotSeats(nonHakemSeats),
        game: { ...engine.toJSON(), lastRevealSequence: revealSequence },
      };

      getRoom.mockResolvedValue(room);

      const broadcastFns = makeBroadcastFns();
      await scheduleBotTurnsIfNeeded(fakeIo, room.id, broadcastFns);

      expect(saveRoom).not.toHaveBeenCalled();
      expect(broadcastFns.emitToRoom).not.toHaveBeenCalled();
      expect(broadcastFns.broadcastGameState).not.toHaveBeenCalled();
    });
  });

  describe('scheduleBotTurnsIfNeeded — فاز PLAYING', () => {
    // هر بار id متفاوتی می‌سازیم (نه یک 'room-3' ثابت برای همه‌ی تست‌های این
    // describe). اگه یک تست به هر دلیلی (مثلاً کندی ماشین) واقعاً timeout بگیره،
    // پرامیس در پس‌زمینه ممکنه هنوز در حال اجرا باشه و roomId رو در قفل
    // processingRooms نگه داره؛ استفاده از یک roomId مشترک بین تست‌ها باعث می‌شد
    // این نشتی، تست بعدی (که همون roomId رو داره) رو هم به‌اشتباه fail کنه.
    let roomCounter = 0;
    function setupPlayingRoom(allBots = false) {
      const engine = makeMatchEngine(sequenceRng([0.05, 0.15, 0.25, 0.35, 0.45]));
      const { hakemSeat } = engine.dealForHakem();
      engine.chooseHokm(hakemSeat, 'SPADES');

      roomCounter += 1;
      const botSeats = allBots ? [0, 1, 2, 3] : [engine.roundEngine.turnSeat];
      const room = {
        id: `room-playing-${roomCounter}`,
        status: 'IN_PROGRESS',
        seats: makeBotSeats(botSeats),
        game: engine.toJSON(),
      };
      return { engine, room };
    }

    test('اگه نوبت جاری مال یک ربات باشه، کارت بازی می‌کنه و broadcast می‌زنه', async () => {
      const { room } = setupPlayingRoom(false);
      getRoom.mockResolvedValue(room);
      saveRoom.mockResolvedValue(room);

      const broadcastFns = makeBroadcastFns();
      await runAndAdvance(() => scheduleBotTurnsIfNeeded(fakeIo, room.id, broadcastFns));

      expect(saveRoom).toHaveBeenCalled();
      expect(broadcastFns.emitToRoom).toHaveBeenCalledWith(
        room.id,
        'game:card_played',
        expect.objectContaining({ seat: expect.any(Number), card: expect.any(Object) }),
      );
      expect(broadcastFns.broadcastGameState).toHaveBeenCalledWith(fakeIo, room.id);
    });

    test('اگه نوبت جاری مال انسان باشه، کاری انجام نمی‌ده', async () => {
      const engine = makeMatchEngine(sequenceRng([0.05, 0.15, 0.25, 0.35, 0.45]));
      const { hakemSeat } = engine.dealForHakem();
      engine.chooseHokm(hakemSeat, 'SPADES');

      // seat فعلی رو عمداً انسان می‌ذاریم (بقیه رباتن)
      const humanSeat = engine.roundEngine.turnSeat;
      const botSeats = [0, 1, 2, 3].filter((s) => s !== humanSeat);

      const room = {
        id: 'room-4',
        status: 'IN_PROGRESS',
        seats: makeBotSeats(botSeats),
        game: engine.toJSON(),
      };

      getRoom.mockResolvedValue(room);
      const broadcastFns = makeBroadcastFns();
      await scheduleBotTurnsIfNeeded(fakeIo, room.id, broadcastFns);

      expect(saveRoom).not.toHaveBeenCalled();
      expect(broadcastFns.emitToRoom).not.toHaveBeenCalled();
    });

    test('وقتی همه‌ی صندلی‌ها ربات هستن، تا پایان یک دست کامل (۴ کارت) رو خودکار بازی می‌کنه', async () => {
      const { engine, room } = setupPlayingRoom(true);

      // شبیه‌سازی یک "دیتابیس" ساده در حافظه که getRoom/saveRoom روش کار می‌کنن
      let stored = room;
      getRoom.mockImplementation(async () => stored);
      saveRoom.mockImplementation(async (r) => {
        stored = r;
        return r;
      });

      const broadcastFns = makeBroadcastFns();
      await runAndAdvance(() => scheduleBotTurnsIfNeeded(fakeIo, room.id, broadcastFns));

      // بعد از یک چرخه‌ی کامل، باید حداقل یک بار game:card_played فرستاده شده باشه
      const cardPlayedCalls = broadcastFns.emitToRoom.mock.calls.filter(
        (call) => call[1] === 'game:card_played',
      );
      expect(cardPlayedCalls.length).toBeGreaterThanOrEqual(1);

      // engine ذخیره‌شده باید حداقل یک کارت بیشتر از حالت اولیه بازی کرده باشه
      const savedEngine = HokmMatchEngine.fromJSON(stored.game);
      const totalPlayed = savedEngine.roundEngine.trickHistory.reduce((sum, t) => sum + t.plays.length, 0)
        + savedEngine.roundEngine.currentTrick.length;
      expect(totalPlayed).toBeGreaterThan(0);
    });

    test('دو فراخوانی هم‌زمان برای یک room، از اجرای موازی جلوگیری می‌کنه (قفل processingRooms)', async () => {
      const { room } = setupPlayingRoom(false);
      getRoom.mockResolvedValue(room);
      saveRoom.mockResolvedValue(room);

      const broadcastFns = makeBroadcastFns();

      // هر دو فراخوانی رو هم‌زمان شروع می‌کنیم؛ call1 قفل processingRooms رو
      // می‌گیره و چرخه رو اجرا می‌کنه، call2 باید فوراً (بدون اجرای چرخه) برگرده
      // چون roomId از قبل در حال پردازشه.
      const call1 = scheduleBotTurnsIfNeeded(fakeIo, room.id, broadcastFns);
      const call2 = scheduleBotTurnsIfNeeded(fakeIo, room.id, broadcastFns);

      await call2; // نباید منتظر تایمر بمونه - فوراً resolve می‌شه
      await new Promise((resolve) => setImmediate(resolve)); // اجازه بده تاخیر داخلی call1 رد بشه
      await call1;

      // فقط یک چرخه‌ی واقعی پردازش شده (saveRoom فقط یک‌بار برای یک کارت صدا زده می‌شه)
      expect(saveRoom).toHaveBeenCalledTimes(1);
    });
  });

  describe('scheduleBotTurnsIfNeeded — حالت‌های حاشیه‌ای', () => {
    test('room ناموجود یا بدون game، بی‌خطر برمی‌گرده', async () => {
      getRoom.mockResolvedValue(null);
      const broadcastFns = makeBroadcastFns();
      await expect(
        scheduleBotTurnsIfNeeded(fakeIo, 'missing-room', broadcastFns),
      ).resolves.toBeUndefined();
      expect(saveRoom).not.toHaveBeenCalled();
    });

    test('room بدون lastRevealSequence هم کرش نمی‌کنه (فال‌بک تصادفی برای انتخاب حکم)', async () => {
      const engine = makeMatchEngine(sequenceRng([0.1, 0.2, 0.3, 0.4]));
      engine.dealForHakem();
      const room = {
        id: 'room-5',
        status: 'IN_PROGRESS',
        seats: makeBotSeats([0, 1, 2, 3]),
        game: engine.toJSON(), // فاز HOKM_SELECTION، بدون lastRevealSequence
      };
      let stored = room;
      getRoom.mockImplementation(async () => stored);
      saveRoom.mockImplementation(async (r) => {
        stored = r;
        return r;
      });
      const broadcastFns = makeBroadcastFns();

      await expect(
        runAndAdvance(() => scheduleBotTurnsIfNeeded(fakeIo, room.id, broadcastFns)),
      ).resolves.toBeUndefined();

      // حتی بدون revealSequence، حاکمِ ربات باید بتونه یک خال معتبر انتخاب کنه
      expect(saveRoom).toHaveBeenCalled();
    });

    test('وقتی هر ۴ صندلی ربات باشن، یک چرخه‌ی scheduleBotTurnsIfNeeded کل بازی رو تا match_over پیش می‌بره', async () => {
      // این تست مستقیماً سناریوی «نفر آخر کارتشو بزنه دیده نمی‌شه» رو برای حالتی
      // که آخرین بازیکن هم ربات باشه پوشش می‌ده، و مطمئن می‌شه MAX_ITERATIONS بالا
      // برده‌شده (۷۰۰) برای رسوندن یک match کامل (چند دور، تا ۷ ست) کافیه.
      const engine = makeMatchEngine(sequenceRng([0.05, 0.15, 0.25, 0.35, 0.45]));
      engine.dealForHakem();
      const room = {
        id: 'room-full-bots',
        status: 'IN_PROGRESS',
        seats: makeBotSeats([0, 1, 2, 3]), // هر ۴ صندلی ربات
        game: engine.toJSON(),
      };
      let stored = room;
      getRoom.mockImplementation(async () => stored);
      saveRoom.mockImplementation(async (r) => {
        stored = r;
        return r;
      });

      const broadcastFns = makeBroadcastFns();

      await runAndAdvance(() => scheduleBotTurnsIfNeeded(fakeIo, room.id, broadcastFns));

      // یک چرخه‌ی scheduleBotTurnsIfNeeded باید تنهایی (چون همه ربات‌ان و کسی
      // منتظر انسان نمی‌مونه) کل بازی رو تا پایان match پیش ببره.
      const matchOverCalls = broadcastFns.emitToRoom.mock.calls.filter(
        ([, event]) => event === 'game:match_over',
      );
      expect(matchOverCalls.length).toBe(1);

      const [, , matchOverPayload] = matchOverCalls[0];
      expect(matchOverPayload.winningTeam).toEqual(expect.any(Number));
      expect(matchOverPayload.setsWon[matchOverPayload.winningTeam]).toBeGreaterThanOrEqual(7);
      expect(stored.status).toBe('FINISHED');

      // در طول این یک match، حداقل چند round_over هم باید رخ داده باشه (چند دور پشت‌سرهم)
      const roundOverCalls = broadcastFns.emitToRoom.mock.calls.filter(
        ([, event]) => event === 'game:round_over',
      );
      expect(roundOverCalls.length).toBeGreaterThanOrEqual(7); // حداقل ۷ دور (هر ست یک دور)

      // و چند game:started (شروع دور جدید) هم باید بین دورها emit شده باشه
      const startedCalls = broadcastFns.emitToRoom.mock.calls.filter(
        ([, event]) => event === 'game:started',
      );
      expect(startedCalls.length).toBeGreaterThanOrEqual(6); // یکی کمتر از تعداد round_over (دور آخر دیگه started جدید نداره)
    });
  });
});