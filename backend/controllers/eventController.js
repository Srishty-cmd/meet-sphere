const { record } = require('../utils/activity');
const { ensureChannels, evictEvent } = require('../utils/eventChannels');
const Event = require('../models/Event');
const { isStaff, canManageResource } = require('../utils/roles');
const { boundedText } = require('../utils/input');
const User = require('../models/User');
const registrations = require('../utils/eventRegistrations');
const { issueTicket, readTicket } = require('../utils/tickets');
const { buildIcs, fileName } = require('../utils/calendar');
const { emitToEventStaff, publishEvent } = require('../utils/socketHub');

const { endOf } = require('../utils/eventTime');
const { scheduleConflict } = require('../utils/admissions');
const eventFields = {
  title: (value) => boundedText(value, 150),
  description: (value) => boundedText(value, 5000),
  date: (value) => boundedText(value, 40) && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value) && Number.isFinite(Date.parse(value)),
  location: (value) => boundedText(value, 250),
  category: (value) => boundedText(value, 100),
};

// Capacity is optional: absent or null/'' means unlimited.
function parseCapacity(body) {
  if (!Object.hasOwn(body, 'capacity')) return { present: false };
  const raw = body.capacity;
  if (raw === null || raw === '') return { present: true, value: null };
  const value = typeof raw === 'string' && /^\d{1,6}$/.test(raw) ? Number(raw) : raw;
  if (!Number.isInteger(value) || value < 1 || value > 100000) return { present: true, invalid: true };
  return { present: true, value };
}

function validateEvent(body, partial = false) {
  const fields = Object.keys(eventFields).filter((key) => !partial || Object.hasOwn(body, key));
  if ((!fields.length && !Object.hasOwn(body, 'durationMinutes')) || fields.some((key) => !eventFields[key](body[key]))) return null;
  const result = Object.fromEntries(fields.map((key) => [key, body[key].trim()]));
  if (Object.hasOwn(body, 'durationMinutes')) {
    if (!Number.isInteger(body.durationMinutes) || body.durationMinutes < 1 || body.durationMinutes > 10080) return null;
    result.durationMinutes = body.durationMinutes;
  }
  return result;
}

const getEvents = async (req, res) => {
  try {
    const events = await Event.find().sort({ createdAt: -1 });
    res.status(200).json(await registrations.publicEvents(events));
  } catch (error) {
    console.error("getEvents error:", error);
    res.status(500).json({ message: 'Failed to fetch events' });
  }
};

const getEventById = async (req, res) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) {
      return res.status(404).json({ message: 'Event not found' });
    }
    const [details] = await registrations.publicEvents([event]);
    res.status(200).json(details);
  } catch (error) {
    console.error("getEventById error:", error);
    res.status(500).json({ message: 'Failed to fetch event details' });
  }
};

const createEvent = async (req, res) => {
  try {
    if (!isStaff(req.user)) {
      return res.status(403).json({ message: 'Only Core Team members can create events' });
    }
    const fields = validateEvent(req.body ?? {});
    if (!fields) {
      return res.status(400).json({ message: 'Provide a valid title, description, date, location and category' });
    }
    const capacity = parseCapacity(req.body ?? {});
    if (capacity.invalid) return res.status(400).json({ message: 'Capacity must be a whole number from 1 to 100000' });

    const event = await Event.create({
      ...fields,
      capacity: capacity.value ?? null,
      createdBy: req.user._id,
      participants: [req.user._id],
    });

    await ensureChannels(event);
    await record(event, req.user, 'Created event', [req.user._id]);
    const [details] = await registrations.publicEvents([event]);
    publishEvent(event.id, details);
    return res.status(201).json(event);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to create event' });
  }
};

const joinEvent = async (req, res) => {
  try {
    const { eventId } = req.params;

    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({ message: 'Event not found' });
    }

    if (['core', 'volunteer'].includes(req.user.role)) {
      return res.status(403).json({ message: 'Request team access from the event owner instead.' });
    }
    if (endOf(event) <= new Date()) return res.status(409).json({ message: 'This event has ended.' });
    let outcome = 'registered';
    if (req.user.role === 'participant') {
      outcome = await registrations.registerParticipant(event, req.user._id);
      if (!outcome) {
        return res.status(409).json({ message: 'This time overlaps another registration or the event changed. Check your calendar.' });
      }
    } else {
      await Event.updateOne({ _id: eventId, cancelledAt:null, archivedAt:null }, { $addToSet: { participants: req.user._id } });
    }

    const updated = await Event.findById(eventId);
    if (!updated) return res.status(404).json({ message: 'Event not found' });
    const [details] = await registrations.publicEvents([updated]);
    if (outcome === 'waitlisted') {
      return res.json({
        message: 'This event is full. You are on the waitlist and will be registered when a seat opens if your schedule is still free.',
        waitlisted: true,
        waitlistPosition: await registrations.waitlistPosition(updated, req.user._id),
        event: details,
      });
    }
    return res.json({ message: 'Joined event successfully', event: details });
  } catch (error) {
    console.error('Event registration failed:', error.message);
    return res.status(500).json({ message: 'Failed to join event' });
  }
};

const leaveEvent = async (req, res) => {
  const { eventId } = req.params;
  if (await Event.exists({ _id: eventId, createdBy: req.user._id })) {
    return res.status(409).json({ message: 'The event owner cannot leave the event.' });
  }
  const existing = await Event.findById(eventId);
  if (existing && endOf(existing) <= new Date()) return res.status(409).json({ message: 'This event has ended.' });
  await registrations.unregister(eventId, req.user._id);
  await evictEvent(eventId, req.user._id, "announcements");
  const event = await Event.findById(eventId);
  const [details] = await registrations.publicEvents(event ? [event] : []);
  return res.json({ message: 'Left event successfully', event: details ?? null });
};

const getMyEvents = async (req, res) => {
  try {
    const events = await Event.find({ createdBy: req.user._id }).sort({ createdAt: -1 });
    return res.status(200).json(await registrations.publicEvents(events));
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch created events' });
  }
};

const getJoinedEvents = async (req, res) => {
  try {
    const account = await User.findById(req.user._id).select('+participantEvent');
    const membership = [{ participants: req.user._id }];
    if (account?.participantEvent) membership.push({ _id: account.participantEvent });
    const events = await Event.find({ $or: [...membership, { waitlist: req.user._id }] }).sort({ createdAt: -1 });
    const waiting = new Set(events.filter(event => event.waitlist.some(id => id.equals(req.user._id))).map(event => event.id));
    const details = await registrations.publicEvents(events);
    for (const [i, e] of events.entries()) details[i].checkedIn = e.checkIns.some(c => c.user.equals(req.user._id));
    const places = new Map(events.map(event => [event.id, event.waitlist.findIndex(id => id.equals(req.user._id)) + 1]));
    return res.status(200).json(details.map(event => (waiting.has(String(event._id))
      ? { ...event, waitlisted: true, waitlistPosition: places.get(String(event._id)) } : event)));
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch joined events' });
  }
};

const getRoster = async (req, res) => {
  const event = await Event.findById(req.params.id);
  if (!event) return res.status(404).json({ message: 'Event not found' });
  if (!canManageResource(req.user, event)) {
    return res.status(403).json({ message: 'Only the organizer or an admin can view the event roster' });
  }
  return res.json(await registrations.getRoster(event));
};

// Event details are already public, so the calendar file needs no login.
const getCalendar = async (req, res) => {
  try {
    const event = await Event.findById(req.params.id).select('title description location date durationMinutes updatedAt cancelledAt');
    if (!event) return res.status(404).json({ message: 'Event not found' });
    if (event.cancelledAt) return res.status(409).json({ message: 'Event cancelled.' });
    res.set({
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName(event.title)}"`,
      'X-Content-Type-Options': 'nosniff',
    });
    return res.send(buildIcs(event));
  } catch (error) {
    return res.status(500).json({ message: 'Failed to create calendar file' });
  }
};

// Organizer-only summary of registrations and arrivals. Only participant-role
// attendees are counted, matching how capacity and check-in work.
const getAnalytics = async (req, res) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found' });
    if (!canManageResource(req.user, event) && !(req.user.role === 'core' && await Event.exists({
      _id: event._id, teamRequests: { $elemMatch: { user: req.user._id, kind: { $ne: 'volunteer' }, status: 'approved' } },
    }))) {
      return res.status(403).json({ message: 'Event team access required for analytics' });
    }
    const roster = await registrations.getRoster(event);
    const attendees = roster.filter((person) => person.role === 'participant');
    const arrived = new Set(attendees.filter((person) => person.checkedIn).map((person) => String(person._id)));
    const hours = new Map();
    for (const entry of event.checkIns) {
      if (!arrived.has(String(entry.user))) continue;
      const hour = new Date(entry.at);
      hour.setUTCMinutes(0, 0, 0);
      const key = hour.toISOString();
      hours.set(key, (hours.get(key) ?? 0) + 1);
    }
    const registered = attendees.length;
    const ratio = (part, whole) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null);
    return res.json({
      registered,
      capacity: event.capacity ?? null,
      fillRate: event.capacity ? ratio(registered, event.capacity) : null,
      waitlistCount: event.waitlist.length,
      checkedIn: arrived.size,
      checkInRate: ratio(arrived.size, registered),
      arrivalsByHour: [...hours.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([hour, count]) => ({ hour, count })),
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to load analytics' });
  }
};

const getTicket = async (req, res) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found' });
    if (!(await registrations.isRegistered(event, req.user._id))) {
      return res.status(403).json({ message: 'Register for this event to get a ticket' });
    }
    return res.json({ token: issueTicket(event.id, req.user.id), eventTitle: event.title });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to create ticket' });
  }
};

const checkIn = async (req, res) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found' });
    if (!canManageResource(req.user, event)) {
      return res.status(403).json({ message: 'Only the organizer or an admin can check people in' });
    }
    const ticket = readTicket(req.body?.token);
    if (!ticket || ticket.eventId !== event.id) {
      return res.status(400).json({ message: 'This ticket is not valid for this event' });
    }
    const person = await User.findById(ticket.userId).select('name');
    if (!person || !(await registrations.isRegistered(event, person._id))) {
      return res.status(409).json({ message: 'This person is no longer registered for the event' });
    }
    const marked = await Event.updateOne(
      { _id: event._id, cancelledAt:null, archivedAt:null, 'checkIns.user': { $ne: person._id } },
      { $push: { checkIns: { user: person._id } } }
    );
    const fresh = await Event.findById(event._id).select('checkIns');
    const checkedInCount = fresh.checkIns.length;
    if (marked.modifiedCount) emitToEventStaff(event.id, 'checkInUpdate', { eventId: event.id, userId: person.id, checkedInCount });
    return res.json({
      status: marked.modifiedCount ? 'checked-in' : 'already-checked-in',
      person: { id: person.id, name: person.name },
      checkedInCount,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to check in' });
  }
};

const updateEvent = async (req, res) => {
  try {
    if (!isStaff(req.user)) {
      return res.status(403).json({ message: 'Only Core Team members can edit events' });
    }
    const { id } = req.params;
    const event = await Event.findById(id);
    if (!event) {
      return res.status(404).json({ message: 'Event not found' });
    }

    const owner = canManageResource(req.user, event);
    const editFilter = owner ? { createdBy: event.createdBy } : {
      teamRequests: { $elemMatch: { user: req.user._id, kind: { $ne: 'volunteer' }, status: 'approved', canEdit: true } },
    };
    if (!owner && !await Event.exists({ _id: id, ...editFilter })) {
      return res.status(403).json({ message: 'You need edit permission from the event owner.' });
    }
    const capacity = parseCapacity(req.body ?? {});
    const textFields = Object.keys(eventFields).some((key) => Object.hasOwn(req.body ?? {}, key));
    const fields = textFields || Object.hasOwn(req.body ?? {}, 'durationMinutes') || !capacity.present ? validateEvent(req.body ?? {}, true) : {};
    if (!fields) return res.status(400).json({ message: 'Provide valid event fields to update' });
    if (capacity.invalid) return res.status(400).json({ message: 'Capacity must be a whole number from 1 to 100000' });
    if (capacity.present) fields.capacity = capacity.value;
    if (fields.date || fields.durationMinutes) {
      if (await scheduleConflict(event, fields)) return res.status(409).json({ message: 'This time conflicts with an attendee registration.' });
      editFilter.updatedAt = event.updatedAt;
    }
    const updated = await Event.findOneAndUpdate({ _id: id, cancelledAt:null, archivedAt:null, ...editFilter }, { $set: fields },
      { returnDocument: 'after', runValidators: true });
    if (!updated) return res.status(409).json({ message: 'The event or your permissions changed. Refresh and try again.' });
    if (capacity.present) await registrations.syncSeats(updated);
    const [details] = await registrations.publicEvents([await Event.findById(id)]);
    await record(updated, req.user, 'Edited event details', [event.createdBy, req.user._id]);
    publishEvent(id, details);
    return res.status(200).json(details);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to update event' });
  }
};

const deleteEvent = async (req, res) => {
  try {
    if (!isStaff(req.user)) {
      return res.status(403).json({ message: 'Only Core Team members can delete events' });
    }
    const { id } = req.params;
    const event = await Event.findById(id);
    if (!event) {
      return res.status(404).json({ message: 'Event not found' });
    }

    if (!canManageResource(req.user, event)) {
      return res.status(403).json({ message: 'Only the organizer or an admin can delete this event' });
    }
    const deleted = await Event.findOneAndDelete({ _id: id, cancelledAt:null, archivedAt:null, createdBy: event.createdBy });
    if (!deleted) return res.status(409).json({ message: 'Ownership changed. Reload the event.' });
    await User.updateMany({ bookmarks: id }, { $pull: { bookmarks: id } });
    await evictEvent(id);
    await record(event, req.user, 'Deleted event', [event.createdBy, req.user._id]);
    publishEvent(id);
    return res.status(200).json({ message: 'Event deleted successfully' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to delete event' });
  }
};

const removeParticipant = async (req, res) => {
  try {
    if (!isStaff(req.user)) {
      return res.status(403).json({ message: 'Only Core Team members can manage participants' });
    }
    
    const { eventId, participantId } = req.params;
    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({ message: 'Event not found' });
    }
    
    if (!canManageResource(req.user, event)) {
      return res.status(403).json({ message: 'Only the organizer or an admin can manage this roster' });
    }
    if (event.createdBy.equals(participantId)) return res.status(409).json({ message: 'Cannot remove the owner.' });
    await registrations.unregister(eventId, participantId);
    await evictEvent(eventId, participantId, "announcements");
    const updated = await Event.findById(eventId);
    if (!updated) return res.status(404).json({ message: 'Event not found' });
    const [details] = await registrations.publicEvents([updated]);
    return res.json({ ...details, participants: await registrations.getRoster(updated) });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to remove participant' });
  }
};

module.exports = {
  getEvents,
  getEventById,
  createEvent,
  joinEvent,
  getTicket,
  getCalendar,
  getAnalytics,
  checkIn,
  leaveEvent,
  getMyEvents,
  getJoinedEvents,
  getRoster,
  updateEvent,
  deleteEvent,
  removeParticipant,
};
