const { Types } = require('mongoose');
const Event = require('../models/Event');
const User = require('../models/User');
const { isStaff, canManageResource } = require('../utils/roles');
const { boundedText } = require('../utils/input');
const { record } = require('../utils/activity');
const eligible = user => isStaff(user) || user.role === 'volunteer';
const volunteer = r => r.kind === 'volunteer';

const conflict = res => res.status(409).json({ message: 'This request changed. Check the latest team status.' });
const forbidden = res => res.status(403).json({ message: 'You cannot perform this team action.' });
const optional = (s, max) => boundedText(s, max, { allowEmpty: true });

// Only the requester, owner and admin can see an application or decision.
async function overview(req, res) {
  if (!eligible(req.user)) return forbidden(res);
  const events = await Event.find().select('createdBy cancelledAt archivedAt +teamRequests +work')
    .populate('createdBy', 'name').lean();
  await Event.populate(events, { path: 'teamRequests.user', select: 'name role' });
  const result = {};
  for (const event of events) {
    const owner = event.createdBy;
    const manage = req.user.role === 'admin' || req.user._id.equals(owner?._id);
    const rows = (event.teamRequests || []).filter(r => r.user);
    if (req.user.role !== 'admin') {
      for (const row of rows) if (!req.user._id.equals(row.user._id)) delete row.escalationNote;
    }
    const mine = rows.find(r => req.user._id.equals(r.user._id));
    const approved = mine?.status === 'approved' && (mine.kind || 'core') === req.user.role;
    const coordinator = manage || (approved && req.user.role === 'core' && mine.canCoordinate);
    result[event._id] = {
      coordinator: !!coordinator,
      departments: event.work?.departments || [],
      transfer: (manage || String(event.work?.transfer?.to) === req.user.id) ? event.work?.transfer : undefined,
      owner: owner?.name || 'Organizer',
      mine,
      requests: coordinator && !event.cancelledAt && !event.archivedAt ? rows.filter(r => (manage || volunteer(r)) && ['pending', 'approved'].includes(r.status)) : [],
      members: manage || approved
        ? rows.filter(r => r.status === 'approved' && r.user.role === (r.kind || 'core')).map(r => r.user.name) : [],
    };
  }
  res.json(result);
}

async function requestAccess(req, res) {
  const user = req.user._id;
  if (!['core', 'volunteer'].includes(req.user.role)) return forbidden(res);
  const { reason = '', skills = '', contact = '', experience = '', availability = '', department = '' } = req.body || {};
  if (req.user.role === 'volunteer' && (!boundedText(availability, 200) || !optional(contact, 150) ||
      !optional(experience, 500) || !optional(department, 80))) {
    return res.status(400).json({ message: 'Add your availability and check the application fields.' });
  }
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
    kind: req.user.role,
    ...(req.user.role === 'volunteer' && { contact: contact.trim() || req.user.email, experience: experience.trim(), availability: availability.trim(), department: department.trim() }),
    reason: reason.trim(), skills: skills.trim(), canEdit: false,
  };
  // A new id on resubmission prevents an old approval acting on a new request.
  const filter = { cancelledAt:null, archivedAt:null, _id: event._id, createdBy: event.createdBy };
  if (prior) filter.teamRequests = { $elemMatch: { _id: prior._id, status: prior.status } };
  else filter['teamRequests.user'] = { $ne: user };
  const change = prior ? { $set: { 'teamRequests.$': row } } : { $push: { teamRequests: row } };
  change.$inc = { teamVersion: 1 };
  if (!(await Event.updateOne(filter, change)).matchedCount) return conflict(res);
  const reviewers = req.user.role === 'volunteer' ? (event.teamRequests || [])
    .filter(r => r.kind === 'core' && r.status === 'approved' && r.canCoordinate).map(r => r.user) : [];
  await record(event, req.user, 'requested ' + req.user.role + ' access', [event.createdBy, user, ...reviewers]);
  res.status(201).json(row);
}

async function escalate(req, res) {
  if (!['core','volunteer'].includes(req.user.role)) return forbidden(res);
  const note = req.body?.note;
  if (!boundedText(note,500)) return res.status(400).json({ message:'Provide a reason of up to 500 characters.' });
  const event = await Event.findOneAndUpdate({
    _id:req.params.id, cancelledAt:null, archivedAt:null,
    teamRequests:{ $elemMatch:{ _id:req.params.requestId, user:req.user._id, kind:req.user.role,
      status:'pending', escalatedAt:null } },
  }, {
    $set:{ 'teamRequests.$.escalatedAt':new Date(), 'teamRequests.$.escalationNote':note.trim() },
    $inc:{ teamVersion:1 },
  },{ returnDocument:'after' }).select('title');
  if (!event) return conflict(res);
  const admins = await User.distinct('_id',{ role:'admin', suspended:{ $ne:true } });
  await record(event, req.user, 'Requested admin review of a team application', [req.user._id, ...admins]);
  res.json({ status:'pending', escalated:true });
}

const actions = new Map([
  ['approve', ['pending', 'approved']],
  ['reject', ['pending', 'rejected']],
  ['cancel', ['pending', 'cancelled']],
  ['leave', ['approved', 'left']],
  ['remove', ['approved', 'removed']],
  ['coordination', ['approved', 'approved']],
  ['permissions', ['approved', 'approved']],
]);

async function transition(req, res) {
  const { id, requestId, action } = req.params;
  if (action === 'escalate') return escalate(req,res);
  if (!eligible(req.user) || !actions.has(action)) return forbidden(res);
  const event = await Event.findById(id).select('title createdBy +teamRequests +work +teamVersion');
  const row = event?.teamRequests?.id(requestId);
  if (!row) return res.status(404).json({ message: 'Request not found' });
  const self = req.user._id.equals(row.user);
  const personal = action === 'cancel' || action === 'leave';
  const delegated = volunteer(row) && req.user.role === 'core' && event.teamRequests.some(r =>
    r.user.equals(req.user._id) && !volunteer(r) && r.status === 'approved' && r.canCoordinate);
  if (volunteer(row) && ['permissions', 'coordination'].includes(action)) return forbidden(res);
  if (personal ? !self : (self || !(canManageResource(req.user, event) || delegated))) return forbidden(res);
  const [from, status] = actions.get(action);
  if (row.status !== from || (req.body?.version !== undefined && req.body.version !== (event.teamVersion || 0))) {
    return conflict(res);
  }
  const { decision = '', canEdit, canCoordinate } = req.body || {};
  if (!optional(decision, 500) || (action === 'coordination' && typeof canCoordinate !== 'boolean') || (action === 'permissions' && typeof canEdit !== 'boolean')) {
    return res.status(400).json({ message: 'Check the permission or decision (maximum 500 characters).' });
  }
  if (status === 'approved' && !await User.exists({ _id: row.user, role: row.kind || 'core', suspended:{ $ne:true } })) {
    return res.status(409).json({ message: 'The applicant is unavailable or their role has changed.' });
  }
  const fields = {
    'teamRequests.$[target].status': status,
    'teamRequests.$[target].canEdit': action === 'permissions' ? canEdit : action === 'coordination' && !!row.canEdit,
    'teamRequests.$[target].canCoordinate': action === 'coordination' ? canCoordinate : action === 'permissions' && !!row.canCoordinate,
    'teamRequests.$[target].decision': action === 'reject' ? decision.trim() : '',
    'teamRequests.$[target].reviewedBy': req.user._id,
    'teamRequests.$[target].reviewedAt': new Date(),
  };
  const change = { $set: fields, $inc: { teamVersion: 1 } };
  if (['approve','reject','remove'].includes(action)) {
    change.$push = { teamDecisions: {
      request:row._id, user:row.user, kind:row.kind || 'core', status,
      actor:req.user._id, at:new Date(), note:decision.trim(), escalated:!!row.escalatedAt,
    } };
  }
  if (['left', 'removed'].includes(status) && !volunteer(row)) {
    if (row.user.equals(event.work?.transfer?.to)) change.$unset = { 'work.transfer': 1 };
  }
  const result = await Event.updateOne({
    cancelledAt:null, archivedAt:null, teamVersion: event.teamVersion ?? null,
    _id: id, createdBy: event.createdBy,
    teamRequests: { $elemMatch: { _id: row._id, user: row.user, status: from } },
  }, change, { arrayFilters: [{ 'target._id': row._id }] });
  if (!result.matchedCount) return conflict(res);
  if (['left', 'removed'].includes(status)) await require('../utils/eventChannels').evictEvent(id, row.user);
  const outcome = action === 'coordination' ? (canCoordinate ? 'coordination enabled' : 'coordination disabled') :
    action === 'permissions' ? (canEdit ? 'editing enabled' : 'editing disabled') : status;
  const target = await User.findById(row.user).select('name');
  const reviewers = volunteer(row) ? event.teamRequests.filter(r => r.kind === 'core' && r.status === 'approved' && r.canCoordinate).map(r => r.user) : [];
  const admins = row.escalatedAt && from === 'pending'
    ? await User.distinct('_id',{ role:'admin', suspended:{ $ne:true } }) : [];
  await record(event, req.user, personal ? outcome + ' team membership' : outcome + ' - ' + target?.name, [event.createdBy, row.user, req.user._id, ...reviewers, ...admins]);
  res.json({ status });
}

module.exports = { overview, requestAccess, transition };
