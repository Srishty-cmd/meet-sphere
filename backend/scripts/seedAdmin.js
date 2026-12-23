// Usage: set ADMIN_EMAIL and ADMIN_PASSWORD in backend/.env, then run `npm run seed:admin`.
// Creates the admin account, or promotes the existing account with that email.
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { MONGO_URI } = require('../config/env');
const User = require('../models/User');

async function main() {
  const email = (process.env.ADMIN_EMAIL || '').toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD in backend/.env first.');
    process.exit(1);
  }

  await mongoose.connect(MONGO_URI);
  const existing = await User.findOne({ email });
  if (existing) {
    existing.role = 'admin';
    await existing.save();
    console.log(`Promoted ${email} to admin.`);
  } else {
    await User.create({
      name: process.env.ADMIN_NAME || 'Admin',
      email,
      password: await bcrypt.hash(password, 10),
      role: 'admin',
    });
    console.log(`Created admin ${email}.`);
  }
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
