const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  event: mongoose.ObjectId,
  receipt: { type: String, select: false, unique: true },
  rating: Number, comment: String, author: String,
});
schema.index({ event: 1 });
module.exports = mongoose.model('Feedback', schema);
