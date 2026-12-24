const { existsSync } = require('node:fs');
const path = require('node:path');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const { originAllowed } = require('./config/origins');
const eventRoutes = require('./routes/eventRoutes');
const authRoutes = require('./routes/authRoutes');
const eventPrepRoutes = require('./routes/eventPrepRoutes');
const groupRoutes = require('./routes/groupRoutes');
const adminRoutes = require('./routes/adminRoutes');

function createApp({ origins, frontendDir, proxyHops, revision }) {
  const app = express();
  app.disable('x-powered-by');
  if (proxyHops) {
    const hops = Number(proxyHops);
    if (!Number.isSafeInteger(hops) || hops < 1) throw new Error('TRUST_PROXY_HOPS must be a positive integer');
    app.set('trust proxy', hops);
  }

  app.use('/api', (req, res, next) => {
    res.vary('Origin');
    if (!originAllowed(origins, req.headers.origin)) return res.status(403).json({ message: 'Origin not allowed' });
    return next();
  }, cors({ origin: (origin, done) => done(null, Boolean(origin) && origins.has(origin)) }), express.json({ limit: '128kb' }));

  app.get('/api/health', (req, res) => {
    const ok = mongoose.connection.readyState === 1;
    res.set('Cache-Control', 'no-store');
    res.status(ok ? 200 : 503).json({
      ok, mongo: ok ? 'connected' : 'disconnected',
      ...(/^[a-f0-9]{40}$/i.test(revision || '') ? { revision } : {}),
    });
  });

  app.use('/api/events', eventRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/event-prep', eventPrepRoutes);
  app.use('/api/groups', groupRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', (req, res) => res.status(404).json({ message: 'API route not found' }));

  if (frontendDir) {
    const index = path.join(frontendDir, 'index.html');
    if (!existsSync(index)) throw new Error('Frontend build is missing. Run npm run build before starting with SERVE_FRONTEND=true.');
    app.use('/static', express.static(path.join(frontendDir, 'static'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(frontendDir, { index: false, redirect: false }));
    app.get('/{*route}', (req, res, next) => {
      if (req.path.startsWith('/socket.io') || path.extname(req.path) || !req.accepts('html')) return next();
      res.set('Cache-Control', 'no-cache');
      return res.sendFile(index);
    });
  } else {
    app.get('/', (req, res) => res.json({ message: 'Community Event Platform API is running' }));
  }

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.type === 'entity.too.large' ? 413 : error.type === 'entity.parse.failed' ? 400 : 500;
    const message = { 413: 'Request body is too large', 400: 'Invalid JSON body', 500: 'Request failed' };
    if (status === 500) console.error('Request failed:', error.name);
    return res.status(status).json({ message: message[status] });
  });
  return app;
}

module.exports = createApp;
