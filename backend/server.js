const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
require('./config/env');
const connectDB = require('./config/db');
const eventRoutes = require('./routes/eventRoutes');
const authRoutes = require('./routes/authRoutes');
const eventPrepRoutes = require('./routes/eventPrepRoutes');
const groupRoutes = require('./routes/groupRoutes');
const adminRoutes = require('./routes/adminRoutes');
const attachChatSocket = require('./sockets/chatSocket');
const { setIo } = require('./utils/socketHub');

connectDB();

const app = express();
if (process.env.TRUST_PROXY_HOPS) {
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS);
  if (!Number.isSafeInteger(proxyHops) || proxyHops < 1) {
    throw new Error('TRUST_PROXY_HOPS must be a positive integer');
  }
  app.set('trust proxy', proxyHops);
}

// We'll create the HTTP server and Socket.IO instance inside startServer
// so each listen attempt uses a fresh server and avoids double-listen errors.


app.use(cors());
app.use((req, res, next) => {
  console.log(`[HTTP] ${req.method} ${req.url}`);
  next();
});
app.use(express.json({ limit: '128kb' }));

app.get('/', (req, res) => {
  res.json({ message: 'Community Event Platform API is running' });
});

app.get('/api/health', (req, res) => {
  const mongoReady = require('mongoose').connection.readyState === 1;
  res.status(mongoReady ? 200 : 503).json({
    ok: mongoReady,
    mongo: mongoReady ? 'connected' : 'disconnected',
  });
});

app.use('/api/events', eventRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/event-prep', eventPrepRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/admin', adminRoutes);

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.type === 'entity.too.large' ? 413 : error.type === 'entity.parse.failed' ? 400 : 500;
  const message = { 413: 'Request body is too large', 400: 'Invalid JSON body', 500: 'Request failed' };
  if (status === 500) console.error('Request failed:', error.name);
  return res.status(status).json({ message: message[status] });
});

const PORT = parseInt(process.env.PORT, 10) || 5000;

function startServer(port, attempts = 10) {
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

  setIo(io);
  attachChatSocket(io);

  server.listen(port);

  server.on('listening', () => {
    console.log(`Server running on port ${port}`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${port} is already in use. Trying port ${port + 1}...`);
      // close current server and try next port
      try {
        server.close(() => {
          if (attempts > 0) {
            startServer(port + 1, attempts - 1);
          } else {
            console.error('No available ports found after multiple attempts. Exiting.');
            process.exit(1);
          }
        });
      } catch (closeErr) {
        if (attempts > 0) {
          startServer(port + 1, attempts - 1);
        } else {
          console.error('No available ports found after multiple attempts. Exiting.');
          process.exit(1);
        }
      }
    } else {
      console.error(err);
      process.exit(1);
    }
  });
}

startServer(PORT);
