const dotenv = require('dotenv');

dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';

// In production these must be set explicitly. Starting with a guessable
// secret or a throwaway database would silently lose data or let anyone
// forge login tokens, so we stop instead.
if (isProduction) {
  const missing = ['JWT_SECRET', 'MONGO_URI'].filter((key) => !process.env[key]);
  if (missing.length > 0) {
    console.error(`Missing required environment variable(s): ${missing.join(', ')}`);
    process.exit(1);
  }
}

if (!isProduction && !process.env.JWT_SECRET) {
  console.warn('[env] JWT_SECRET is not set. Using an insecure development secret.');
}

module.exports = {
  isProduction,
  JWT_SECRET: process.env.JWT_SECRET || 'dev-secret',
  MONGO_URI: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/community-events',
};
