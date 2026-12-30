const express = require('express');
const {
  createEvent,
  getEvents,
  getEventById,
  getJoinedEvents,
  getMyEvents,
  getRoster,
  getTicket,
  getCalendar,
  getAnalytics,
  checkIn,
  joinEvent,
  leaveEvent,
  updateEvent,
  deleteEvent,
  removeParticipant,
} = require('../controllers/eventController');
const { protect } = require('../middleware/authMiddleware');
const validateId = require('../middleware/validateId');

const router = express.Router();
router.param('id', validateId);
router.param('eventId', validateId);
router.param('participantId', validateId);

async function writable(req, res, next) {
  if (await Event.exists({ _id: req.params.eventId || req.params.id,
    $or: [{ cancelledAt: { $ne: null } }, { archivedAt: { $ne: null } }] })) {
    return res.status(409).json({ message: 'This event is cancelled or archived.' });
  }
  next();
}

const team = require('../controllers/teamController');
router.param('requestId', validateId);
router.get('/team-overview', protect, team.overview);
router.post('/:id/requests', protect, writable, team.requestAccess);
router.patch('/:id/requests/:requestId/:action', protect, writable, team.transition);

const awards = require('../controllers/certificateController');
router.get('/certificates', protect, awards.list);
router.get('/certificates/:code/pdf', protect, awards.download);
router.get('/certificates/:code/verify', awards.verify);

router.get('/', getEvents);
const User = require('../models/User');
const Event = require('../models/Event');

async function bookmarks(req, res) {
  if (req.user.role !== 'participant') return res.status(403).json({ message: 'Participants only' });
  const id = req.params.id;
  if (id && req.method === 'PUT' && !await Event.exists({ _id: id })) {
    return res.status(404).json({ message: 'Event not found' });
  }
  const account = await (id
    ? User.findByIdAndUpdate(req.user._id, { [req.method === 'PUT' ? '$addToSet' : '$pull']: { bookmarks: id } }, { returnDocument: 'after' })
    : User.findById(req.user._id)).select('bookmarks');
  res.json(account.bookmarks || []);
}
router.get('/bookmarks', protect, bookmarks);
router.put('/:id/bookmark', protect, writable, bookmarks);
router.delete('/:id/bookmark', protect, bookmarks);
router.get('/my-events', protect, getMyEvents);
router.get('/joined-events', protect, getJoinedEvents);
const work = require('../controllers/workController');
const { Activity } = require('../utils/activity');
const { aiLimit } = require('../middleware/requestLimits');
router.get('/inbox', protect, async (req, res) => {
  const rows = await Activity.find({ recipients: req.user._id }).sort({ createdAt: -1 }).limit(100);
  res.json(rows.map(row => ({ id: row.id, title: row.title, action: row.action, actor: row.actor,
    createdAt: row.createdAt, read: row.readBy.some(id => id.equals(req.user._id)) })));
});
router.patch('/inbox/:id', protect, async (req, res) => {
  const change = req.body?.read === false ? '$pull' : '$addToSet';
  await Activity.updateOne({ _id: req.params.id, recipients: req.user._id }, { [change]: { readBy: req.user._id } });
  res.sendStatus(204);
});
router.get('/activity', protect, require('../middleware/authMiddleware').adminOnly, async (req, res) => {
  const rows = await Activity.find().select('event title actor action createdAt').sort({ createdAt: -1 });
  res.json(rows);
});
const feedback = require('../controllers/feedbackController');
router.get('/:id/feedback', protect, feedback.access, feedback.results);
router.post('/:id/feedback', protect, feedback.access, feedback.submit);
router.get('/:id/feedback/sentiment', protect, feedback.access, aiLimit, feedback.sentiment);
router.get('/:id/work', protect, work.context, work.board);
router.post('/:id/work/advice', protect, aiLimit, work.context, work.advice);
router.post('/:id/work/:action', protect, writable, work.context, work.save);
router.get('/:id/calendar.ics', getCalendar);
router.get('/:id/analytics', protect, getAnalytics);
router.get('/:id/ticket', protect, writable, getTicket);
router.post('/:id/check-in', protect, writable, checkIn);
router.get('/:id/roster', protect, getRoster);
router.get('/:id', getEventById);
router.post('/create', protect, createEvent);
router.post('/join/:eventId', protect, writable, joinEvent);
router.delete('/join/:eventId', protect, writable, leaveEvent);
router.put('/:id', protect, writable, updateEvent);
router.delete('/:id', protect, writable, deleteEvent);
router.delete('/:eventId/participants/:participantId', protect, writable, removeParticipant);

module.exports = router;
