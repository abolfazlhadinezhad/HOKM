// سرویس مدیریت اتاق (Room) بازی حکم
// مسئولیت: ساخت اتاق، پیوستن/خروج بازیکن، و شروع بازی وقتی ۴ نفر کامل شدن.
// state اتاق در Redis نگه‌داری می‌شه (از طریق gameState.repository).

const { v4: uuidv4 } = require('uuid');
const {
  saveRoom,
  getRoom,
  getRoomIdByInviteCode,
  deleteRoom,
} = require('./gameState.repository');
const { HokmMatchEngine, PLAYERS_COUNT } = require('../game/hokm');
const { DIFFICULTIES } = require('../game/hokm/bot');

const DEFAULT_BOT_DIFFICULTY = 'MEDIUM';
const BOT_NAME_PREFIX_FA = 'ربات'; // نام نمایشی ربات‌ها در UI

// فقط این حالت‌ها با ساخت مستقیم room.service.createRoom مجازن. RANKED عمداً
// اینجا نیست: اتاق‌های RANKED فقط باید از طریق matchmaking.service (جفت‌سازی
// خودکار بر اساس ELO) ساخته بشن، نه با فراخوانی مستقیم - وگرنه بازیکن‌ها
// می‌تونن با ساختن دستی یک room با mode=RANKED و دعوت یک حریف ضعیف/دوست خودی
// امتیاز رتبه رو دستکاری کنن. matchmaking.service از createRoomInternal
// (پایین‌تر در همین فایل) برای ساخت این اتاق‌ها استفاده می‌کنه.
const MANUAL_CREATE_MODES = ['CASUAL', 'PRIVATE', 'AI'];

// حالت‌هایی که کد دعوت معنی داره و می‌شه باهاش joinRoomByInviteCode زد.
// RANKED از این لیست عمداً حذف شده (بالا توضیح داده شد). AI هم چون هیچ صندلی
// خالی برای دعوت نداره (هر ۳ صندلی دیگه همون لحظه‌ی ساخت با ربات پر می‌شن)
// عملاً کد دعوتش استفاده‌ای نداره، ولی برای سادگی هنوز تولید می‌شه (بی‌ضرره).
const INVITABLE_MODES = ['CASUAL', 'PRIVATE', 'AI'];

class RoomError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'RoomError';
    this.statusCode = statusCode;
  }
}

function generateInviteCode() {
  // کد ۶ کاراکتری خوانا (بدون کاراکترهای مشابه مثل 0/O یا 1/I)
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

/**
 * سطح ربات ورودی رو اعتبارسنجی می‌کنه؛ اگه نامعتبر/خالی بود، سطح پیش‌فرض رو برمی‌گردونه.
 */
function normalizeBotDifficulty(difficulty) {
  if (DIFFICULTIES.includes(difficulty)) {
    return difficulty;
  }
  return DEFAULT_BOT_DIFFICULTY;
}

/**
 * یک seat خالی رو با ربات پر می‌کنه (in-place). userId یک شناسه‌ی مصنوعی
 * `bot:<uuid>` می‌گیره تا در سیستم‌های دیگه (مثل seats.find) هم مثل یک
 * بازیکن معمولی قابل شناسایی باشه، ولی با پیشوند bot: قابل تشخیصه.
 */
function fillSeatWithBot(seat, difficulty) {
  const botId = `bot:${uuidv4()}`;
  seat.userId = botId;
  seat.displayName = `${BOT_NAME_PREFIX_FA} (${difficulty})`;
  seat.isBot = true;
  seat.botDifficulty = difficulty;
  return seat;
}

/**
 * آیا این userId مربوط به یک ربات است؟
 */
function isBotUserId(userId) {
  return typeof userId === 'string' && userId.startsWith('bot:');
}

/**
 * هسته‌ی مشترک ساخت room - هم createRoom (ساخت دستی توسط کاربر) و هم
 * matchmaking.service (ساخت خودکار بعد از جفت شدن صف) از این استفاده می‌کنن.
 * برخلاف createRoom عمومی، این تابع mode رو اعتبارسنجی نمی‌کنه (چون matchmaking
 * از داخل خودش با mode='RANKED' صداش می‌زنه) و seat ها رو از روی یک لیست
 * seatAssignments از پیش آماده پر می‌کنه (نه فقط seat صفر).
 *
 * @param {object} params
 * @param {'CASUAL'|'RANKED'|'PRIVATE'|'AI'} params.mode
 * @param {Array<{userId:string, displayName?:string}>} [params.seatAssignments] - اگه داده بشه،
 *   seat های ۰..n-1 به‌ترتیب با این کاربران پر می‌شن (برای matchmaking که همه‌ی ۴ نفر رو یک‌جا داره).
 *   اگه داده نشه، فقط seat صفر با creatorUserId پر می‌شه (رفتار قبلی).
 * @param {string} [params.creatorUserId]
 * @param {string} [params.creatorDisplayName]
 * @param {string} [params.botDifficulty]
 */
async function createRoomInternal({
  mode,
  seatAssignments,
  creatorUserId,
  creatorDisplayName,
  botDifficulty,
}) {
  const room = {
    id: uuidv4(),
    // فقط حالت‌های قابل‌دعوت کد می‌گیرن؛ برای بقیه (مثلاً RANKED) عمداً null
    // می‌مونه تا joinRoomByInviteCode/generateInviteCode برای این اتاق‌ها بی‌اثر باشه.
    inviteCode: INVITABLE_MODES.includes(mode) ? generateInviteCode() : null,
    mode,
    status: 'WAITING', // WAITING -> IN_PROGRESS -> FINISHED
    createdAt: new Date().toISOString(),
    seats: [0, 1, 2, 3].map((seat) => ({ seat, userId: null, displayName: null, isBot: false, botDifficulty: null })),
    game: null, // snapshot موتور بازی، بعد از start پر می‌شه
  };

  if (Array.isArray(seatAssignments)) {
    seatAssignments.forEach((assignment, index) => {
      if (!assignment || index > 3) return;
      room.seats[index].userId = assignment.userId;
      room.seats[index].displayName = assignment.displayName || null;
    });
  } else {
    room.seats[0].userId = creatorUserId;
    room.seats[0].displayName = creatorDisplayName || null;
  }

  if (mode === 'AI') {
    const difficulty = normalizeBotDifficulty(botDifficulty);
    for (const seat of room.seats) {
      if (seat.userId === null) {
        fillSeatWithBot(seat, difficulty);
      }
    }
  }

  await saveRoom(room);
  return room;
}

/**
 * ساخت یک اتاق جدید توسط یک کاربر (از طریق room:create). سازنده به‌صورت
 * خودکار روی seat صفر می‌شینه. اگه mode برابر 'AI' باشه، بلافاصله ۳ صندلی
 * باقیمانده با ربات پر می‌شن (حالت تک‌نفره در برابر ۳ ربات).
 *
 * mode='RANKED' اینجا عمداً رد می‌شه (RoomError) - بازی رنک فقط از طریق
 * matchmaking.service.joinQueue قابل‌دسترسیه، نه با ساخت مستقیم room. این
 * جلوی دستکاری امتیاز (دعوت مستقیم یک حریف دلخواه به بازی رنک) رو می‌گیره.
 *
 * @param {object} params
 * @param {string} params.creatorUserId
 * @param {string} [params.creatorDisplayName]
 * @param {'CASUAL'|'PRIVATE'|'AI'} [params.mode]
 * @param {'EASY'|'MEDIUM'|'HARD'} [params.botDifficulty] - فقط برای mode='AI'
 */
async function createRoom({ creatorUserId, creatorDisplayName, mode = 'CASUAL', botDifficulty }) {
  if (!creatorUserId) {
    throw new RoomError('creatorUserId الزامیه');
  }

  if (!MANUAL_CREATE_MODES.includes(mode)) {
    throw new RoomError(
      mode === 'RANKED'
        ? 'اتاق رنک نمی‌شه مستقیم ساخت - از صف matchmaking استفاده کن'
        : `mode نامعتبره: ${mode}`,
    );
  }

  return createRoomInternal({ mode, creatorUserId, creatorDisplayName, botDifficulty });
}

async function requireRoom(roomId) {
  const room = await getRoom(roomId);
  if (!room) {
    throw new RoomError('اتاق پیدا نشد', 404);
  }
  return room;
}

/**
 * پیوستن یک بازیکن به اولین seat خالی اتاق
 */
async function joinRoom({ roomId, userId, displayName }) {
  const room = await requireRoom(roomId);

  if (room.status !== 'WAITING') {
    throw new RoomError('این اتاق دیگه پذیرای بازیکن جدید نیست');
  }

  const alreadySeated = room.seats.find((s) => s.userId === userId);
  if (alreadySeated) {
    return room; // idempotent - قبلاً نشسته
  }

  const emptySeat = room.seats.find((s) => s.userId === null && !s.isBot);
  if (!emptySeat) {
    throw new RoomError('اتاق پره', 409);
  }

  emptySeat.userId = userId;
  emptySeat.displayName = displayName || null;

  await saveRoom(room);
  return room;
}

/**
 * پیوستن با کد دعوت (برای اتاق‌های CASUAL/PRIVATE/AI). اتاق‌های RANKED از
 * ابتدا inviteCode ندارن (createRoomInternal)، ولی این چک صریح یک لایه‌ی
 * دفاعی اضافه‌ست در برابر هر مسیر دیگه‌ای که ممکنه یک کد نامعتبر رو resolve کنه.
 */
async function joinRoomByInviteCode({ inviteCode, userId, displayName }) {
  const roomId = await getRoomIdByInviteCode(inviteCode);
  if (!roomId) {
    throw new RoomError('کد دعوت نامعتبره یا منقضی شده', 404);
  }

  const room = await getRoom(roomId);
  if (room && !INVITABLE_MODES.includes(room.mode)) {
    throw new RoomError('این نوع اتاق با کد دعوت قابل‌پیوستن نیست', 400);
  }

  return joinRoom({ roomId, userId, displayName });
}

/**
 * خروج بازیکن از اتاق. اگه اتاق خالی از انسان بشه (فقط ربات یا کاملاً خالی مونده باشه)، حذف می‌شه.
 */
async function leaveRoom({ roomId, userId }) {
  const room = await requireRoom(roomId);

  const seat = room.seats.find((s) => s.userId === userId);
  if (!seat) {
    throw new RoomError('این بازیکن تو این اتاق نیست', 404);
  }

  seat.userId = null;
  seat.displayName = null;
  seat.isBot = false;
  seat.botDifficulty = null;

  const hasAnyHuman = room.seats.some((s) => s.userId !== null && !s.isBot);
  if (!hasAnyHuman) {
    await deleteRoom(room.id, room.inviteCode);
    return null;
  }

  await saveRoom(room);
  return room;
}

/**
 * جایگزین کردن یک seat خالی خاص با ربات (مثلاً وقتی میزبان دستی درخواست
 * پرکردن یک صندلی خالی رو با ربات می‌ده، قبل از شروع بازی).
 *
 * @param {object} params
 * @param {string} params.roomId
 * @param {number} params.seat - شماره‌ی صندلی (۰ تا ۳)
 * @param {'EASY'|'MEDIUM'|'HARD'} [params.difficulty]
 */
async function addBotToSeat({ roomId, seat, difficulty }) {
  const room = await requireRoom(roomId);

  if (room.status !== 'WAITING') {
    throw new RoomError('فقط قبل از شروع بازی می‌شه ربات اضافه کرد');
  }

  const targetSeat = room.seats.find((s) => s.seat === seat);
  if (!targetSeat) {
    throw new RoomError('صندلی نامعتبره', 404);
  }
  if (targetSeat.userId !== null) {
    throw new RoomError('این صندلی قبلاً پر شده', 409);
  }

  fillSeatWithBot(targetSeat, normalizeBotDifficulty(difficulty));

  await saveRoom(room);
  return room;
}

/**
 * جایگزین کردن seat یک بازیکن غایب (که مدت طولانی قطع بوده) با ربات، در وسط
 * یک بازی در حال اجرا (status IN_PROGRESS). بر خلاف addBotToSeat، این تابع
 * برای بعد از شروع بازی طراحی شده و userId قبلی رو overwrite می‌کنه (بازیکن
 * غایب اگه برگرده دیگه seat قبلی‌اش رو نداره - چون جاش گرفته شده).
 *
 * @param {object} params
 * @param {string} params.roomId
 * @param {number} params.seat
 * @param {'EASY'|'MEDIUM'|'HARD'} [params.difficulty]
 * @returns {Promise<object|null>} room به‌روزشده، یا null اگه seat دیگه نیاز به جایگزینی نداشت
 */
async function replaceAbsentPlayerWithBot({ roomId, seat, difficulty }) {
  const room = await getRoom(roomId);
  if (!room) {
    return null; // اتاق ممکنه قبلاً حذف شده باشه
  }

  const targetSeat = room.seats.find((s) => s.seat === seat);
  if (!targetSeat || targetSeat.isBot) {
    return null; // یا صندلی پیدا نشد، یا از قبل ربات بوده (کاری لازم نیست)
  }

  fillSeatWithBot(targetSeat, normalizeBotDifficulty(difficulty));

  await saveRoom(room);
  return room;
}

/**
 * آیا الان هر ۴ صندلی این روم با ربات پر شده (هیچ انسانی نمونده)؟
 * برای جلوگیری از اجرای بی‌پایان یک بازی ربات-به-ربات روی سرور بعد از اینکه
 * همه‌ی انسان‌ها (یکی‌یکی، از طریق ترک اتاق یا قطعی طولانی) خارج شدن.
 */
function isRoomAllBots(room) {
  return room.seats.every((s) => s.isBot === true);
}

/**
 * شروع بازی وقتی هر ۴ seat پر شده باشه. یک HokmMatchEngine جدید می‌سازه
 * (که خودش یک دور/HokmRoundEngine داخلی داره)، فاز تعیین حاکم دور اول رو
 * اجرا می‌کنه، و snapshot رو در room ذخیره می‌کنه.
 */
async function startGame({ roomId }) {
  const room = await requireRoom(roomId);

  if (room.status !== 'WAITING') {
    throw new RoomError('این اتاق قبلاً شروع شده یا تموم شده');
  }

  const filledSeats = room.seats.filter((s) => s.userId !== null || s.isBot);
  if (filledSeats.length !== PLAYERS_COUNT) {
    throw new RoomError(`برای شروع بازی باید هر ${PLAYERS_COUNT} صندلی پر باشه`);
  }

  const engine = new HokmMatchEngine();
  const { hakemSeat, revealSequence } = engine.dealForHakem();

  room.status = 'IN_PROGRESS';
  room.game = engine.toJSON();
  // revealSequence رو جدا از snapshot موتور نگه می‌داریم چون فقط برای منطق
  // انتخاب خال حکم توسط ربات لازمه (botRunner.js) و بخشی از state رسمی
  // موتور بازی نیست؛ تا وقتی حکم انتخاب نشده معتبره.
  room.game.lastRevealSequence = revealSequence;
  // زمان شروع match - برای محاسبه‌ی durationSeconds موقع ثبت نتیجه‌ی رنک (فاز ۹)
  room.game.startedAt = new Date().toISOString();

  await saveRoom(room);

  return { room, hakemSeat, revealSequence };
}

module.exports = {
  RoomError,
  generateInviteCode,
  createRoom,
  createRoomInternal,
  requireRoom,
  joinRoom,
  joinRoomByInviteCode,
  leaveRoom,
  startGame,
  addBotToSeat,
  replaceAbsentPlayerWithBot,
  isBotUserId,
  isRoomAllBots,
  normalizeBotDifficulty,
  DEFAULT_BOT_DIFFICULTY,
  MANUAL_CREATE_MODES,
  INVITABLE_MODES,
};