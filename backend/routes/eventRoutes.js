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

const team = require('../controllers/teamController');
router.param('requestId', validateId);
router.get('/team-overview', protect, team.overview);
router.post('/:id/requests', protect, team.requestAccess);
router.patch('/:id/requests/:requestId/:action', protect, team.transition);

router.get('/', getEvents);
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
router.get('/:id/work', protect, work.context, work.board);
router.post('/:id/work/advice', protect, aiLimit, work.context, work.advice);
router.post('/:id/work/:action', protect, work.context, work.save);
router.get('/:id/calendar.ics', getCalendar);
router.get('/:id/analytics', protect, getAnalytics);
router.get('/:id/ticket', protect, getTicket);
router.post('/:id/check-in', protect, checkIn);
router.get('/:id/roster', protect, getRoster);
router.get('/:id', getEventById);
router.post('/create', protect, createEvent);
router.post('/join/:eventId', protect, joinEvent);
router.delete('/join/:eventId', protect, leaveEvent);
router.put('/:id', protect, updateEvent);
router.delete('/:id', protect, deleteEvent);
router.delete('/:eventId/participants/:participantId', protect, removeParticipant);

module.exports = router;
