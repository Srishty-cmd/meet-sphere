const { rateLimit } = require('express-rate-limit');

const headers = { standardHeaders: 'draft-8', legacyHeaders: false };

const loginLimit = rateLimit({
  ...headers,
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  message: { message: 'Too many sign-in attempts. Please try again later.' },
});

const signupLimit = rateLimit({
  ...headers,
  windowMs: 60 * 60 * 1000,
  limit: 10,
  message: { message: 'Too many signup requests. Please try again later.' },
});

// Shared by Group AI and Event Prep, and always applied after authentication.
const aiLimit = rateLimit({
  ...headers,
  windowMs: 60 * 1000,
  limit: 8,
  keyGenerator: (req) => String(req.user._id),
  message: { message: 'You have reached the AI request limit. Please try again in a minute.' },
});

module.exports = { loginLimit, signupLimit, aiLimit };
