const Group = require('../models/Group');
const { canManageResource } = require('../utils/roles');

const belongsToGroup = (groupId, userId) => Group.exists({ _id: groupId, members: userId });

async function loadGroup(req, res, next) {
  const group = await Group.findById(req.params.id).select('createdBy members');
  if (!group) return res.status(404).json({ message: 'Group not found' });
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
