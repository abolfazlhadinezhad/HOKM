// سرویس مدیریت room های بازی حکم - ساخت/پیوستن/خروج، جایگزینی با ربات، و
// شروع بازی. تمام state واقعی روم (لیست seat ها، وضعیت، snapshot بازی) در
// Redis نگه‌داری می‌شه (از طریق gameState.repository). این فایل فقط منطق
// روی اون state رو پیاده می‌کنه - هیچ query مستقیم Redis‌ای اینجا نیست.
//
// این فایل به دنبال یک اشتباه کپی (محتوای تست جایگزین پیاده‌سازی واقعی شده
// بود) در فاز ۹ بازسازی شد؛ منطق جایگزینی ربات هنگام غیبت بازیکن (فاز ۸) و
// محدودیت RANKED روی matchmaking (فاز ۹) هر دو اینجا زندگی می‌کنن.

const { v4: uuidv4 } = require('uuid');
const { saveRoom, getRoom, getRoomIdByInviteCode, deleteRoom } = require('./gameState.repository');
const { HokmMatchEngine, PLAYERS_COUNT, TEAM_OF_SEAT } = require('../game/hokm');

const ROOM_MODES = ['CASUAL', 'AI', 'PRIVATE', 'RANKED'];
const INVITABLE_MODES = ['CASUAL', 'PRIVATE']; // این حالت‌ها با inviteCode قابل‌پیوستنن

const BOT_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'];
const DEFAULT_BOT_DIFFICULTY = 'MEDIUM';

const INVITE_CODE_LENGTH = 6;
const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // بدون حروف/رقم‌های مشابه (I/1, O/0)

function normalizeBotDifficulty(difficulty) {
  return BOT_DIFFICULTIES.includes(difficulty) ? difficulty : DEFAULT_BOT_DIFFICULTY;
}

function generateInviteCode() {
  let code = '';
  for (let i = 0; i < INVITE_CODE_LENGTH; i += 1) {
    code += INVITE_CODE_ALPHABET[Math.floor(Math.random() * INVITE_CODE_ALPHABET.length)];
  }
  return code;
}

function makeEmptySeat(seat) {
  return {
    seat,
    userId: null,
    displayName: null,
    isBot: false,
    botDifficulty: null,
  };
}

function botUserId() {
  return `bot:${uuidv4()}`;
}

/**
 * یک room جدید با ساختار پایه می‌سازه؛ همه‌ی seat ها خالی می‌مونن (پر شدنشون
 * وظیفه‌ی createRoom/createRoomInternal هست).
 */
function buildBaseRoom({ mode, inviteCode }) {
  const seats = [];
  for (let seat = 0; seat < PLAYERS_COUNT; seat += 1) {
    seats.push(makeEmptySeat(seat));
  }

  return {
    id: uuidv4(),
    mode,
    inviteCode: inviteCode || null,
    status: 'WAITING',
    seats,
    game: null,
    createdAt: new Date().toISOString(),
  };
}

// ----------------------------------------------------------------------------
// ساخت room
// ----------------------------------------------------------------------------

/**
 * ساخت room توسط یک کاربر واقعی (از طریق room:create). فقط برای حالت‌هایی که
 * کاربر مستقیماً مجاز به ساختنشونه - RANKED از این مسیر رد می‌شه چون فقط
 * matchmaking اجازه‌ی تشکیل room رنک رو داره (createRoomInternal).
 *
 * @param {object} params
 * @param {string} params.creatorUserId
 * @param {string} [params.creatorDisplayName]
 * @param {'CASUAL'|'AI'|'PRIVATE'} [params.mode='CASUAL']
 * @param {'EASY'|'MEDIUM'|'HARD'} [params.botDifficulty] - فقط برای mode='AI'
 */
async function createRoom({ creatorUserId, creatorDisplayName, mode = 'CASUAL', botDifficulty }) {
  if (mode === 'RANKED') {
    throw new Error('room های RANKED فقط از طریق matchmaking ساخته می‌شن');
  }
  if (!ROOM_MODES.includes(mode)) {
    throw new Error(`mode «${mode}» نامعتبره`);
  }

  const inviteCode = INVITABLE_MODES.includes(mode) ? generateInviteCode() : null;
  const room = buildBaseRoom({ mode, inviteCode });

  room.seats[0] = {
    seat: 0,
    userId: creatorUserId,
    displayName: creatorDisplayName || null,
    isBot: false,
    botDifficulty: null,
  };

  if (mode === 'AI') {
    const difficulty = normalizeBotDifficulty(botDifficulty);
    for (let seat = 1; seat < PLAYERS_COUNT; seat += 1) {
      room.seats[seat] = {
        seat,
        userId: botUserId(),
        displayName: null,
        isBot: true,
        botDifficulty: difficulty,
      };
    }
  }

  await saveRoom(room);
  return room;
}

/**
 * ساخت room با seat های از پیش تعیین‌شده - مسیر داخلی matchmaking.service
 * (هم برای CASUAL و هم RANKED). برخلاف createRoom، اینجا محدودیتی روی mode
 * وجود نداره (matchmaking خودش تصمیم می‌گیره).
 *
 * @param {object} params
 * @param {'CASUAL'|'RANKED'} params.mode
 * @param {Array<{userId: string, displayName?: string}>} params.seatAssignments - دقیقاً ۴ عضو
 */
async function createRoomInternal({ mode, seatAssignments }) {
  if (!Array.isArray(seatAssignments) || seatAssignments.length !== PLAYERS_COUNT) {
    throw new Error(`seatAssignments باید دقیقاً ${PLAYERS_COUNT} عضو داشته باشه`);
  }

  // RANKED هیچ‌وقت inviteCode نداره (نمی‌شه با کد بهش پیوست)؛ CASUAL ساخته‌شده
  // توسط matchmaking هم مثل CASUAL دستی یک کد واقعی می‌گیره تا اگه یکی از
  // بازیکن‌ها قطع و بعداً بخواد دستی برگرده/بقیه رو دعوت کنه، قابل‌استفاده باشه.
  const inviteCode = mode === 'RANKED' ? null : generateInviteCode();
  const room = buildBaseRoom({ mode, inviteCode });

  seatAssignments.forEach((assignment, index) => {
    room.seats[index] = {
      seat: index,
      userId: assignment.userId,
      displayName: assignment.displayName || null,
      isBot: false,
      botDifficulty: null,
    };
  });

  await saveRoom(room);
  return room;
}

// ----------------------------------------------------------------------------
// پیوستن / خروج
// ----------------------------------------------------------------------------

/**
 * پیوستن مستقیم با roomId (مثلاً از طریق لینک/دعوت داخل اپ). فقط وقتی room
 * هنوز WAITING باشه و seat خالی داشته باشه مجازه.
 */
async function joinRoom({ roomId, userId, displayName }) {
  const room = await getRoom(roomId);
  if (!room) {
    throw new Error('room پیدا نشد');
  }
  if (room.status !== 'WAITING') {
    throw new Error('این room دیگه قابل‌پیوستن نیست');
  }

  const alreadySeated = room.seats.find((s) => s.userId === userId);
  if (alreadySeated) return room; // idempotent - از قبل تو همین روم بوده

  const emptySeat = room.seats.find((s) => s.userId === null);
  if (!emptySeat) {
    throw new Error('room پره');
  }

  emptySeat.userId = userId;
  emptySeat.displayName = displayName || null;
  emptySeat.isBot = false;
  emptySeat.botDifficulty = null;

  await saveRoom(room);
  return room;
}

/**
 * پیوستن با inviteCode - فقط برای mode های INVITABLE_MODES (CASUAL/PRIVATE).
 * RANKED (که اصلاً inviteCode نداره) و هر room دیگه‌ای که قابل‌دعوت نیست، رد می‌شه.
 */
async function joinRoomByInviteCode({ inviteCode, userId, displayName }) {
  const roomId = await getRoomIdByInviteCode(inviteCode);
  if (!roomId) {
    throw new Error('کد دعوت نامعتبره');
  }

  const room = await getRoom(roomId);
  if (!room || !INVITABLE_MODES.includes(room.mode)) {
    throw new Error('این room با کد دعوت قابل‌پیوستن نیست');
  }

  return joinRoom({ roomId: room.id, userId, displayName });
}

/**
 * خروج آگاهانه‌ی بازیکن از یک room که هنوز شروع نشده (WAITING). خروج از یک
 * بازی در حال اجرا از مسیر جدا (handlePlayerAbsence در socketHandler) میره،
 * چون اونجا باید یا جایگزین ربات بشه یا (RANKED) بازی فوری تموم بشه.
 */
async function leaveRoom({ roomId, userId }) {
  const room = await getRoom(roomId);
  if (!room) return null;

  const seat = room.seats.find((s) => s.userId === userId);
  if (!seat) return room;

  const wasHost = seat.seat === 0;

  Object.assign(seat, makeEmptySeat(seat.seat));

  const anyoneLeft = room.seats.some((s) => s.userId !== null);
  if (!anyoneLeft) {
    await deleteRoom(room.id, room.inviteCode);
    return null;
  }

  // اگه میزبان (seat 0) خارج شد و هنوز آدم دیگه‌ای مونده، میزبانی به اولین
  // seat پرشده‌ی بعدی منتقل می‌شه - وگرنه هیچ‌کس اجازه‌ی شروع بازی/اضافه‌کردن
  // ربات رو نداره.
  if (wasHost) {
    const nextHost = room.seats.find((s) => s.userId !== null);
    if (nextHost && nextHost.seat !== 0) {
      const seat0 = room.seats[0];
      const seatN = room.seats[nextHost.seat];
      room.seats[0] = { ...seatN, seat: 0 };
      room.seats[nextHost.seat] = { ...seat0, seat: nextHost.seat };
    }
  }

  await saveRoom(room);
  return room;
}

// ----------------------------------------------------------------------------
// ربات‌ها
// ----------------------------------------------------------------------------

/**
 * میزبان یک seat خالی رو قبل از شروع بازی با ربات پر می‌کنه (room:add_bot).
 */
async function addBotToSeat({ roomId, seat, difficulty }) {
  const room = await getRoom(roomId);
  if (!room) {
    throw new Error('room پیدا نشد');
  }
  if (room.status !== 'WAITING') {
    throw new Error('فقط قبل از شروع بازی می‌شه ربات اضافه کرد');
  }

  const target = room.seats.find((s) => s.seat === seat);
  if (!target) {
    throw new Error('شماره‌ی seat نامعتبره');
  }
  if (target.userId !== null) {
    throw new Error('این seat قبلاً پر شده');
  }

  target.userId = botUserId();
  target.displayName = null;
  target.isBot = true;
  target.botDifficulty = normalizeBotDifficulty(difficulty);

  await saveRoom(room);
  return room;
}

/**
 * seat یک بازیکن غایب (که دیگه در room نیست) رو با ربات جایگزین می‌کنه.
 * فقط برای بازی‌های IN_PROGRESS استفاده می‌شه (توسط handlePlayerAbsence در
 * socketHandler.js). اگه seat از قبل ربات بوده یا room پیدا نشه، کاری نمی‌کنه
 * (null برمی‌گردونه) تا caller بدونه که broadcast اضافه‌ای لازم نیست.
 */
async function replaceAbsentPlayerWithBot({ roomId, seat, difficulty = DEFAULT_BOT_DIFFICULTY }) {
  const room = await getRoom(roomId);
  if (!room) return null;

  const target = room.seats.find((s) => s.seat === seat);
  if (!target || target.isBot) return null;

  target.userId = botUserId();
  target.isBot = true;
  target.botDifficulty = normalizeBotDifficulty(difficulty);
  // displayName بازیکن قبلی رو نگه می‌داریم تا کلاینت‌ها بتونن مثلاً «علی (ربات
  // جایگزین)» نشون بدن؛ این تفاوتش با addBotToSeat هست که از اول خالی می‌ذاره.

  await saveRoom(room);
  return room;
}

/**
 * آیا دیگه هیچ بازیکن انسانی‌ای تو این room نمونده (همه‌ی seat ها ربات شدن).
 */
function isRoomAllBots(room) {
  return room.seats.every((s) => s.isBot);
}

/**
 * آیا در صورت غیبت یک بازیکن در این room، باید صندلیش با ربات پر بشه.
 * CASUAL/AI/PRIVATE → بله (بازی باید ادامه پیدا کنه). RANKED → نه (بازی
 * فوری با باخت تیم غایب تموم می‌شه - رجوع کن به abandonRankedRoom).
 */
function shouldReplaceWithBotOnAbsence(room) {
  return room.mode !== 'RANKED';
}

// ----------------------------------------------------------------------------
// رها شدن بازی RANKED (بدون جایگزینی ربات)
// ----------------------------------------------------------------------------

/**
 * وقتی یک بازیکن در یک بازی RANKED در حال اجرا غایب می‌شه (قطع اتصال طولانی
 * یا room:leave آگاهانه)، هیچ رباتی جایگزینش نمی‌شه - بازی فوری تموم می‌شه و
 * تیم مقابلِ بازیکن غایب برنده اعلام می‌شه. seat 0/2 = تیم 0، seat 1/3 = تیم 1
 * (طبق TEAM_OF_SEAT در game/hokm/constants.js).
 *
 * @returns {Promise<{room: object, winningTeam: number}|null>} - null اگه
 *   room پیدا نشه یا از قبل FINISHED باشه (کاری برای انجام نیست).
 */
async function abandonRankedRoom({ roomId, absentSeat }) {
  const room = await getRoom(roomId);
  if (!room) return null;
  if (room.status === 'FINISHED') return null;

  const absentTeam = TEAM_OF_SEAT[absentSeat];
  const winningTeam = absentTeam === 0 ? 1 : 0;

  room.status = 'FINISHED';
  await saveRoom(room);

  return { room, winningTeam };
}

// ----------------------------------------------------------------------------
// شروع بازی
// ----------------------------------------------------------------------------

/**
 * بازی رو برای یک room شروع می‌کنه: باید هر ۴ seat پر باشه (انسان یا ربات).
 * یک HokmMatchEngine جدید می‌سازه، پخش تکی اولیه (تعیین حاکم) رو اجرا می‌کنه
 * و room.status رو IN_PROGRESS می‌کنه.
 *
 * @returns {Promise<{room: object, hakemSeat: number, revealSequence: Array}>}
 */
async function startGame({ roomId }) {
  const room = await getRoom(roomId);
  if (!room) {
    throw new Error('room پیدا نشد');
  }

  const allSeatsFilled = room.seats.every((s) => s.userId !== null);
  if (!allSeatsFilled) {
    throw new Error('برای شروع بازی باید همه‌ی seat ها پر باشه');
  }

  const engine = new HokmMatchEngine({ startSeat: 0 });
  const { hakemSeat, revealSequence } = engine.dealForHakem();

  room.status = 'IN_PROGRESS';
  room.game = engine.toJSON();
  room.game.startedAt = new Date().toISOString();
  room.game.lastRevealSequence = revealSequence;

  await saveRoom(room);
  return { room, hakemSeat, revealSequence };
}

module.exports = {
  ROOM_MODES,
  INVITABLE_MODES,
  BOT_DIFFICULTIES,
  DEFAULT_BOT_DIFFICULTY,
  createRoom,
  createRoomInternal,
  joinRoom,
  joinRoomByInviteCode,
  leaveRoom,
  addBotToSeat,
  replaceAbsentPlayerWithBot,
  isRoomAllBots,
  shouldReplaceWithBotOnAbsence,
  abandonRankedRoom,
  startGame,
};