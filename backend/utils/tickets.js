const { createHmac, timingSafeEqual } = require('node:crypto');
const mongoose = require('mongoose');
const { JWT_SECRET } = require('../config/env');

// A ticket proves that a person held a registration for one event. It is
// signed, so it cannot be forged, but it is re-checked against the live roster
// at scan time so a removed attendee's old ticket stops working.
const sign = (payload) => createHmac('sha256', JWT_SECRET).update(`ticket:${payload}`).digest('base64url');

function issueTicket(eventId, userId) {
  const payload = `${eventId}.${userId}`;
  return `${payload}.${sign(payload)}`;
}

function readTicket(token) {
  if (typeof token !== 'string' || token.length > 200) return null;
  const parts = token.trim().split('.');
  if (parts.length !== 3) return null;
  const [eventId, userId, signature] = parts;
  if (!mongoose.isObjectIdOrHexString(eventId) || !mongoose.isObjectIdOrHexString(userId)) return null;
  const expected = Buffer.from(sign(`${eventId}.${userId}`));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return { eventId, userId };
}

module.exports = { issueTicket, readTicket };
