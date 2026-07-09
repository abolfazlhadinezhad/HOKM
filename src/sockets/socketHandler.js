// Core socket event handlers — maps Socket.IO events to room/game operations
// This is a thin adapter layer: all game logic lives in src/game/hokm/,
// all room state lives in Redis via room.service.js.

const roomService = require('../services/room.service');
const { saveRoom, getRoom } = require('../services/gameState.repository');
const { HokmRoundEngine, PHASES, PLAYERS_COUNT } = require('../game/hokm');
const roomManager = require('./roomManager');

const RECONNECT_TIMEOUT_MS = 60 * 1000; // 60 seconds to reconnect before seat is freed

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
    const engine = HokmRoundEngine.fromJSON(room.game);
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
      const room = await roomService.createRoom({
        creatorUserId: userId,
        creatorDisplayName: username,
        mode,
      });

      roomManager.trackSession(socket.id, room.id, 0, userId);
      socket.join(room.id);

      socket.emit('room:state', { room, yourSeat: 0 });

      // Android/iOS clients wait on the ack for createRoom(); without this the
      // suspendCancellableCoroutine on the client hangs forever and the UI
      // never navigates to the room screen.
      if (typeof callback === 'function') callback({ roomId: room.id });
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

      const { roomId } = session;
      await roomService.leaveRoom({ roomId, userId });
      roomManager.removeSession(socket.id);
      socket.leave(roomId);

      broadcastRoomState(io, roomId);
    } catch (err) {
      emitError(socket, err.message, 'LEAVE_ROOM_FAILED');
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

      const engine = HokmRoundEngine.fromJSON(room.game);

      if (engine.phase !== PHASES.HOKM_SELECTION) {
        return emitError(socket, 'Not in hokm selection phase', 'WRONG_PHASE');
      }

      if (seat !== engine.hakemSeat) {
        return emitError(socket, 'Only the hakem can choose hokm', 'NOT_HAKEM');
      }

      engine.chooseHokm(seat, suit);
      room.game = engine.toJSON();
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

      const engine = HokmRoundEngine.fromJSON(room.game);

      if (engine.phase !== PHASES.PLAYING) {
        return emitError(socket, 'Game is not in playing phase', 'WRONG_PHASE');
      }

      if (seat !== engine.turnSeat) {
        return emitError(socket, 'It is not your turn', 'NOT_YOUR_TURN');
      }

      // Find the card in the player's hand
      const hand = engine.hands[seat];
      const card = hand.find((c) => c.id === cardId);
      if (!card) {
        return emitError(socket, 'Card not found in your hand', 'CARD_NOT_IN_HAND');
      }

      // Play the card
      const result = engine.playCard(seat, card);

      // Save updated state
      room.game = engine.toJSON();
      await saveRoom(room);

      // Broadcast the card play to all
      const sockets = roomManager.getRoomSockets(roomId);
      for (const sid of sockets) {
        const sio = io.sockets.sockets.get(sid);
        if (sio) {
          sio.emit('game:card_played', { seat, card });
        }
      }

      // If trick is complete, broadcast trick result
      if (result.trickComplete) {
        const lastTrick = engine.trickHistory[engine.trickHistory.length - 1];
        for (const sid of sockets) {
          const sio = io.sockets.sockets.get(sid);
          if (sio) {
            sio.emit('game:trick_result', {
              winningSeat: result.trickWinnerSeat,
              winningCard: lastTrick.winningCard,
              tricksWon: engine.scoreState.tricksWon,
            });
          }
        }
      }

      // If round is over, broadcast round result
      if (result.roundOver) {
        for (const sid of sockets) {
          const sio = io.sockets.sockets.get(sid);
          if (sio) {
            sio.emit('game:round_over', engine.roundResult);
          }
        }
      }

      // Broadcast updated game state to each player
      broadcastGameState(io, roomId);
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

      roomManager.trackSession(socket.id, roomId, seat.seat, userId);
      socket.join(roomId);

      // Send current room state
      socket.emit('room:state', { room, yourSeat: seat.seat });

      // If game is in progress, send game state too
      if (room.game) {
        const engine = HokmRoundEngine.fromJSON(room.game);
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
      console.log(`[Socket] Player ${userId} disconnected from room ${session.roomId} (${reason})`);
      broadcastRoomState(io, session.roomId);
    } else {
      console.log(`[Socket] User disconnected: ${username} (${reason})`);
    }
  });
}

module.exports = handleSocket;