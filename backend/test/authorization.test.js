const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { after, before, test } = require('node:test');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { JWT_SECRET } = require('../config/env');
const Event = require('../models/Event');
const User = require('../models/User');
const eventRoutes = require('../routes/eventRoutes');

const testDatabase = `meetsphere_test_${randomUUID().replaceAll('-', '')}`;
let mongo, server, base, owner, otherOrganizer, attendee, admin, event;

before(async () => {
  if (!process.env.TEST_MONGO_URI) mongo = await MongoMemoryServer.create();
  await mongoose.connect(process.env.TEST_MONGO_URI || mongo.getUri(), { dbName: testDatabase });
  [owner, otherOrganizer, attendee, admin] = await User.create(
    ['core', 'core', 'participant', 'admin'].map((role, index) => ({
      name: `User ${index}`, email: `user${index}@example.test`, password: 'unused fixture', role,
    }))
  );
  event = await Event.create({
    title: 'Campus workshop', description: 'A test event', category: 'Workshop',
    location: 'Campus', date: new Date('2030-05-01'), createdBy: owner._id, participants: [attendee._id],
  });

  const app = express();
  app.use(express.json());
  app.use('/api/events', eventRoutes);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (mongoose.connection.name === testDatabase) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await mongo?.stop();
});

const token = (user) => jwt.sign({ id: String(user._id) }, JWT_SECRET, { expiresIn: '5m' });

function request(path, { user, method = 'GET', body } = {}) {
  const headers = {};
  if (user) headers.Authorization = `Bearer ${token(user)}`;
  if (body) headers['Content-Type'] = 'application/json';
  return fetch(`${base}${path}`, { method, headers, body: JSON.stringify(body) });
}

test('public event responses expose a count and omit the roster', async () => {
  for (const path of ['/api/events', `/api/events/${event.id}`, '/api/events/joined-events']) {
    const response = await request(path, { user: path.endsWith('joined-events') ? attendee : undefined });
    assert.equal(response.status, 200);
    const data = await response.json();
    const entry = Array.isArray(data) ? data[0] : data;
    assert.equal(entry.participantCount, 1);
    assert.equal(Object.hasOwn(entry, 'participants'), false);
    assert.equal(JSON.stringify(entry).includes('@example.test'), false);
  }
});

test('only the organizer and admins can view or modify the event roster', async () => {
  const path = `/api/events/${event.id}`;
  assert.equal((await request(`${path}/roster`)).status, 401);
  for (const user of [otherOrganizer, attendee]) {
    assert.equal((await request(`${path}/roster`, { user })).status, 403);
    assert.equal((await request(path, { user, method: 'PUT', body: { title: 'Renamed' } })).status, 403);
    assert.equal((await request(`${path}/participants/${attendee.id}`, { user, method: 'DELETE' })).status, 403);
    assert.equal((await request(path, { user, method: 'DELETE' })).status, 403);
  }
  const roster = await request(`${path}/roster`, { user: owner });
  assert.equal(roster.status, 200);
  assert.equal((await roster.json())[0].email, attendee.email);
  assert.equal((await request(`${path}/roster`, { user: admin })).status, 200);
  assert.equal((await request(path, { user: admin, method: 'PUT', body: { title: 'Updated workshop' } })).status, 200);
  assert.equal((await request('/api/events/invalid', { user: owner })).status, 400);
});
