const Event = require('../models/Event');
const User = require('../models/User');

// A participant's single registration lives on their user document. Staff,
// volunteers and legacy registrations continue to use Event.participants.
// When an event has a capacity, a seat is claimed atomically on the event
// before the user slot is written, and released if that write loses a race.
async function claim(event, userId, { waitlist = true } = {}) {
  const account = await User.findById(userId).select('+participantEvent');
  if (!account || account.role !== 'participant') return false;
  if (account.participantEvent?.equals(event._id) || event.participants.some(id => id.equals(userId))) return 'registered';

  if (account.participantEvent && await Event.exists({ _id: account.participantEvent })) return false;
  if (await Event.exists({ participants: userId, _id: { $ne: event._id } })) return false;

  if (event.capacity != null) {
    const seat = await Event.updateOne(
      { _id: event._id, capacity: { $ne: null }, $expr: { $lt: ['$seatsTaken', '$capacity'] } },
      { $inc: { seatsTaken: 1 }, $pull: { waitlist: userId } }
    );
    if (!seat.matchedCount) {
      if (!waitlist) return false;
      // Re-read: capacity may have been removed or raised since the first read.
      const fresh = await Event.findById(event._id).select('capacity');
      if (fresh && fresh.capacity != null) {
        await Event.updateOne({ _id: event._id }, { $addToSet: { waitlist: userId } });
        return 'waitlisted';
      }
      return claim({ ...event.toObject(), _id: event._id, capacity: null, participants: event.participants }, userId, { waitlist });
    }
  }

  // Match the slot we examined. Concurrent joins can only claim it once.
  const written = await User.updateOne(
    { _id: userId, role: 'participant', participantEvent: account.participantEvent ?? null },
    { $set: { participantEvent: event._id } }
  );
  if (written.matchedCount > 0 || await User.exists({ _id: userId, participantEvent: event._id })) return 'registered';
  if (event.capacity != null) await Event.updateOne({ _id: event._id, seatsTaken: { $gt: 0 } }, { $inc: { seatsTaken: -1 } });
  return false;
}

async function registerParticipant(event, userId) {
  return claim(event, userId);
}

async function promoteWaitlist(eventId) {
  for (let attempts = 0; attempts < 50; attempts += 1) {
    const before = await Event.findOneAndUpdate(
      { _id: eventId, capacity: { $ne: null }, 'waitlist.0': { $exists: true }, $expr: { $lt: ['$seatsTaken', '$capacity'] } },
      { $pop: { waitlist: -1 } },
      { new: false }
    );
    if (!before) return;
    const next = before.waitlist[0];
    const event = await Event.findById(eventId);
    if (!event) return;
    // A waitlisted person who is no longer eligible is skipped, not blocked.
    if (await claim(event, next, { waitlist: false }) === 'registered') {
      await User.updateOne({ _id: next }, { $push: { notices: {
        $each: [{ message: `A seat opened up for "${event.title}". You are now registered.` }], $slice: -20,
      } } });
    }
  }
}

async function unregister(eventId, userId) {
  const pulled = await Event.updateOne({ _id: eventId }, { $pull: { participants: userId, waitlist: userId, checkIns: { user: userId } } });
  const cleared = await User.updateOne({ _id: userId, participantEvent: eventId }, { $unset: { participantEvent: '' } });
  if (cleared.modifiedCount) {
    await Event.updateOne({ _id: eventId, capacity: { $ne: null }, seatsTaken: { $gt: 0 } }, { $inc: { seatsTaken: -1 } });
  }
  await promoteWaitlist(eventId);
  return pulled;
}

// Recount participant seats after the capacity is set or changed.
async function syncSeats(event) {
  if (event.capacity == null) {
    await Event.updateOne({ _id: event._id }, { $set: { seatsTaken: 0, waitlist: [] } });
    return;
  }
  const taken = await User.countDocuments({
    role: 'participant',
    $or: [{ _id: { $in: event.participants } }, { participantEvent: event._id }],
  });
  await Event.updateOne({ _id: event._id }, { $set: { seatsTaken: taken } });
  await promoteWaitlist(event._id);
}

async function getRoster(event) {
  const people = await User.find({
    $or: [{ _id: { $in: event.participants } }, { participantEvent: event._id }],
  }).select('name email role').sort({ name: 1, _id: 1 }).lean();
  const arrived = new Set((event.checkIns ?? []).map(entry => String(entry.user)));
  return people.map(person => ({ ...person, checkedIn: arrived.has(String(person._id)) }));
}

async function isRegistered(event, userId) {
  if (event.participants.some(id => id.equals(userId))) return true;
  return Boolean(await User.exists({ _id: userId, participantEvent: event._id }));
}

async function publicEvents(events) {
  if (!events.length) return [];
  const rosterIds = new Map(events.map(event => [event.id, new Set((event.participants ?? []).map(String))]));
  const registered = await User.find({ participantEvent: { $in: events.map(event => event._id) } })
    .select('participantEvent').lean();
  for (const person of registered) rosterIds.get(String(person.participantEvent)).add(String(person._id));
  return events.map(event => {
    const { participants, waitlist, seatsTaken, checkIns, tasks, teamRequests, work, teamVersion, ...details } = event.toObject();
    const waitlistCount = (waitlist ?? []).length;
    const spotsLeft = details.capacity == null ? null : Math.max(0, details.capacity - (seatsTaken ?? 0));
    return { ...details, participantCount: rosterIds.get(event.id).size, spotsLeft, waitlistCount };
  });
}

async function waitlistPosition(event, userId) {
  const index = (event.waitlist ?? []).findIndex(id => id.equals(userId));
  return index === -1 ? null : index + 1;
}

module.exports = { isRegistered, registerParticipant, unregister, getRoster, publicEvents, syncSeats, waitlistPosition };
