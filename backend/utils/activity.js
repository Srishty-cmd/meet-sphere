const mongoose = require('mongoose');
const { notifyTeam } = require('./socketHub');

const schema = new mongoose.Schema({
  event: mongoose.ObjectId, title: String, actor: String, actorRole: String, actorId: mongoose.ObjectId, action: String,
  recipients: [mongoose.ObjectId], readBy: [mongoose.ObjectId], reminder: String,
}, { timestamps: true });
schema.index({ event: 1, createdAt: -1 });
schema.index({ recipients: 1, createdAt: -1 });
schema.index({ reminder: 1 }, { unique: true, sparse: true });
const Activity = mongoose.model('Activity', schema);

async function record(event, user, action, ids, reminder) {
  const recipients = [...new Set(ids.filter(Boolean).map(String))];
  const actor = user?.name || 'MeetSphere';
  try {
    await Activity.create({ event: event._id, title: event.title, actor, actorRole: user?.role, actorId: user?._id, action,
      recipients, readBy: user ? [user._id] : [], reminder });
  } catch (err) {
    if (reminder && err.code === 11000) return;
    throw err;
  }
  for (const id of recipients) notifyTeam(id, event._id, event.title + ' / ' + actor + ' / ' + action);
}

async function remind() {
  const Event = require('../models/Event');
  const now = new Date();
  const User = require('../models/User');
  const hours = await require('../models/Platform').hours();
  const upcoming = await Event.find({ cancelledAt:null, archivedAt:null, date: { $gt: now, $lte: new Date(now.getTime() + hours * 3600000) } })
    .select('title date participants');
  for (const event of upcoming) {
    const people = await User.find({ role: 'participant', $or: [
      { _id: { $in: event.participants } }, { participantEvent: event._id }, { bookmarks: event._id },
    ] }).select('_id');
    const key = id => [event.id, event.date.getTime(), id].join(':');
    const sent = new Set(await Activity.distinct('reminder', { event: event._id, reminder: { $exists: true } }));
    for (const person of people) {
      if (!sent.has(key(person.id))) {
        await record(event, null, 'Starts within ' + hours + (hours === 1 ? ' hour' : ' hours') + '. Check your dashboard for registration details.', [person._id], key(person.id));
      }
    }
  }
  const items = await Event.find({ cancelledAt:null, archivedAt:null, 'work.assignments.due': { $lt: now } }).select('title createdBy +work +teamRequests');
  for (const item of items) {
    for (const task of item.work.assignments) {
      if (task.due >= now || !task.due || task.state === 'Completed') continue;
      const active = item.teamRequests?.some(r => r.status === 'approved' && r.user.equals(task.assignee));
      const key = task.id + ':' + task.due.getTime() + ':' + task.assignee;
      if (!await Activity.exists({ reminder: key })) {
        await record(item, null, 'Overdue task - ' + task.title, [item.createdBy, active && task.assignee], key);
      }
    }
  }
}

module.exports = { record, Activity, remind };
