const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { mkdtemp, rm, readdir } = require('node:fs/promises');
const { createServer } = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const smokeDeploy = require('./smokeDeploy');
const User = require('../models/User');
const Group = require('../models/Group');

async function availablePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

async function main() {
  if (!process.env.TEST_MONGO_URI) throw new Error('Set TEST_MONGO_URI to a test MongoDB server');
  const credentials = new URL(process.env.TEST_MONGO_URI);
  const dbName = `meetsphere_smoke_${randomUUID().replaceAll('-', '')}`;
  const secret = randomBytes(32).toString('hex');
  const port = await availablePort();
  const url = `http://127.0.0.1:${port}`;
  const uploadDir = await mkdtemp(path.join(os.tmpdir(), 'meetsphere-smoke-'));
  credentials.pathname = `/${dbName}`;
  const env = {
    ...process.env, NODE_ENV: 'production', MONGO_URI: credentials.href, JWT_SECRET: secret,
    GEMINI_API_KEY: '', PORT: String(port), BIND_HOST: '127.0.0.1', SERVE_FRONTEND: 'true',
    FRONTEND_ORIGINS: url, RENDER_EXTERNAL_URL: '', TRUST_PROXY_HOPS: '',
    GROUP_UPLOAD_STORAGE: 'gridfs', GROUP_UPLOAD_DIR: uploadDir,
  };
  let child;

  async function stopApi() {
    if (!child || child.exitCode !== null || child.signalCode) return;
    const exited = once(child, 'exit');
    child.kill();
    await Promise.race([exited, delay(12000, null, { ref: false }).then(() => { throw new Error('Smoke API did not stop'); })]);
  }

  async function startApi() {
    child = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), env, stdio: ['ignore', 'inherit', 'inherit'] });
    await once(child, 'spawn');
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline && child.exitCode === null && !child.signalCode) {
      const response = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(1000) }).catch(() => null);
      if (response?.ok) return;
      await delay(200);
    }
    throw new Error('Smoke API did not become ready');
  }

  try {
    await mongoose.connect(credentials.href, { serverSelectionTimeoutMS: 5000 });
    const owner = await User.create({ email: 'smoke@example.test', name: 'Smoke test organizer', role: 'core', password: 'unused' });
    const group = await Group.create({ name: 'Smoke test group', createdBy: owner._id, members: [owner._id] });
    const token = jwt.sign({ id: owner.id }, secret, { expiresIn: '5m' });
    const auth = { Authorization: `Bearer ${token}`, Origin: url };

    await startApi();
    await smokeDeploy(url);
    const messages = `${url}/api/groups/${group.id}/messages`;
    const contents = '%PDF-1.4\nSmoke test attachment\n%%EOF\n';
    const form = new FormData();
    form.set('file', new Blob([contents], { type: 'application/pdf' }), 'smoke.pdf');
    const uploaded = await fetch(`${messages}/upload`, { method: 'POST', headers: auth, body: form, signal: AbortSignal.timeout(5000) });
    assert.equal(uploaded.status, 201);
    const message = await uploaded.json();
    assert.deepEqual(await readdir(uploadDir), []);

    await stopApi();
    await startApi();
    const response = await fetch(`${messages}/${message._id}/attachment`, { headers: auth, signal: AbortSignal.timeout(5000) });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), contents);
    console.log('Production smoke passed, including authenticated attachment download after an API restart.');
  } finally {
    await stopApi();
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    await rm(uploadDir, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(`Production smoke failed: ${error.message}`); process.exitCode = 1; });
