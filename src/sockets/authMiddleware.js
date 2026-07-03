// Socket.IO middleware for JWT authentication
// Clients must send token in auth query: io('http://localhost:3000', { auth: { token: '...' } })

const { verifyAccessToken } = require('../services/token.service');

function authMiddleware(socket, next) {
  const token = socket.handshake.auth?.token || socket.handshake.query?.token;

  if (!token) {
    return next(new Error('Authentication required: no token provided'));
  }

  try {
    const payload = verifyAccessToken(token);
    socket.userId = payload.sub;
    socket.username = payload.username;
    next();
  } catch (err) {
    next(new Error('Authentication failed: invalid or expired token'));
  }
}

module.exports = authMiddleware;
