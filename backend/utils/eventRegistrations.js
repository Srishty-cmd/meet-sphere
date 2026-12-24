const Event = require('../models/Event');
const User = require('../models/User');

// A participant's single registration lives on their user document. Staff,
// volunteers and legacy registrations continue to use Event.participants.
async function registerParticipant(event, userId) {
  const account = await User.findById(userId).select('+participantEvent');
  if (!account || account.role !== 'participant') return false;
  if (account.participantEvent?.equals(event._id) || event.participants.some(id => id.equals(userId))) return true;

  if (account.participantEvent && await Event.exists({ _id: account.participantEvent })) return false;
  if (await Event.exists({ participants: userId, _id: { $ne: event._id } })) return false;

  // Match the slot we examined. Concurrent joins can only claim it once.
  const written = await User.updateOne(
    { _id: userId, role: 'participant', participantEvent: account.participantEvent ?? null },
    { $set: { participantEvent: event._id } }
  );
  return written.matchedCount > 0 || Boolean(await User.exists({ _id: userId, participantEvent: event._id }));
}

async function unregister(eventId, userId) {
  await Event.updateOne({ _id: eventId }, { $pull: { participants: userId } });
  await User.updateOne({ _id: userId, participantEvent: eventId }, { $unset: { participantEvent: '' } });
}

async function getRoster(event) {
  const people = await User.find({
    $or: [{ _id: { $in: event.participants } }, { participantEvent: event._id }],
  }).select('name email role').sort({ name: 1, _id: 1 });
  return people;
}

async function publicEvents(events) {
  if (!events.length) return [];
  const rosterIds = new Map(events.map(event => [event.id, new Set((event.participants ?? []).map(String))]));
  const registered = await User.find({ participantEvent: { $in: events.map(event => event._id) } })
    .select('participantEvent').lean();
  for (const person of registered) rosterIds.get(String(person.participantEvent)).add(String(person._id));
  return events.map(event => {
    const { participants, ...details } = event.toObject();
    return { ...details, participantCount: rosterIds.get(event.id).size };
  });
}

module.exports = { registerParticipant, unregister, getRoster, publicEvents };
