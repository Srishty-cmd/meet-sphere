const http = require('node:http');
const { once } = require('node:events');
const path = require('node:path');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
require('./config/env');
const { frontendOrigins, originAllowed } = require('./config/origins');
const createApp = require('./app');
const connectDB = require('./config/db');
const attachChatSocket = require('./sockets/chatSocket');
const { setIo } = require('./utils/socketHub');

async function start() {
  const port = Number(process.env.PORT || 5000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid TCP port');
  const origins = frontendOrigins();
  const frontendDir = process.env.SERVE_FRONTEND === 'true' ? path.join(__dirname, '../frontend/build') : undefined;
  if (frontendDir && !origins.size) throw new Error('Set FRONTEND_ORIGINS when serving the frontend outside Render');
  const app = createApp({ origins, frontendDir, proxyHops: process.env.TRUST_PROXY_HOPS, revision: process.env.RENDER_GIT_COMMIT });
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: (origin, done) => done(null, Boolean(origin) && origins.has(origin)), methods: ['GET', 'POST'] },
    // CORS headers alone do not gate a WebSocket handshake.
    allowRequest: (req, done) => done(null, originAllowed(origins, req.headers.origin)),
  });
  setIo(io);
  attachChatSocket(io);

  await connectDB();
  const scan = () => require('./utils/activity').remind().catch(err => console.error('Reminder check failed', err.message));
  scan();
  const reminderTimer = setInterval(scan, 60000);
  reminderTimer.unref();
  server.listen(port, process.env.BIND_HOST || '0.0.0.0');
  await once(server, 'listening');
  console.log(`Server running on port ${port}`);

  const shutdown = async () => {
    const deadline = setTimeout(() => process.exit(1), 10000).unref();
    try {
      clearInterval(reminderTimer);
      await io.close();
      await mongoose.disconnect();
      process.exit(0);
    } finally {
      clearTimeout(deadline);
    }
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

start().catch(async (error) => {
  console.error('API startup failed:', error.message);
  await mongoose.disconnect();
  process.exit(1);
});
