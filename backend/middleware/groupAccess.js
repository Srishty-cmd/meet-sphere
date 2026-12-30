const Group = require('../models/Group');
const { canManageResource } = require('../utils/roles');

const { channelAccess } = require('../utils/eventChannels');

async function belongsToGroup(groupId, userId, write = false) {
  const group = await Group.findById(groupId).select('event channel members');
  if (!group) return false;
  if (!group.event) return group.members.some(id => id.equals(userId));
  const rights = await channelAccess(group, userId);
  return write ? rights?.canWrite : !!rights;
}

async function loadGroup(req, res, next) {
  const group = await Group.findById(req.params.id).select('createdBy members event channel');
  if (!group) return res.status(404).json({ message: 'Group not found' });
  if (group.event) {
    const rights = await channelAccess(group, req.user._id);
    if (!rights || (req.method === 'POST' && !rights.canWrite)) {
      return res.status(403).json({ message: 'Event channel access denied' });
    }
    group.createdBy = rights.createdBy;
    group.members = [req.user._id];
  }
  req.group = group;
  return next();
}

function groupMemberOnly(req, res, next) {
  if (!req.group.members.some(member => member.equals(req.user._id))) {
    return res.status(403).json({ message: 'Group membership required' });
  }
  return next();
}

function groupManagerOnly(req, res, next) {
  if (!canManageResource(req.user, req.group)) {
    return res.status(403).json({ message: 'Only the group organizer or an admin can moderate this group' });
  }
  return next();
}

module.exports = { belongsToGroup, loadGroup, groupMemberOnly, groupManagerOnly };
