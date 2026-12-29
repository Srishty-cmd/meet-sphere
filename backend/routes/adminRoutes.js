const express = require('express');
const { listUsers, updateUserRole } = require('../controllers/adminController');
const { protect, adminOnly } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect, adminOnly);
router.get('/overview', require('../controllers/adminOverview'));
router.get('/users', listUsers);
router.patch('/users/:id/role', updateUserRole);

module.exports = router;
