// In-memory tracker for active socket sessions
// Maps socketId ↔ roomId ↔ seat ↔ userId
// Not persisted to Redis — rebuilt from room state on server restart

// socketId → { roomId, seat, userId }
const sessions = new Map();

// roomId → Set<socketId>
const roomSockets = new Map();

function trackSession(socketId, roomId, seat, userId) {
  sessions.set(socketId, { roomId, seat, userId });

  if (!roomSockets.has(roomId)) {
    roomSockets.set(roomId, new Set());
  }
  roomSockets.get(roomId).add(socketId);
}

function removeSession(socketId) {
  const session = sessions.get(socketId);
  if (!session) return null;

  sessions.delete(socketId);

  const sockets = roomSockets.get(session.roomId);
  if (sockets) {
    sockets.delete(socketId);
    if (sockets.size === 0) {
      roomSockets.delete(session.roomId);
    }
  }

  return session;
}

function getSession(socketId) {
  return sessions.get(socketId) || null;
}

function getRoomSockets(roomId) {
  return roomSockets.get(roomId) || new Set();
}

function isUserInRoom(userId, roomId) {
  const sockets = roomSockets.get(roomId);
  if (!sockets) return false;
  for (const sid of sockets) {
    const s = sessions.get(sid);
    if (s && s.userId === userId) return true;
  }
  return false;
}

function getSocketByUser(userId, roomId) {
  const sockets = roomSockets.get(roomId);
  if (!sockets) return null;
  for (const sid of sockets) {
    const s = sessions.get(sid);
    if (s && s.userId === userId) return sid;
  }
  return null;
}

module.exports = {
  trackSession,
  removeSession,
  getSession,
  getRoomSockets,
  isUserInRoom,
  getSocketByUser,
};
