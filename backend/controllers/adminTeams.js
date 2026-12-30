const Event = require('../models/Event');
const User = require('../models/User');
const { statusOf } = require('../utils/eventTime');

module.exports = async function adminTeams(req, res) {
  const events = await Event.find().select(
    'title date durationMinutes cancelledAt archivedAt createdBy teamVersion teamRequests teamDecisions work.transfer'
  ).sort({ date:-1 }).lean();
  const ids = new Set();
  for (const event of events) {
    if (event.createdBy) ids.add(String(event.createdBy));
    if (event.work?.transfer?.to) ids.add(String(event.work.transfer.to));
    for (const r of event.teamRequests || []) {
      ids.add(String(r.user));
      if (r.reviewedBy) ids.add(String(r.reviewedBy));
    }
    for (const d of event.teamDecisions || []) {
      ids.add(String(d.actor));
      ids.add(String(d.user));
    }
  }
  const people = await User.find({ _id:{ $in:[...ids] } }).select('name role suspended').lean();
  const users = new Map(people.map(p => [String(p._id), p]));
  const person = id => users.get(String(id));
  const name = id => person(id)?.name || 'Missing account';

  const teams = events.map(event => {
    const owner = person(event.createdBy);
    const issue = !owner ? 'Missing owner' : owner.suspended ? 'Suspended owner' :
      !['admin','core'].includes(owner.role) ? 'Owner role changed' : '';
    const closed = !!(event.cancelledAt || event.archivedAt);
    const requests = [], members = [];
    const history = (event.teamDecisions || []).map(d => ({
      id:d._id, request:d.request, applicant:name(d.user), kind:d.kind, status:d.status,
      actor:name(d.actor), at:d.at, note:d.note, escalated:d.escalated,
    }));
    const recorded = new Set(history.map(d => String(d.request)));
    for (const r of event.teamRequests || []) {
      const account = person(r.user);
      const kind = r.kind || 'core';
      const row = { id:r._id, user:r.user, applicant:name(r.user), kind, department:r.department,
        unavailable:!account || !!account.suspended || account.role !== kind };
      if (r.status === 'pending' && !closed) requests.push({
        ...row, reason:r.reason, skills:r.skills, availability:r.availability, requestedAt:r.requestedAt,
        escalatedAt:r.escalatedAt, escalationNote:r.escalationNote,
      });
      if (r.status === 'approved') members.push({ ...row, canEdit:r.canEdit, canCoordinate:r.canCoordinate });
      // Older records keep only the latest known state. Do not infer a reviewer from a permissions edit.
      if (!recorded.has(String(r._id)) && ['approved','rejected','removed'].includes(r.status)) {
        history.push({ id:r._id, request:r._id, applicant:row.applicant, kind, status:r.status,
          actor:r.status === 'approved' ? 'Earlier membership' : name(r.reviewedBy),
          at:r.status === 'approved' ? null : r.reviewedAt, note:r.decision });
      }
    }
    const offer = event.work?.transfer;
    const target = person(offer?.to);
    const transfer = !closed && offer?.to ? {
      name:name(offer.to), at:offer.at, unavailable:!target || !!target.suspended || target.role !== 'core',
    } : null;
    return { id:event._id, title:event.title, date:event.date, status:statusOf(event), closed,
      owner:name(event.createdBy), ownerId:event.createdBy, issue, transfer, requests, members, history,
      version:event.teamVersion || 0 };
  });
  res.set('Cache-Control','private, no-store').json(teams);
};
