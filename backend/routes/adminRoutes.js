const express = require('express');
const { listUsers, updateUserRole, updateStatus, userHistory } = require('../controllers/adminController');
const { protect, adminOnly } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect, adminOnly);
const workspace = require('../controllers/adminWorkspace');
router.get('/activity', workspace.activity);
router.get('/settings', workspace.settings);
router.patch('/preferences', workspace.preferences);
router.patch('/reminders', workspace.reminders);
const records = require('../controllers/adminRecords');
router.get('/feedback', records.feedback);
router.get('/certificates', records.certificates);
router.get('/analytics', require('../controllers/adminAnalytics'));
router.get('/teams', require('../controllers/adminTeams'));
router.get('/overview', require('../controllers/adminOverview'));
router.param('id', require('../middleware/validateId'));
const events = require('../controllers/adminEvents');
router.get('/events/:id', events.detail);
router.get('/events/:id/report', events.report);
router.patch('/events/:id/status', events.transition);
router.get('/users', listUsers);
router.get('/users/:id', userHistory);
router.patch('/users/:id/status', updateStatus);
router.patch('/users/:id/role', updateUserRole);

module.exports = router;
