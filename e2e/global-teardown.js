const mongoose = require('mongoose');
const { E2E_DB } = require('./constants');

module.exports = async () => {
  if (!process.env.TEST_MONGO_URI) return;
  const url = new URL(process.env.TEST_MONGO_URI);
  url.pathname = `/${E2E_DB}`;
  await mongoose.connect(url.href);
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
};
