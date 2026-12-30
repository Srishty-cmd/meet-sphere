const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  code: { type: String, unique: true }, recipient: mongoose.ObjectId, event: mongoose.ObjectId,
  name: String, title: String, dateLabel: String, kind: String,
  downloads: Number, lastDownloadedAt: Date,
}, { timestamps: true });
schema.index({ recipient: 1, event: 1 }, { unique: true });
module.exports = mongoose.model('Certificate', schema);
