const mongoose = require('mongoose');

const groupSchema = new mongoose.Schema({
  event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event' },
  channel: { type: String, enum: ['team', 'core', 'announcements'] },
  name: {
    type: String,
    required: true,
    trim: true,
  },
  description: {
    type: String,
    default: '',
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  members: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  ],
}, { timestamps: true });

groupSchema.index({ event: 1, channel: 1 }, { unique: true, partialFilterExpression: { event: { $exists: true } } });

module.exports = mongoose.model('Group', groupSchema);
