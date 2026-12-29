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
