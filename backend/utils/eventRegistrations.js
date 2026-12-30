const { endOf } = require('./eventTime');
const Event = require('../models/Event');
const User = require('../models/User');

const { claim: registerParticipant, promoteWaitlist, unregister } = require('./admissions');

// Recount participant seats after the capacity is set or changed.
async function syncSeats(event) {
  if (event.capacity == null) {
    await Event.updateOne({ _id: event._id }, { $set: { seatsTaken: 0 } });
    await promoteWaitlist(event._id);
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
    const { participants, waitlist, seatsTaken, checkIns, tasks, teamRequests, teamDecisions, work, teamVersion, ...details } = event.toObject();
    const waitlistCount = (waitlist ?? []).length;
    const spotsLeft = details.capacity == null ? null : Math.max(0, details.capacity - (seatsTaken ?? 0));
    return { ...details, endsAt: endOf(event), participantCount: rosterIds.get(event.id).size, spotsLeft, waitlistCount };
  });
}

async function waitlistPosition(event, userId) {
  const index = (event.waitlist ?? []).findIndex(id => id.equals(userId));
  return index === -1 ? null : index + 1;
}

module.exports = { isRegistered, registerParticipant, unregister, getRoster, publicEvents, syncSeats, waitlistPosition };
