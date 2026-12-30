const mongoose = require('mongoose');
const Group = require('../models/Group');
const Event = require('../models/Event');
const User = require('../models/User');
const Message = require('../models/Message');
const { evict } = require('./socketHub');
const { canManageResource } = require('./roles');

const titles = { team: 'Event team', core: 'Core team', announcements: 'Announcements' };
const readSchema = new mongoose.Schema({ user: mongoose.ObjectId, group: mongoose.ObjectId, at: Date });
readSchema.index({ user: 1, group: 1 }, { unique: true });
const ChatRead = mongoose.model('ChatRead', readSchema);

async function ensureChannels(event) {
  await Promise.all(Object.keys(titles).map(async channel => {
    try {
      await Group.updateOne({ event: event._id, channel }, {
        $setOnInsert: { name: titles[channel], createdBy: event.createdBy },
      }, { upsert: true });
    } catch (err) {
      if (err.code !== 11000) throw err;
    }
  }));
}

// Event membership is authoritative. No separate private group join list to keep in sync.
function access(event, channel, user) {
  if (!event || !user) return null;
  const manager = canManageResource(user, event);
  const member = event.teamRequests?.find(row => row.status === 'approved' &&
    user._id.equals(row.user) && (row.kind || 'core') === user.role);
  const core = manager || (member && user.role === 'core');
  const team = core || member;
  const registered = user.role === 'participant' &&
    (user.participantEvent?.equals(event._id) || event.participants.some(id => user._id.equals(id)));
  if (channel === 'core' ? !core : channel === 'team' ? !team : !(team || registered)) return null;
  return { canWrite: channel !== 'announcements' || !!core, manager };
}

async function channelAccess(group, userId) {
  const [event, user] = await Promise.all([
    Event.findById(group.event).select('createdBy participants +teamRequests'),
    User.findById(userId).select('role +participantEvent'),
  ]);
  const rights = access(event, group.channel, user);
  return rights && { ...rights, createdBy: event.createdBy };
}

async function listChannels(user) {
  const viewer = await User.findById(user._id).select('role +participantEvent');
  const events = await Event.find(viewer.role === 'admin' ? {} : { $or: [
    { createdBy: viewer._id }, { participants: viewer._id }, { 'teamRequests.user': viewer._id },
    { _id: viewer.participantEvent || null },
  ] }).select('title createdBy participants +teamRequests').sort({ createdAt: -1 });
  const byId = new Map(events.map(e => [e.id, e]));
  const query = { event: { $in: events.map(e => e._id) } };
  let groups = await Group.find(query).lean();
  if (groups.length !== events.length * 3) {
    for (const e of events) if (groups.filter(g => g.event.equals(e._id)).length < 3) await ensureChannels(e);
    groups = await Group.find(query).lean();
  }
  const result = [];
  for (const group of groups) {
    const event = byId.get(String(group.event));
    const rights = access(event, group.channel, viewer);
    if (!rights) continue;
    const approved = (event.teamRequests || []).filter(r => r.status === 'approved' &&
      (group.channel !== 'core' || (r.kind || 'core') === 'core'));
    const members = group.channel === 'announcements' ? [] : await User.find({
      _id: { $in: [event.createdBy, ...approved.map(r => r.user)] },
    }).select('name role').lean();
    result.push({ ...group, createdBy: event.createdBy, members, canWrite: rights.canWrite,
      name: event.title + ' / ' + titles[group.channel], description: titles[group.channel] });
  }
  return result;
}

async function withUnread(groups, user) {
  const reads = await ChatRead.find({ user }).lean();
  const seen = new Map(reads.map(r => [String(r.group), r.at]));
  return Promise.all(groups.map(async g => {
    const group = g.toObject ? g.toObject() : g;
    if (!group.channel && !group.members.some(m => user.equals(m._id))) return group;
    const unread = await Message.countDocuments({ groupId: group._id, sender: { $ne: user },
      createdAt: { $gt: seen.get(String(group._id)) || new Date(0) } });
    return { ...group, unread };
  }));
}

async function evictEvent(event, user, channel) {
  const groups = await Group.find({ event, ...(channel && { channel }) }).select('_id');
  for (const group of groups) evict(group.id, user);
}

module.exports = { ensureChannels, channelAccess, listChannels, withUnread, evictEvent, ChatRead };
