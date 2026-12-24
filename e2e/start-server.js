// Starts the production build against an isolated database for Playwright.
// Requires TEST_MONGO_URI and a built frontend (npm run build).
const path = require('node:path');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { E2E_DB, PASSWORD, USERS } = require('./constants');

async function seed(uri) {
  await mongoose.connect(uri);
  await mongoose.connection.dropDatabase();
  const User = require('../backend/models/User');
  const hashed = await bcrypt.hash(PASSWORD, 10);
  await User.create(Object.values(USERS).map(user => ({ ...user, password: hashed })));
  await mongoose.disconnect();
}

async function main() {
  if (!process.env.TEST_MONGO_URI) throw new Error('Set TEST_MONGO_URI to a test MongoDB server');
  const url = new URL(process.env.TEST_MONGO_URI);
  url.pathname = `/${E2E_DB}`;
  await seed(url.href);
  Object.assign(process.env, {
    NODE_ENV: 'production', MONGO_URI: url.href, JWT_SECRET: 'e2e-secret-not-for-production',
    GEMINI_API_KEY: '', PORT: process.env.E2E_PORT || '5077', BIND_HOST: '127.0.0.1', SERVE_FRONTEND: 'true',
    FRONTEND_ORIGINS: `http://127.0.0.1:${process.env.E2E_PORT || '5077'}`,
  });
  process.chdir(path.resolve(__dirname, '../backend'));
  require('../backend/server.js');
}

main().catch(error => { console.error(error); process.exit(1); });
