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
    adminPreferences: { type: new mongoose.Schema({ days:Number, refresh:Number, badge:Boolean, unreadOnly:Boolean }, { _id:false }), select:false },
    suspended: { type: Boolean, default: false, select: false },
    sessionVersion: { type: Number, default: 0, select: false },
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

// Tokens from before account controls were introduced belong to version zero.
userSchema.statics.forSession = function ({ id, version = 0 }) {
  if (!Number.isSafeInteger(version) || version < 0) return null;
  return this.findOne({
    _id: id, suspended: { $ne: true }, sessionVersion: version === 0 ? { $in: [0, null] } : version,
  }).select('-password');
};

module.exports = mongoose.model('User', userSchema);
