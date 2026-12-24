const Event = require('../models/Event');
const { isStaff, canManageResource } = require('../utils/roles');
const { boundedText } = require('../utils/input');

const eventFields = {
  title: (value) => boundedText(value, 150),
  description: (value) => boundedText(value, 5000),
  date: (value) => boundedText(value, 40) && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value) && Number.isFinite(Date.parse(value)),
  location: (value) => boundedText(value, 250),
  category: (value) => boundedText(value, 100),
};

function validateEvent(body, partial = false) {
  const fields = Object.keys(eventFields).filter((key) => !partial || Object.hasOwn(body, key));
  if (!fields.length || fields.some((key) => !eventFields[key](body[key]))) return null;
  return Object.fromEntries(fields.map((key) => [key, body[key].trim()]));
}

function publicEvent(event) {
  const { participants, ...details } = event.toObject();
  return { ...details, participantCount: participants?.length ?? 0 };
}

const getEvents = async (req, res) => {
  try {
    const events = await Event.find().sort({ createdAt: -1 });
    res.status(200).json(events.map(publicEvent));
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
    res.status(200).json(publicEvent(event));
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

    const event = await Event.create({
      ...fields,
      createdBy: req.user._id,
      participants: [req.user._id],
    });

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

    const alreadyJoined = event.participants.some(
      (participantId) => participantId.toString() === req.user._id.toString()
    );

    if (alreadyJoined) {
      return res.status(400).json({ message: 'You have already joined this event' });
    }

    if (req.user.role === 'participant') {
      const existingJoin = await Event.findOne({ participants: req.user._id });
      if (existingJoin) {
        return res.status(400).json({ message: 'As a participant, you can only join 1 event at a time.' });
      }
    }

    event.participants.push(req.user._id);
    await event.save();

    return res.status(200).json({ message: 'Joined event successfully' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to join event' });
  }
};

const getMyEvents = async (req, res) => {
  try {
    const events = await Event.find({ createdBy: req.user._id }).sort({ createdAt: -1 });
    return res.status(200).json(events.map(publicEvent));
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch created events' });
  }
};

const getJoinedEvents = async (req, res) => {
  try {
    const events = await Event.find({ participants: req.user._id }).sort({ createdAt: -1 });
    return res.status(200).json(events.map(publicEvent));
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
  await event.populate('participants', 'name email role');
  return res.json(event.participants);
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

    if (!canManageResource(req.user, event)) {
      return res.status(403).json({ message: 'Only the organizer or an admin can edit this event' });
    }
    const fields = validateEvent(req.body ?? {}, true);
    if (!fields) return res.status(400).json({ message: 'Provide valid event fields to update' });
    event.set(fields);

    await event.save();
    return res.status(200).json(event);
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
    await Event.findByIdAndDelete(id);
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
    event.participants = event.participants.filter(p => p.toString() !== participantId);
    await event.save();
    
    await event.populate('participants', 'name email role');
    await event.populate('createdBy', 'name email role');
    
    return res.status(200).json(event);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to remove participant' });
  }
};

module.exports = {
  getEvents,
  getEventById,
  createEvent,
  joinEvent,
  getMyEvents,
  getJoinedEvents,
  getRoster,
  updateEvent,
  deleteEvent,
  removeParticipant,
};
