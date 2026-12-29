const { spawn } = require('node:child_process');
const { randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { existsSync } = require('node:fs');
const { mkdtemp, rm } = require('node:fs/promises');
const { createServer } = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const User = require('../models/User');
const Event = require('../models/Event');
const EventPrep = require('../models/EventPrep');
const Group = require('../models/Group');
const Message = require('../models/Message');

const backendDir = path.resolve(__dirname, '..');

async function seedDemo() {
  const localFile = path.join(backendDir, '.env.demo.local');
  const local = existsSync(localFile) ? require('dotenv').parse(await require('node:fs/promises').readFile(localFile)) : {};
  const accounts = [
    { name: 'Asha Rao', email: 'organizer@example.test', role: 'core' },
    { name: 'Dev Shah', email: 'attendee@example.test', role: 'participant' },
    { name: 'Mira Sen', email: 'volunteer@example.test', role: 'volunteer' },
    { name: 'Rahul Sen', email: 'rahul@example.test', role: 'core', key: 'CORE_RAHUL' },
    { name: 'Priya Das', email: 'priya@example.test', role: 'core', key: 'CORE_PRIYA' },
    { name: 'Demo Admin', email: 'admin@example.test', role: 'admin' },
  ];
  const credentials = accounts.map(account => {
    const key = 'DEMO_' + (account.key || account.role.toUpperCase()) + '_PASSWORD';
    const configured = process.env[key] || process.env.DEMO_PASSWORD || local[key];
    const password = configured || 'Demo-' + randomBytes(12).toString('base64url');
    if (Buffer.byteLength(password) < 8 || Buffer.byteLength(password) > 72) throw new Error(key + ' must be 8 to 72 bytes.');
    return { ...account, password, hint: configured ? 'configured password' : password };
  });
  const [organizer, , volunteer] = await User.create(await Promise.all(credentials.map(async ({ hint, ...account }) => ({
    ...account, password: await bcrypt.hash(account.password, 10),
  }))));

  const date = new Date();
  date.setDate(date.getDate() + 14);
  date.setHours(14, 0, 0, 0);
  const event = await Event.create({
    title: 'Campus Tech Talk', category: 'Technology', location: 'Innovation Lab · Room 204',
    description: 'A student-led evening on building a first open-source contribution. Bring a laptop and one question for the speakers.',
    date, createdBy: organizer._id, participants: [organizer._id, volunteer._id],
  });
  await EventPrep.create({
    title: 'Campus Tech Talk run of show', createdBy: organizer._id, linkedEvent: event._id,
    details: 'Two student speakers, 30 attendees, and a 90-minute room booking.',
    blueprint: '## Run of show\n• 14:00 — Welcome and laptop setup\n• 14:15 — First contribution walkthrough\n• 14:45 — Guided practice\n• 15:15 — Questions and next steps\n\n## Checklist\n• Test the projector and Wi-Fi\n• Assign a check-in volunteer\n• Share the starter repository with attendees',
  });
  const group = await Group.create({
    name: 'Tech Talk planning', description: 'Coordinate the speaker setup, check-in, and day-of questions.',
    createdBy: organizer._id, members: [organizer._id, volunteer._id],
  });
  await Message.create([
    { groupId: group._id, sender: organizer._id, text: 'The room is booked. Please check the saved Event Prep before the rehearsal.' },
    { groupId: group._id, sender: volunteer._id, text: 'I’ll handle check-in and bring the printed agenda.' },
  ]);
  return credentials;
}

async function main() {
  if (!existsSync(path.resolve(backendDir, '../frontend/build/index.html'))) throw new Error('Run npm run build first.');
  const port = Number(process.env.DEMO_PORT || 5055);
  const mongoPort = Number(process.env.DEMO_MONGO_PORT || 27017);
  if (![port, mongoPort].every(value => Number.isInteger(value) && value > 0 && value < 65536)) {
    throw new Error('DEMO_PORT and DEMO_MONGO_PORT must be valid TCP ports.');
  }

  const url = `http://127.0.0.1:${port}`;
  const probePort = createServer().listen(port, '127.0.0.1');
  await once(probePort, 'listening');
  await new Promise(resolve => probePort.close(resolve));
  const dbName = `meetsphere_demo_${randomUUID().replaceAll('-', '')}`;
  const mongoUri = `mongodb://127.0.0.1:${mongoPort}/${dbName}`;
  const uploadDir = await mkdtemp(path.join(os.tmpdir(), 'meetsphere-demo-'));
  let child;
  let resolveStop;
  const stop = new Promise(resolve => { resolveStop = resolve; });
  process.once('SIGINT', resolveStop);
  process.once('SIGTERM', resolveStop);

  try {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    const users = await seedDemo();
    const env = {
      ...process.env, NODE_ENV: 'production', MONGO_URI: mongoUri, JWT_SECRET: randomBytes(32).toString('hex'),
      GEMINI_API_KEY: '', PORT: String(port), BIND_HOST: '127.0.0.1', SERVE_FRONTEND: 'true', FRONTEND_ORIGINS: url,
      RENDER_EXTERNAL_URL: '', TRUST_PROXY_HOPS: '', GROUP_UPLOAD_STORAGE: 'gridfs', GROUP_UPLOAD_DIR: uploadDir,
    };
    child = spawn(process.execPath, ['server.js'], { cwd: backendDir, env, stdio: ['ignore', 'inherit', 'inherit'] });
    const exited = once(child, 'exit');
    // Observe the exit immediately so a spawn failure is handled even during the readiness probe.
    void exited.catch(() => {});
    const ready = (async () => {
      const deadline = Date.now() + 12000;
      while (Date.now() < deadline) {
        const health = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(1000) }).catch(() => null);
        if (health?.ok) return true;
        await delay(200, null, { ref: false });
      }
      throw new Error('The local demo did not become ready. Check the output and whether the port is free.');
    })();
    const result = await Promise.race([ready, exited, stop]);
    if (Array.isArray(result)) throw new Error(`Demo API exited with status ${result[0]} before startup.`);
    if (!result) return;

    console.log(`\nOpen ${url}/login`);
    for (const user of users) console.log(user.role + ': ' + user.email + ' / ' + user.hint);
    console.log('Press Ctrl+C to stop the demo and remove this session’s test data.');
    const ended = await Promise.race([exited, stop]);
    if (Array.isArray(ended) && ended[0] !== 0) throw new Error(`Demo API exited with status ${ended[0]}.`);
  } finally {
    if (child?.pid && child.exitCode === null && !child.signalCode) {
      const stopped = once(child, 'exit');
      child.kill();
      await stopped;
    }
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    await rm(uploadDir, { recursive: true, force: true });
    process.removeListener('SIGINT', resolveStop);
    process.removeListener('SIGTERM', resolveStop);
  }
}

main().catch(error => { console.error(`Local demo failed: ${error.message}`); process.exitCode = 1; });
