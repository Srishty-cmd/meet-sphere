const { Types } = require('mongoose');
const Event = require('../models/Event');
const User = require('../models/User');
const { isStaff, canManageResource } = require('../utils/roles');
const { boundedText } = require('../utils/input');
const { notifyTeam } = require('../utils/socketHub');

const conflict = res => res.status(409).json({ message: 'This request changed. Check the latest team status.' });
const forbidden = res => res.status(403).json({ message: 'You cannot perform this team action.' });
const optional = (s, max) => boundedText(s, max, { allowEmpty: true });

// Only the requester, owner and admin can see an application or decision.
async function overview(req, res) {
  if (!isStaff(req.user)) return forbidden(res);
  const events = await Event.find().select('createdBy +teamRequests')
    .populate('createdBy', 'name').lean();
  await Event.populate(events, { path: 'teamRequests.user', select: 'name role' });
  const result = {};
  for (const event of events) {
    const owner = event.createdBy;
    const manage = req.user.role === 'admin' || req.user._id.equals(owner?._id);
    const rows = (event.teamRequests || []).filter(r => r.user);
    const mine = rows.find(r => req.user._id.equals(r.user._id));
    result[event._id] = {
      owner: owner?.name || 'Organizer',
      mine,
      requests: manage ? rows.filter(r => ['pending', 'approved'].includes(r.status)) : [],
      members: manage || mine?.status === 'approved'
        ? rows.filter(r => r.status === 'approved' && r.user.role === 'core').map(r => r.user.name) : [],
    };
  }
  res.json(result);
}

async function requestAccess(req, res) {
  const user = req.user._id;
  if (req.user.role !== 'core') return forbidden(res);
  const { reason = '', skills = '' } = req.body || {};
  if (!optional(reason, 500) || !optional(skills, 200)) {
    return res.status(400).json({ message: 'Use up to 500 characters for your reason and 200 for skills.' });
  }
  const event = await Event.findById(req.params.id).select('title createdBy +teamRequests');
  if (!event) return res.status(404).json({ message: 'Event not found' });
  if (user.equals(event.createdBy)) return forbidden(res);
  const prior = event.teamRequests?.find(r => user.equals(r.user));
  if (prior && ['pending', 'approved'].includes(prior.status)) return conflict(res);
  const row = {
    _id: new Types.ObjectId(), user, status: 'pending', requestedAt: new Date(),
    reason: reason.trim(), skills: skills.trim(), canEdit: false,
  };
  // A new id on resubmission prevents an old approval acting on a new request.
  const filter = { _id: event._id, createdBy: event.createdBy };
  if (prior) filter.teamRequests = { $elemMatch: { _id: prior._id, status: prior.status } };
  else filter['teamRequests.user'] = { $ne: user };
  const change = prior ? { $set: { 'teamRequests.$': row } } : { $push: { teamRequests: row } };
  if (!(await Event.updateOne(filter, change)).matchedCount) return conflict(res);
  notifyTeam(event.createdBy, event.id, req.user.name + ' requested to join ' + event.title + '.');
  notifyTeam(user, event.id, 'Request sent for ' + event.title + '.');
  res.status(201).json(row);
}

const actions = new Map([
  ['approve', ['pending', 'approved']],
  ['reject', ['pending', 'rejected']],
  ['cancel', ['pending', 'cancelled']],
  ['leave', ['approved', 'left']],
  ['remove', ['approved', 'removed']],
  ['permissions', ['approved', 'approved']],
]);

async function transition(req, res) {
  const { id, requestId, action } = req.params;
  if (!isStaff(req.user) || !actions.has(action)) return forbidden(res);
  const event = await Event.findById(id).select('title createdBy +teamRequests');
  const row = event?.teamRequests?.id(requestId);
  if (!row) return res.status(404).json({ message: 'Request not found' });
  const self = req.user._id.equals(row.user);
  const personal = action === 'cancel' || action === 'leave';
  if (personal ? !self : (self || !canManageResource(req.user, event))) return forbidden(res);
  const [from, status] = actions.get(action);
  if (row.status !== from) return conflict(res);
  const { decision = '', canEdit } = req.body || {};
  if (!optional(decision, 500) || (action === 'permissions' && typeof canEdit !== 'boolean')) {
    return res.status(400).json({ message: 'Check the permission or decision (maximum 500 characters).' });
  }
  if (status === 'approved' && !await User.exists({ _id: row.user, role: 'core' })) {
    return res.status(409).json({ message: 'Only a current Core Member can join the team.' });
  }
  const fields = {
    'teamRequests.$.status': status,
    'teamRequests.$.canEdit': action === 'permissions' && canEdit === true,
    'teamRequests.$.decision': action === 'reject' ? decision.trim() : '',
    'teamRequests.$.reviewedBy': req.user._id,
    'teamRequests.$.reviewedAt': new Date(),
  };
  const result = await Event.updateOne({
    _id: id, createdBy: event.createdBy,
    teamRequests: { $elemMatch: { _id: row._id, user: row.user, status: from } },
  }, { $set: fields });
  if (!result.matchedCount) return conflict(res);
  const outcome = action === 'permissions' ? (canEdit ? 'editing enabled' : 'editing disabled') : status;
  const note = event.title + ' - ' + (personal ? req.user.name + ' ' : 'team access ') + outcome + '.';
  notifyTeam(event.createdBy, id, note);
  notifyTeam(row.user, id, note);
  if (!self && !req.user._id.equals(event.createdBy)) notifyTeam(req.user._id, id, note);
  res.json({ status });
}

module.exports = { overview, requestAccess, transition };
