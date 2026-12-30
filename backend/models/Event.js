const mongoose = require('mongoose');

const eventSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
    },
    cancelledAt: Date,
    archivedAt: Date,
    bookingDays: { type: Map, of: Number, select: false },
    durationMinutes: { type: Number, min: 1, max: 10080 },
    date: {
      type: Date,
      required: true,
    },
    location: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      required: true,
      trim: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    teamDecisions: {
      select: false, default: undefined,
      type: [{
        request: mongoose.ObjectId, user: mongoose.ObjectId, kind: String, status: String,
        actor: mongoose.ObjectId, at: Date, note: String, escalated: Boolean,
      }],
    },
    // One private request per user. Approval is the membership itself.
    teamRequests: {
      select: false,
      default: undefined,
      type: [{
        user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        status: { type: String, enum: ['pending', 'approved', 'rejected', 'cancelled', 'removed', 'left'], required: true },
        kind: { type: String, enum: ['core', 'volunteer'], default: 'core' },
        department: String, availability: String, contact: String, experience: String,
        reason: String, skills: String, decision: String, canEdit: Boolean, canCoordinate: Boolean,
        escalatedAt: Date, escalationNote: String,
        requestedAt: Date, reviewedAt: Date, reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      }],
    },
    work: {
      type: new mongoose.Schema({
        departments: [String],
        assignments: [{
          title: String, department: String, priority: String, due: Date, assignee: mongoose.ObjectId,
          state: String, submission: String, feedback: String, hours: Number, completedAt: Date,
        }],
        transfer: { to: mongoose.ObjectId, offeredBy: mongoose.ObjectId, at: Date },
      }, { _id: false }),
      select: false, default: undefined,
    },
    teamVersion: { type: Number, select: false },
    // Optional seat limit for participant registrations. Staff and volunteers
    // are not counted. seatsTaken is only maintained while a capacity is set.
    capacity: { type: Number, min: 1, max: 100000, default: null },
    seatsTaken: { type: Number, min: 0, default: 0 },
    waitlist: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    // Organizer-approved plan. The schedule is public; tasks are for staff and volunteers.
    schedule: [{ _id: false, time: String, title: String, notes: String }],
    tasks: [{ _id: false, title: String, detail: String }],
    checkIns: [{
      _id: false,
      user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
      at: { type: Date, default: Date.now },
    }],
    participants: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
  },
  {
    timestamps: true,
  }
);

eventSchema.index({ participants: 1 });

module.exports = mongoose.model('Event', eventSchema);
