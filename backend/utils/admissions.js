const { setTimeout: pause } = require('node:timers/promises');
const User = require('../models/User');
const Event = require('../models/Event');
const { notifyTeam } = require('./socketHub');
const { endOf, overlaps } = require('./eventTime');

// Serialise a person's schedule changes even when two API processes share MongoDB.
// A short lease expires on process failure. The event update claims membership and capacity together.
async function withSchedule(userId, run) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const expiry = new Date(Date.now() + 30000);
    const user = await User.findOneAndUpdate({ _id: userId, $or: [
      { scheduleLease: null }, { scheduleLease: { $lte: new Date() } },
    ] }, { $set: { scheduleLease: expiry } }, { returnDocument: 'after' }).select('role +participantEvent +suspended');
    if (!user) {
      if (!await User.exists({ _id: userId })) return false;
      await pause(25 + Math.random() * 50);
      continue;
    }
    try { return await run(user); }
    finally { await User.updateOne({ _id: userId, scheduleLease: expiry }, { $unset: { scheduleLease: 1 } }); }
  }
  throw new Error('Schedule busy');
}

async function claim(event, userId, promoting = false) {
  return withSchedule(userId, async user => {
    if (user.suspended || user.role !== 'participant') return false;
    const current = await Event.findById(event._id);
    if (!current || current.cancelledAt || current.archivedAt || endOf(current) <= new Date()) return false;
    if (promoting && !current.waitlist[0]?.equals(userId)) return 'changed';
    if (current.participants.some(id => id.equals(userId)) || current._id.equals(user.participantEvent)) {
      if (promoting) await Event.updateOne({ _id: current._id }, { $pull: { waitlist: userId } });
      return 'registered';
    }
    const registered = await Event.find({ cancelledAt: null, $or: [
      { participants: userId }, { _id: user.participantEvent || null },
    ], date: { $lt: endOf(current) } }).select('date durationMinutes');
    if (registered.some(other => overlaps(other, current))) return false;

    const filter = { _id: current._id, cancelledAt: null, archivedAt: null, participants: { $ne: userId }, date: current.date,
      durationMinutes: current.durationMinutes ?? null, capacity: current.capacity };
    if (promoting) filter['waitlist.0'] = userId;
    const update = { $addToSet: { participants: userId }, $pull: { waitlist: userId } };
    // Count successful admissions once, including promotions, without storing user identities.
    update.$inc = { ['bookingDays.' + new Date().toISOString().slice(0, 10)]: 1 };
    if (current.capacity != null) {
      filter.$expr = { $lt: ['$seatsTaken', '$capacity'] };
      update.$inc.seatsTaken = 1;
    }
    if ((await Event.updateOne(filter, update)).matchedCount) return 'registered';
    if (promoting) return 'changed';
    const queued = await Event.updateOne({
      _id: current._id, cancelledAt: null, archivedAt: null, participants: { $ne: userId }, capacity: { $ne: null },
      $expr: { $gte: ['$seatsTaken', '$capacity'] },
    }, { $addToSet: { waitlist: userId } });
    return queued.matchedCount ? 'waitlisted' : false;
  });
}

async function promoteWaitlist(eventId) {
  while (true) {
    const event = await Event.findById(eventId);
    if (!event?.waitlist.length || event.cancelledAt || event.archivedAt || endOf(event) <= new Date() ||
        (event.capacity != null && event.seatsTaken >= event.capacity)) return;
    const next = event.waitlist[0];
    const result = await claim(event, next, true);
    if (result === 'changed') continue;
    if (result !== 'registered') {
      const removed = await Event.updateOne({ _id: eventId, 'waitlist.0': next }, { $pull: { waitlist: next } });
      if (!removed.modifiedCount) continue;
    }
    const message = result === 'registered'
      ? 'A seat opened up for "' + event.title + '". You are now registered.'
      : 'Your waitlist place for "' + event.title + '" expired because you are no longer eligible or have a schedule conflict.';
    await User.updateOne({ _id: next }, { $push: { notices: { $each: [{ message }], $slice: -20 } } });
    notifyTeam(next, eventId, message);
  }
}

async function unregister(eventId, userId) {
  await withSchedule(userId, async user => {
    const event = await Event.findById(eventId);
    if (!event || event.cancelledAt || event.archivedAt) return;
    const legacy = event._id.equals(user.participantEvent);
    const counted = user.role === 'participant' && (legacy || event.participants.some(id => id.equals(userId)));
    const update = { $pull: { participants: userId, waitlist: userId, checkIns: { user: userId } } };
    if (counted && event.capacity != null && event.seatsTaken > 0) update.$inc = { seatsTaken: -1 };
    const removed = await Event.updateOne({ _id: eventId, cancelledAt:null, archivedAt:null }, update);
    if (legacy && removed.matchedCount) await User.updateOne({ _id: userId }, { $unset: { participantEvent: 1 } });
  });
  await promoteWaitlist(eventId);
}

async function scheduleConflict(event, fields) {
  const next = { date: fields.date || event.date, durationMinutes: fields.durationMinutes || event.durationMinutes };
  const people = await User.find({ role: 'participant', $or: [
    { _id: { $in: event.participants } }, { participantEvent: event._id },
  ] }).select('+participantEvent');
  if (!people.length) return false;
  const others = await Event.find({ cancelledAt:null, _id: { $ne: event._id }, $or: [
    { participants: { $in: people.map(u => u._id) } },
    { _id: { $in: people.map(u => u.participantEvent).filter(Boolean) } },
  ] }).select('date durationMinutes');
  return others.some(other => overlaps(next, other));
}

module.exports = { claim, unregister, promoteWaitlist, scheduleConflict };
