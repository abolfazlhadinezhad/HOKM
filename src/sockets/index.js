const { Server } = require('socket.io');
const authMiddleware = require('./authMiddleware');
const handleSocket = require('./socketHandler');

function setupSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: '*',
    },
  });

  // JWT authentication on every connection
  io.use(authMiddleware);

  // Route all events through socketHandler
  io.on('connection', (socket) => handleSocket(socket, io));

  // حلقه‌ی دوره‌ای matchmaking (هر چند ثانیه صف‌های CASUAL/RANKED رو چک می‌کنه
  // و در صورت پر شدن، بازیکنان رو خودکار وارد یک room جدید می‌کنه).
  handleSocket.startMatchmakingLoop(io);

  return io;
}

module.exports = setupSocket;