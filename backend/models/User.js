const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      enum: ['admin', 'core', 'volunteer', 'participant'],
      default: 'volunteer',
    },
    // Short in-app messages (for example a waitlist promotion), read once.
    notices: {
      type: [{ message: { type: String, maxlength: 300 }, createdAt: { type: Date, default: Date.now } }],
      select: false,
    },
    scheduleLease: { type: Date, select: false },
    bookmarks: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Event' }], select: false },
    // Retain the original single registration for existing accounts.
    participantEvent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      index: true,
      select: false,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('User', userSchema);
