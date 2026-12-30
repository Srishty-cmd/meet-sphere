const express = require('express');
const {
  chatPrep,
  savePrep,
  listMine,
  getById,
  removePrep,
} = require('../controllers/eventPrepController');
const { proposePlan, applyPlan, getPlan } = require('../controllers/eventPlanController');
const { protect } = require('../middleware/authMiddleware');
const { aiLimit } = require('../middleware/requestLimits');
const { isStaff } = require('../utils/roles');
const validateId = require('../middleware/validateId');

const router = express.Router();
router.param('id', validateId);
router.param('eventId', validateId);

const canReadLibrary = (req, res, next) => {
  if (isStaff(req.user) || req.user.role === 'volunteer') return next();
  return res.status(403).json({ message: 'The Event Prep library is available to volunteers and staff' });
};

router.post('/chat', protect, aiLimit, chatPrep);
router.post('/save', protect, savePrep);
router.post('/plan/propose', protect, aiLimit, proposePlan);
router.post('/plan/apply', protect, applyPlan);
router.get('/plan/:eventId', protect, getPlan);
router.get('/mine', protect, canReadLibrary, listMine);
router.delete('/:id', protect, removePrep);
router.get('/:id', protect, canReadLibrary, getById);

module.exports = router;
