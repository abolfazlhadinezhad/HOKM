// تست‌های unit برای room.service.js - با تمرکز ویژه روی منطق مربوط به ربات‌ها
// (createRoom با mode='AI'، addBotToSeat، replaceAbsentPlayerWithBot، isRoomAllBots)
// که در فاز ۸ اضافه یا اصلاح شدن. gameState.repository (وابسته به Redis) mock می‌شه.

jest.mock('../services/gameState.repository', () => ({
  saveRoom: jest.fn(async (room) => room),
  getRoom: jest.fn(),
  getRoomIdByInviteCode: jest.fn(),
  deleteRoom: jest.fn(),
}));

const {
  getRoom,
  getRoomIdByInviteCode,
  deleteRoom,
} = require('../services/gameState.repository');

const roomService = require('../services/room.service');

function seatsOf(room) {
  return room.seats.map((s) => ({ seat: s.seat, userId: s.userId, isBot: s.isBot }));
}

describe('room.service — ربات‌ها (فاز ۸)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createRoom', () => {
    test('mode پیش‌فرض (CASUAL) فقط seat سازنده رو پر می‌کنه', async () => {
      const room = await roomService.createRoom({ creatorUserId: 'u1', creatorDisplayName: 'علی' });
      expect(room.seats[0].userId).toBe('u1');
      expect(room.seats[0].isBot).toBe(false);
      expect(room.seats.slice(1).every((s) => s.userId === null)).toBe(true);
      expect(room.status).toBe('WAITING');
    });

    test('mode=AI بلافاصله ۳ صندلی دیگه رو با ربات پر می‌کنه', async () => {
      const room = await roomService.createRoom({
        creatorUserId: 'u1',
        creatorDisplayName: 'علی',
        mode: 'AI',
      });

      expect(room.seats[0].userId).toBe('u1');
      expect(room.seats[0].isBot).toBe(false);

      const botSeats = room.seats.slice(1);
      expect(botSeats.every((s) => s.isBot === true)).toBe(true);
      expect(botSeats.every((s) => typeof s.userId === 'string' && s.userId.startsWith('bot:'))).toBe(true);
      // بدون difficulty صریح، باید روی پیش‌فرض MEDIUM بیفته
      expect(botSeats.every((s) => s.botDifficulty === 'MEDIUM')).toBe(true);
    });

    test('mode=AI با botDifficulty سفارشی، همون سطح رو به همه‌ی ربات‌ها می‌ده', async () => {
      const room = await roomService.createRoom({
        creatorUserId: 'u1',
        mode: 'AI',
        botDifficulty: 'HARD',
      });
      expect(room.seats.slice(1).every((s) => s.botDifficulty === 'HARD')).toBe(true);
    });

    test('botDifficulty نامعتبر بی‌خطر به MEDIUM فال‌بک می‌کنه', async () => {
      const room = await roomService.createRoom({
        creatorUserId: 'u1',
        mode: 'AI',
        botDifficulty: 'IMPOSSIBLE',
      });
      expect(room.seats.slice(1).every((s) => s.botDifficulty === 'MEDIUM')).toBe(true);
    });
  });

  describe('addBotToSeat', () => {
    function makeWaitingRoom() {
      return {
        id: 'room-1',
        inviteCode: 'ABC123',
        status: 'WAITING',
        seats: [
          { seat: 0, userId: 'u1', displayName: 'میزبان', isBot: false, botDifficulty: null },
          { seat: 1, userId: null, displayName: null, isBot: false, botDifficulty: null },
          { seat: 2, userId: null, displayName: null, isBot: false, botDifficulty: null },
          { seat: 3, userId: null, displayName: null, isBot: false, botDifficulty: null },
        ],
        game: null,
      };
    }

    test('یک صندلی خالی رو با موفقیت با ربات پر می‌کنه', async () => {
      const room = makeWaitingRoom();
      getRoom.mockResolvedValue(room);

      const updated = await roomService.addBotToSeat({ roomId: 'room-1', seat: 1, difficulty: 'EASY' });
      const seat1 = updated.seats.find((s) => s.seat === 1);

      expect(seat1.isBot).toBe(true);
      expect(seat1.botDifficulty).toBe('EASY');
      expect(seat1.userId).toMatch(/^bot:/);
    });

    test('روی صندلی از قبل پر شده خطا می‌ده', async () => {
      const room = makeWaitingRoom();
      room.seats[1].userId = 'u2';
      getRoom.mockResolvedValue(room);

      await expect(
        roomService.addBotToSeat({ roomId: 'room-1', seat: 1 }),
      ).rejects.toThrow(/قبلاً پر شده/);
    });

    test('بعد از شروع بازی (IN_PROGRESS) دیگه نمی‌شه ربات دستی اضافه کرد', async () => {
      const room = makeWaitingRoom();
      room.status = 'IN_PROGRESS';
      getRoom.mockResolvedValue(room);

      await expect(
        roomService.addBotToSeat({ roomId: 'room-1', seat: 1 }),
      ).rejects.toThrow(/قبل از شروع بازی/);
    });

    test('صندلی نامعتبر خطا می‌ده', async () => {
      const room = makeWaitingRoom();
      getRoom.mockResolvedValue(room);

      await expect(
        roomService.addBotToSeat({ roomId: 'room-1', seat: 9 }),
      ).rejects.toThrow(/نامعتبره/);
    });
  });

  describe('replaceAbsentPlayerWithBot', () => {
    function makeInProgressRoom() {
      return {
        id: 'room-2',
        inviteCode: 'XYZ789',
        status: 'IN_PROGRESS',
        seats: [
          { seat: 0, userId: 'u1', displayName: 'میزبان', isBot: false, botDifficulty: null },
          { seat: 1, userId: 'u2', displayName: 'دو', isBot: false, botDifficulty: null },
          { seat: 2, userId: 'u3', displayName: 'سه', isBot: false, botDifficulty: null },
          { seat: 3, userId: 'u4', displayName: 'چهار', isBot: false, botDifficulty: null },
        ],
        game: { phase: 'PLAYING' },
      };
    }

    test('seat یک بازیکن غایب رو با ربات جایگزین می‌کنه', async () => {
      const room = makeInProgressRoom();
      getRoom.mockResolvedValue(room);

      const updated = await roomService.replaceAbsentPlayerWithBot({ roomId: 'room-2', seat: 2 });
      const seat2 = updated.seats.find((s) => s.seat === 2);

      expect(seat2.isBot).toBe(true);
      expect(seat2.userId).toMatch(/^bot:/);
      // بقیه‌ی صندلی‌ها دست‌نخورده می‌مونن
      expect(updated.seats.filter((s) => s.isBot).length).toBe(1);
    });

    test('اگه seat از قبل ربات بوده، کاری نمی‌کنه و null برمی‌گردونه', async () => {
      const room = makeInProgressRoom();
      room.seats[2].isBot = true;
      room.seats[2].userId = 'bot:already';
      getRoom.mockResolvedValue(room);

      const result = await roomService.replaceAbsentPlayerWithBot({ roomId: 'room-2', seat: 2 });
      expect(result).toBeNull();
    });

    test('اگه room دیگه وجود نداشته باشه، null برمی‌گردونه (کرش نمی‌کنه)', async () => {
      getRoom.mockResolvedValue(null);
      const result = await roomService.replaceAbsentPlayerWithBot({ roomId: 'missing', seat: 0 });
      expect(result).toBeNull();
    });

    test('جایگزینی متوالی هر ۴ صندلی، در نهایت isRoomAllBots رو true می‌کنه', async () => {
      let room = makeInProgressRoom();
      getRoom.mockImplementation(async () => room);

      for (const seat of [0, 1, 2, 3]) {
        // eslint-disable-next-line no-await-in-loop
        room = await roomService.replaceAbsentPlayerWithBot({ roomId: 'room-2', seat });
      }

      expect(roomService.isRoomAllBots(room)).toBe(true);
    });
  });

  describe('isRoomAllBots', () => {
    test('وقتی حداقل یک انسان باقی مونده، false برمی‌گردونه', () => {
      const room = {
        seats: [
          { seat: 0, isBot: false },
          { seat: 1, isBot: true },
          { seat: 2, isBot: true },
          { seat: 3, isBot: true },
        ],
      };
      expect(roomService.isRoomAllBots(room)).toBe(false);
    });

    test('وقتی هر ۴ صندلی ربات باشن، true برمی‌گردونه', () => {
      const room = {
        seats: [
          { seat: 0, isBot: true },
          { seat: 1, isBot: true },
          { seat: 2, isBot: true },
          { seat: 3, isBot: true },
        ],
      };
      expect(roomService.isRoomAllBots(room)).toBe(true);
    });
  });

  describe('startGame — ذخیره‌ی lastRevealSequence', () => {
    test('بعد از startGame، room.game.lastRevealSequence پر شده و با revealSequence برگشتی یکیه', async () => {
      const room = {
        id: 'room-3',
        status: 'WAITING',
        seats: [
          { seat: 0, userId: 'u1', isBot: false },
          { seat: 1, userId: 'bot:a', isBot: true },
          { seat: 2, userId: 'bot:b', isBot: true },
          { seat: 3, userId: 'bot:c', isBot: true },
        ],
        game: null,
      };
      getRoom.mockResolvedValue(room);

      const { room: updatedRoom, revealSequence } = await roomService.startGame({ roomId: 'room-3' });

      expect(updatedRoom.status).toBe('IN_PROGRESS');
      expect(Array.isArray(updatedRoom.game.lastRevealSequence)).toBe(true);
      expect(updatedRoom.game.lastRevealSequence).toEqual(revealSequence);
      expect(updatedRoom.game.lastRevealSequence.length).toBeGreaterThan(0);
    });

    test('اگه یک صندلی خالی مونده باشه (نه انسان نه ربات)، خطا می‌ده', async () => {
      const room = {
        id: 'room-4',
        status: 'WAITING',
        seats: [
          { seat: 0, userId: 'u1', isBot: false },
          { seat: 1, userId: null, isBot: false },
          { seat: 2, userId: 'u3', isBot: false },
          { seat: 3, userId: 'u4', isBot: false },
        ],
        game: null,
      };
      getRoom.mockResolvedValue(room);

      await expect(roomService.startGame({ roomId: 'room-4' })).rejects.toThrow(/پر باشه/);
    });
  });
});