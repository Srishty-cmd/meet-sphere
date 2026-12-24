const express = require('express');
const { registerUser, loginUser, getMe, takeNotices } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { loginLimit, signupLimit } = require('../middleware/requestLimits');

const router = express.Router();

router.post('/register', signupLimit, registerUser);
router.post('/login', loginLimit, loginUser);
router.get('/me', protect, getMe);
router.get('/notices', protect, takeNotices);

module.exports = router;
