// Core socket event handlers — maps Socket.IO events to room/game operations
// This is a thin adapter layer: all game logic lives in src/game/hokm/,
// all room state lives in Redis via room.service.js.

const roomService = require('../services/room.service');
const { saveRoom, getRoom, deleteRoom } = require('../services/gameState.repository');
const { HokmMatchEngine, PHASES, PLAYERS_COUNT } = require('../game/hokm');
const roomManager = require('./roomManager');
const { scheduleBotTurnsIfNeeded } = require('./botRunner');
const rankService = require('../services/rank.service');

const RECONNECT_TIMEOUT_MS = 60 * 1000; // 60 seconds to reconnect before seat is freed

// فاصله‌ی زمانی بین رویدادهای پی‌درپی یک اکشن (کارت زده شد -> نتیجه‌ی دست ->
// state جدید) تا کلاینت فرصت واقعی رندر هر مرحله رو داشته باشه - وگرنه وقتی
// دست چهارم (آخرین کارت یک trick) زده می‌شه، همه‌ی رویدادها همون تیک اجرا
// می‌شن و UI عملاً کارت آخر رو هیچ‌وقت نشون نمی‌ده.
const CARD_PLAYED_TO_TRICK_RESULT_DELAY_MS = 500;
const TRICK_RESULT_TO_STATE_DELAY_MS = 500;
// مکث بین پایان یک دور (ست) و شروع خودکار دور بعدی - وقت کافی برای دیدن
// نتیجه‌ی دور روی صفحه‌ی «پایان دور» قبل از این‌که کارت‌های جدید پخش بشن.
const NEXT_ROUND_DELAY_MS = 1000;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// roomId+seat → timeout handle، برای جایگزینی خودکار بازیکن غایب با ربات
// وقتی یک بازیکن در وسط بازی قطع می‌شه، این تایمر شروع می‌شه؛ اگه قبل از
// اتمامش (room:reconnect) برنگرده، صندلی‌اش با ربات پر می‌شه.
const disconnectTimers = new Map();

function disconnectTimerKey(roomId, seat) {
  return `${roomId}:${seat}`;
}

function clearDisconnectTimer(roomId, seat) {
  const key = disconnectTimerKey(roomId, seat);
  const handle = disconnectTimers.get(key);
  if (handle) {
    clearTimeout(handle);
    disconnectTimers.delete(key);
  }
}

/**
 * توابع broadcast رو به‌عنوان یک آبجکت واحد بسته‌بندی می‌کنه تا بشه بدون
 * circular import به botRunner پاس داد.
 */
function makeBroadcastFns(io) {
  return {
    broadcastGameState: (ioArg, roomId) => broadcastGameState(ioArg, roomId),
    broadcastRoomState: (ioArg, roomId) => broadcastRoomState(ioArg, roomId),
    emitToRoom: (roomId, event, payload) => {
      const sockets = roomManager.getRoomSockets(roomId);
      for (const sid of sockets) {
        const sio = io.sockets.sockets.get(sid);
        if (sio) sio.emit(event, payload);
      }
    },
  };
}

/**
 * بعد از هر broadcast مهم صدا زده می‌شه تا اگه نوبت بعدی مال یک ربات باشه،
 * خودکار اجرا بشه. خطاهای احتمالی رو فقط لاگ می‌کنه تا کل فلو کرش نکنه.
 */
function triggerBots(io, roomId) {
  scheduleBotTurnsIfNeeded(io, roomId, makeBroadcastFns(io)).catch((err) => {
    console.error(`[BotRunner] خطا در اجرای نوبت ربات برای room ${roomId}:`, err);
  });
}

/**
 * وقتی دیگه هیچ انسانی تو یک روم نمونده (همه‌ی seat ها ربات شدن)، روم رو کامل
 * از Redis پاک می‌کنه تا بازی ربات-به-ربات تا ابد روی سرور اجرا نمونه. هر
 * تایمر disconnect باقی‌مانده برای این روم رو هم لغو می‌کنه. اگه سوکتی هنوز
 * (به‌اشتباه یا به‌خاطر race) به این روم وصل باشه، از room:state خالی مطلع می‌شه.
 */
async function deleteRoomAndStopBots(io, roomId, inviteCode) {
  for (const key of Array.from(disconnectTimers.keys())) {
    if (key.startsWith(`${roomId}:`)) {
      clearTimeout(disconnectTimers.get(key));
      disconnectTimers.delete(key);
    }
  }

  await deleteRoom(roomId, inviteCode);

  const sockets = roomManager.getRoomSockets(roomId);
  for (const sid of sockets) {
    const sio = io.sockets.sockets.get(sid);
    if (sio) {
      sio.emit('room:closed', { reason: 'ALL_PLAYERS_LEFT' });
      sio.leave(roomId);
    }
    roomManager.removeSession(sid);
  }
}

/**
 * Broadcast room state to all sockets in the room
 */
function broadcastRoomState(io, roomId) {
  getRoom(roomId).then((room) => {
    if (!room) return;
    const sockets = roomManager.getRoomSockets(roomId);
    for (const sid of sockets) {
      const session = roomManager.getSession(sid);
      if (!session) continue;
      const sio = io.sockets.sockets.get(sid);
      if (sio) {
        sio.emit('room:state', { room, yourSeat: session.seat });
      }
    }
  });
}

/**
 * Broadcast individual game state to each player (private hands)
 */
function broadcastGameState(io, roomId) {
  getRoom(roomId).then((room) => {
    if (!room || !room.game) return;
    const engine = HokmMatchEngine.fromJSON(room.game);
    const sockets = roomManager.getRoomSockets(roomId);
    for (const sid of sockets) {
      const session = roomManager.getSession(sid);
      if (!session) continue;
      const sio = io.sockets.sockets.get(sid);
      if (sio) {
        sio.emit('game:state', engine.getPlayerView(session.seat));
      }
    }
  });
}

/**
 * Emit error to a specific socket
 */
function emitError(socket, message, code) {
  socket.emit('error', { message, code });
}

/**
 * Main handler — registers all events on a connected socket
 */
function handleSocket(socket, io) {
  const userId = socket.userId;
  const username = socket.username;

  console.log(`[Socket] User connected: ${username} (${userId}) — socket ${socket.id}`);

  // =========================================================================
  // Room Events
  // =========================================================================

  socket.on('room:create', async (data, callback) => {
    try {
      // Check if user is already in a room
      const existing = roomManager.getSession(socket.id);
      if (existing) {
        emitError(socket, 'You are already in a room. Leave first.', 'ALREADY_IN_ROOM');
        if (typeof callback === 'function') callback({ error: 'You are already in a room. Leave first.' });
        return;
      }

      const mode = data?.mode || 'CASUAL';
      const botDifficulty = data?.botDifficulty;
      const room = await roomService.createRoom({
        creatorUserId: userId,
        creatorDisplayName: username,
        mode,
        botDifficulty,
      });

      roomManager.trackSession(socket.id, room.id, 0, userId);
      socket.join(room.id);

      socket.emit('room:state', { room, yourSeat: 0 });

      // Android/iOS clients wait on the ack for createRoom(); without this the
      // suspendCancellableCoroutine on the client hangs forever and the UI
      // never navigates to the room screen.
      if (typeof callback === 'function') callback({ roomId: room.id });

      // اگه mode='AI' بوده، ممکنه همه‌ی صندلی‌ها همون لحظه پر شده باشن ولی
      // بازی هنوز شروع نشده - چیزی برای اجرای ربات نیست تا game:start زده بشه.
    } catch (err) {
      emitError(socket, err.message, 'CREATE_ROOM_FAILED');
      if (typeof callback === 'function') callback({ error: err.message });
    }
  });

  socket.on('room:join', async (data, callback) => {
    try {
      const existing = roomManager.getSession(socket.id);
      if (existing) {
        emitError(socket, 'You are already in a room. Leave first.', 'ALREADY_IN_ROOM');
        if (typeof callback === 'function') callback({ error: 'You are already in a room. Leave first.' });
        return;
      }

      let room;
      if (data?.roomId) {
        room = await roomService.joinRoom({
          roomId: data.roomId,
          userId,
          displayName: username,
        });
      } else if (data?.inviteCode) {
        room = await roomService.joinRoomByInviteCode({
          inviteCode: data.inviteCode,
          userId,
          displayName: username,
        });
      } else {
        emitError(socket, 'Provide roomId or inviteCode', 'INVALID_PARAMS');
        if (typeof callback === 'function') callback({ error: 'Provide roomId or inviteCode' });
        return;
      }

      const seat = room.seats.find((s) => s.userId === userId);
      if (!seat) {
        emitError(socket, 'Could not find your seat in the room', 'JOIN_FAILED');
        if (typeof callback === 'function') callback({ error: 'Could not find your seat in the room' });
        return;
      }

      roomManager.trackSession(socket.id, room.id, seat.seat, userId);
      socket.join(room.id);

      broadcastRoomState(io, room.id);

      if (typeof callback === 'function') callback({ roomId: room.id });
    } catch (err) {
      emitError(socket, err.message, 'JOIN_ROOM_FAILED');
      if (typeof callback === 'function') callback({ error: err.message });
    }
  });

  socket.on('room:leave', async () => {
    try {
      const session = roomManager.getSession(socket.id);
      if (!session) {
        return emitError(socket, 'You are not in any room', 'NOT_IN_ROOM');
      }

      const { roomId, seat } = session;
      clearDisconnectTimer(roomId, seat);

      const room = await getRoom(roomId);

      if (room && room.status === 'IN_PROGRESS') {
        // بازیکن وسط یک بازی در حال اجرا داره صراحتاً خارج می‌شه. برخلاف
        // قطعی ناخواسته (disconnect)، اینجا نیازی به فرصت ۶۰ ثانیه‌ای برای
        // بازگشت نیست - چون این یک تصمیم آگاهانه‌ست. صندلی رو نباید خالی
        // بذاریم (وگرنه اگه نوبتش برسه، بازی برای بقیه برای همیشه گیر
        // می‌کنه)، پس بلافاصله با یک ربات جایگزینش می‌کنیم.
        roomManager.removeSession(socket.id);
        socket.leave(roomId);

        const updatedRoom = await roomService.replaceAbsentPlayerWithBot({
          roomId,
          seat,
          difficulty: roomService.DEFAULT_BOT_DIFFICULTY,
        });

        if (updatedRoom) {
          if (roomService.isRoomAllBots(updatedRoom)) {
            // دیگه هیچ انسانی تو این روم نمونده - بی‌فایده‌ست بازی
            // ربات-به-ربات رو تا ابد روی سرور اجرا نگه داریم.
            await deleteRoomAndStopBots(io, roomId, updatedRoom.inviteCode);
          } else {
            broadcastRoomState(io, roomId);
            triggerBots(io, roomId);
          }
        }
      } else {
        await roomService.leaveRoom({ roomId, userId });
        roomManager.removeSession(socket.id);
        socket.leave(roomId);

        broadcastRoomState(io, roomId);
      }
    } catch (err) {
      emitError(socket, err.message, 'LEAVE_ROOM_FAILED');
    }
  });

  /**
   * میزبان یک صندلی خالی رو با ربات پر می‌کنه (قبل از شروع بازی).
   * data: { seat: number, difficulty?: 'EASY'|'MEDIUM'|'HARD' }
   */
  socket.on('room:add_bot', async (data, callback) => {
    try {
      const session = roomManager.getSession(socket.id);
      if (!session) {
        emitError(socket, 'You are not in any room', 'NOT_IN_ROOM');
        if (typeof callback === 'function') callback({ error: 'You are not in any room' });
        return;
      }

      if (session.seat !== 0) {
        emitError(socket, 'Only the room host can add a bot', 'NOT_HOST');
        if (typeof callback === 'function') callback({ error: 'Only the room host can add a bot' });
        return;
      }

      const { roomId } = session;
      const seat = data?.seat;
      if (typeof seat !== 'number') {
        emitError(socket, 'seat is required', 'INVALID_PARAMS');
        if (typeof callback === 'function') callback({ error: 'seat is required' });
        return;
      }

      const room = await roomService.addBotToSeat({ roomId, seat, difficulty: data?.difficulty });

      broadcastRoomState(io, roomId);

      if (typeof callback === 'function') callback({ roomId: room.id });
    } catch (err) {
      emitError(socket, err.message, 'ADD_BOT_FAILED');
      if (typeof callback === 'function') callback({ error: err.message });
    }
  });

  // =========================================================================
  // Game Events
  // =========================================================================

  socket.on('game:start', async () => {
    try {
      const session = roomManager.getSession(socket.id);
      if (!session) {
        return emitError(socket, 'You are not in any room', 'NOT_IN_ROOM');
      }

      // فقط میزبان اتاق (seat 0) اجازه‌ی شروع بازی رو داره
      if (session.seat !== 0) {
        return emitError(socket, 'Only the room host can start the game', 'NOT_HOST');
      }

      const { roomId } = session;
      const { room, hakemSeat, revealSequence } = await roomService.startGame({ roomId });

      // Broadcast game started event to all players
      const sockets = roomManager.getRoomSockets(roomId);
      for (const sid of sockets) {
        const sio = io.sockets.sockets.get(sid);
        if (sio) {
          sio.emit('game:started', { hakemSeat, revealSequence });
        }
      }

      // Broadcast individual game states (each player sees only their hand)
      broadcastGameState(io, roomId);

      // اگه حاکم یا نفر بعدی ربات باشه، نوبتش رو خودکار اجرا کن
      triggerBots(io, roomId);
    } catch (err) {
      emitError(socket, err.message, 'START_GAME_FAILED');
    }
  });

  socket.on('game:choose_hokm', async (data) => {
    try {
      const session = roomManager.getSession(socket.id);
      if (!session) {
        return emitError(socket, 'You are not in any room', 'NOT_IN_ROOM');
      }

      const { roomId, seat } = session;
      const { suit } = data || {};

      if (!suit) {
        return emitError(socket, 'suit is required', 'INVALID_PARAMS');
      }

      const room = await getRoom(roomId);
      if (!room || !room.game) {
        return emitError(socket, 'No active game in this room', 'NO_GAME');
      }

      const engine = HokmMatchEngine.fromJSON(room.game);

      if (engine.roundEngine.phase !== PHASES.HOKM_SELECTION) {
        return emitError(socket, 'Not in hokm selection phase', 'WRONG_PHASE');
      }

      if (seat !== engine.roundEngine.hakemSeat) {
        return emitError(socket, 'Only the hakem can choose hokm', 'NOT_HAKEM');
      }

      engine.chooseHokm(seat, suit);
      const previousStartedAt = room.game.startedAt;
      room.game = engine.toJSON();
      room.game.startedAt = previousStartedAt; // حفظ زمان شروع match برای محاسبه‌ی duration
      await saveRoom(room);

      // Broadcast hokm chosen
      const sockets = roomManager.getRoomSockets(roomId);
      for (const sid of sockets) {
        const sio = io.sockets.sockets.get(sid);
        if (sio) {
          sio.emit('game:hokm_chosen', { hokmSuit: suit });
        }
      }

      broadcastGameState(io, roomId);

      // نوبت بعد از انتخاب حکم ممکنه مال یک ربات باشه
      triggerBots(io, roomId);
    } catch (err) {
      emitError(socket, err.message, 'CHOOSE_HOKM_FAILED');
    }
  });

  socket.on('game:play_card', async (data) => {
    try {
      const session = roomManager.getSession(socket.id);
      if (!session) {
        return emitError(socket, 'You are not in any room', 'NOT_IN_ROOM');
      }

      const { roomId, seat } = session;
      const { cardId } = data || {};

      if (!cardId) {
        return emitError(socket, 'cardId is required', 'INVALID_PARAMS');
      }

      const room = await getRoom(roomId);
      if (!room || !room.game) {
        return emitError(socket, 'No active game in this room', 'NO_GAME');
      }

      const engine = HokmMatchEngine.fromJSON(room.game);

      if (engine.roundEngine.phase !== PHASES.PLAYING) {
        return emitError(socket, 'Game is not in playing phase', 'WRONG_PHASE');
      }

      if (seat !== engine.roundEngine.turnSeat) {
        return emitError(socket, 'It is not your turn', 'NOT_YOUR_TURN');
      }

      // Find the card in the player's hand
      const hand = engine.roundEngine.hands[seat];
      const card = hand.find((c) => c.id === cardId);
      if (!card) {
        return emitError(socket, 'Card not found in your hand', 'CARD_NOT_IN_HAND');
      }

      // Play the card
      const result = engine.playCard(seat, card);

      // Save updated state (startedAt حفظ می‌شه - برای محاسبه‌ی duration بازی رنک لازمه)
      const previousStartedAt = room.game.startedAt;
      room.game = engine.toJSON();
      room.game.startedAt = previousStartedAt;
      await saveRoom(room);

      const sockets = roomManager.getRoomSockets(roomId);
      const emitToRoom = (event, payload) => {
        for (const sid of sockets) {
          const sio = io.sockets.sockets.get(sid);
          if (sio) sio.emit(event, payload);
        }
      };

      // Broadcast the card play to all
      emitToRoom('game:card_played', { seat, card });

      // اگه دست (trick) کامل شده، قبل از اعلام نتیجه‌اش کمی صبر کن تا کلاینت‌ها
      // فرصت داشته باشن کارت چهارم (آخرین کارت این دست) رو واقعاً روی صفحه ببینن.
      if (result.trickComplete) {
        await wait(CARD_PLAYED_TO_TRICK_RESULT_DELAY_MS);

        const lastTrick = engine.roundEngine.trickHistory[engine.roundEngine.trickHistory.length - 1];
        emitToRoom('game:trick_result', {
          winningSeat: result.trickWinnerSeat,
          winningCard: lastTrick.winningCard,
          tricksWon: result.roundOver ? engine.roundHistory[engine.roundHistory.length - 1].tricksWon : engine.roundEngine.scoreState.tricksWon,
        });

        // یک مکث دیگه قبل از state جدید، تا انیمیشن جمع‌کردن کارت‌های دست
        // (سمت کلاینت) فرصت اجرا شدن داشته باشه قبل از این‌که میز خالی بشه.
        await wait(TRICK_RESULT_TO_STATE_DELAY_MS);
      }

      // If round is over, broadcast round result (نتیجه‌ی همون دوری که الان تموم شد)
      if (result.roundOver) {
        const finishedRoundResult = engine.roundHistory[engine.roundHistory.length - 1];
        emitToRoom('game:round_over', {
          ...finishedRoundResult,
          setsWon: result.setsWon,
          matchOver: result.matchOver,
        });
      }

      // Broadcast updated game state to each player (میز خالی‌شده / دست بعدی)
      broadcastGameState(io, roomId);

      if (result.matchOver) {
        // کل بازی (match) تموم شد - دیگه دور جدیدی شروع نمی‌شه.
        room.status = 'FINISHED';
        await saveRoom(room);

        // اگه بازی RANKED بوده، امتیاز ELO/لیگ بازیکنان انسانی رو به‌روزرسانی
        // کن و نتیجه رو در دیتابیس ثبت کن. این باید قبل از emit باشه تا اگه
        // کلاینت بلافاصله بعد از match_over درخواست رتبه‌ی جدید رو بزنه، آماده باشه.
        let rankResults = null;
        if (room.mode === 'RANKED') {
          try {
            const durationSeconds = room.game?.startedAt
              ? Math.round((Date.now() - new Date(room.game.startedAt).getTime()) / 1000)
              : undefined;

            const applied = await rankService.applyRankedMatchResult({
              roomId,
              seats: room.seats,
              winningTeam: result.matchWinningTeam,
              setsWon: result.setsWon,
              durationSeconds,
            });
            rankResults = applied.playerResults;
          } catch (err) {
            // خطای ثبت رتبه نباید مانع اطلاع بازیکنان از پایان بازی بشه -
            // فقط لاگ می‌کنیم و game:match_over رو بدون rankChanges می‌فرستیم.
            console.error(`[Rank] خطا در ثبت نتیجه‌ی رنک برای room ${roomId}:`, err);
          }
        }

        emitToRoom('game:match_over', {
          winningTeam: result.matchWinningTeam,
          setsWon: result.setsWon,
          rankChanges: rankResults, // null اگه بازی RANKED نبوده یا ثبت رتبه خطا داد
        });
        return;
      }

      if (result.roundOver) {
        // دور تموم شده ولی بازی ادامه داره - بعد از یک مکث کوتاه (وقت دیدن
        // نتیجه‌ی دور)، دور بعدی رو خودکار شروع کن.
        await wait(NEXT_ROUND_DELAY_MS);

        const freshRoom = await getRoom(roomId);
        if (!freshRoom || !freshRoom.game) return;
        const freshEngine = HokmMatchEngine.fromJSON(freshRoom.game);

        // احتیاطی: اگه به هر دلیلی (مثلاً race) دور جدید از قبل شروع شده، دوباره شروع نکن.
        if (freshEngine.roundEngine.phase !== PHASES.ROUND_OVER) {
          triggerBots(io, roomId);
          return;
        }

        const previousStartedAt = freshRoom.game.startedAt;
        const { hakemSeat, revealSequence } = freshEngine.startNextRound();
        freshRoom.game = freshEngine.toJSON();
        freshRoom.game.lastRevealSequence = revealSequence;
        freshRoom.game.startedAt = previousStartedAt; // زمان شروع کل match حفظ می‌شه (نه شروع دور)
        await saveRoom(freshRoom);

        emitToRoom('game:started', { hakemSeat, revealSequence, roundNumber: freshEngine.roundNumber });
        broadcastGameState(io, roomId);

        triggerBots(io, roomId);
        return;
      }

      // نوبت بعدی (اگه دور تموم نشده باشه) ممکنه مال یک ربات باشه
      triggerBots(io, roomId);
    } catch (err) {
      emitError(socket, err.message, 'PLAY_CARD_FAILED');
    }
  });

  // =========================================================================
  // Reconnect support
  // =========================================================================

  socket.on('room:reconnect', async (data) => {
    try {
      const { roomId } = data || {};
      if (!roomId) {
        return emitError(socket, 'roomId is required', 'INVALID_PARAMS');
      }

      // Verify user has a seat in this room
      const room = await getRoom(roomId);
      if (!room) {
        return emitError(socket, 'Room not found', 'ROOM_NOT_FOUND');
      }

      const seat = room.seats.find((s) => s.userId === userId);
      if (!seat) {
        return emitError(socket, 'You have no seat in this room', 'NO_SEAT');
      }

      // بازیکن قبل از تموم شدن تایمر برگشته - جلوی جایگزینی با ربات رو بگیر
      clearDisconnectTimer(roomId, seat.seat);

      roomManager.trackSession(socket.id, roomId, seat.seat, userId);
      socket.join(roomId);

      // Send current room state
      socket.emit('room:state', { room, yourSeat: seat.seat });

      // If game is in progress, send game state too
      if (room.game) {
        const engine = HokmMatchEngine.fromJSON(room.game);
        socket.emit('game:state', engine.getPlayerView(seat.seat));
      }

      // Notify others
      broadcastRoomState(io, roomId);
    } catch (err) {
      emitError(socket, err.message, 'RECONNECT_FAILED');
    }
  });

  // =========================================================================
  // Disconnect handling
  // =========================================================================

  socket.on('disconnect', (reason) => {
    const session = roomManager.removeSession(socket.id);
    if (session) {
      const { roomId, seat } = session;
      console.log(`[Socket] Player ${userId} disconnected from room ${roomId} (${reason})`);
      broadcastRoomState(io, roomId);

      // اگه بازی در حال اجراست، یک تایمر ۶۰ ثانیه‌ای برای بازگشت بازیکن شروع کن؛
      // اگه برنگشت (room:reconnect صدا زده نشد)، صندلی‌اش با ربات پر می‌شه تا
      // بازی برای بقیه‌ی بازیکنان معطل نمونه.
      getRoom(roomId).then((room) => {
        if (!room || room.status !== 'IN_PROGRESS') return;

        clearDisconnectTimer(roomId, seat);
        const key = disconnectTimerKey(roomId, seat);
        const handle = setTimeout(async () => {
          disconnectTimers.delete(key);
          try {
            // اگه بازیکن در همین فاصله از یک socket دیگه وصل شده باشه، دیگه کاری لازم نیست
            if (roomManager.isUserInRoom(userId, roomId)) return;

            const updatedRoom = await roomService.replaceAbsentPlayerWithBot({
              roomId,
              seat,
              difficulty: roomService.DEFAULT_BOT_DIFFICULTY,
            });

            if (updatedRoom) {
              if (roomService.isRoomAllBots(updatedRoom)) {
                // دیگه هیچ انسانی تو این روم نمونده - بی‌فایده‌ست بازی
                // ربات-به-ربات رو تا ابد روی سرور اجرا نگه داریم.
                await deleteRoomAndStopBots(io, roomId, updatedRoom.inviteCode);
              } else {
                broadcastRoomState(io, roomId);
                triggerBots(io, roomId);
              }
            }
          } catch (err) {
            console.error(`[Socket] خطا در جایگزینی بازیکن غایب با ربات (room ${roomId}, seat ${seat}):`, err);
          }
        }, RECONNECT_TIMEOUT_MS);

        disconnectTimers.set(key, handle);
      });
    } else {
      console.log(`[Socket] User disconnected: ${username} (${reason})`);
    }
  });
}

module.exports = handleSocket;