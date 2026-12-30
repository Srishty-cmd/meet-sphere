const Event = require('../models/Event');
const User = require('../models/User');
const { getRoster, publicEvents } = require('../utils/eventRegistrations');
const { record } = require('../utils/activity');
const { publishEvent } = require('../utils/socketHub');
const { statusOf, duration } = require('../utils/eventTime');

async function load(id) {
  const event = await Event.findById(id).select('+teamRequests +teamVersion +work');
  if (!event) return null;
  const approved = (event.teamRequests || []).filter(r => r.status === 'approved');
  const [roster, people, [details]] = await Promise.all([
    getRoster(event),
    User.find({ _id:{ $in:[event.createdBy, ...event.waitlist, ...approved.map(r => r.user)] } }).select('name email role suspended'),
    publicEvents([event]),
  ]);
  const lookup = new Map(people.map(u => [u.id,u]));
  const members = approved.map(r => lookup.get(String(r.user))).filter(Boolean);
  const queue = event.waitlist.map(id => lookup.get(String(id))).filter(Boolean);
  return { event:details, status:statusOf(event), minutes:duration(event), owner:lookup.get(String(event.createdBy)),
    registrations:roster.filter(u => u.role === 'participant'), queue, members,
    version:event.teamVersion || 0, transfer:event.work?.transfer?.to };
}

async function detail(req,res) {
  const data = await load(req.params.id);
  if (!data) return res.sendStatus(404);
  res.set('Cache-Control','private, no-store').json(data);
}

async function report(req,res) {
  const data = await load(req.params.id);
  if (!data) return res.sendStatus(404);
  const { event, status, owner, members, registrations, queue } = data;
  const rows = [
    ['Event',event.title], ['Status',status], ['Start (UTC)',event.date.toISOString()],
    ['Location',event.location], ['Category',event.category], ['Capacity',event.capacity ?? 'Unlimited'],
    ['Registered',registrations.length], ['Checked in',registrations.filter(r => r.checkedIn).length],
    ['Waitlisted',queue.length], [], ['Name','Email','Role','Event access','Attendance or queue position'],
  ];
  if (owner) rows.push([owner.name,owner.email,owner.role,'Owner']);
  for (const u of members) rows.push([u.name,u.email,u.role,'Team']);
  for (const u of registrations) rows.push([u.name,u.email,u.role,'Registered',u.checkedIn ? 'Checked in' : 'Not checked in']);
  queue.forEach((u,i) => rows.push([u.name,u.email,u.role,'Waitlist',i+1]));
  const cell = value => {
    const text = String(value ?? '').replace(/"/g,'""');
    return '"' + (/^\s*[=+\-@]/.test(text) ? "'" : '') + text + '"';
  };
  res.set('Cache-Control','private, no-store').attachment('event-' + event._id + '.csv').type('text/csv')
    .send('\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n'));
}

async function transition(req,res) {
  const { action, reason } = req.body || {};
  const cancel = action === 'cancel';
  if ((!cancel && action !== 'archive') || (cancel && (typeof reason !== 'string' || !reason.trim() || reason.length > 300))) {
    return res.status(400).json({ message:'Choose an action and provide a cancellation reason of up to 300 characters.' });
  }
  const event = await Event.findById(req.params.id).select('+teamRequests');
  if (!event) return res.sendStatus(404);
  const allowed = cancel ? ['Upcoming','Live'] : ['Completed','Cancelled'];
  if (!allowed.includes(statusOf(event))) return res.status(409).json({ message:'This action is unavailable for the current event status.' });
  const updated = await Event.findOneAndUpdate({ _id:event._id, updatedAt:event.updatedAt, archivedAt:null },
    { $set:{ [cancel ? 'cancelledAt' : 'archivedAt']:new Date() }, $inc:{ teamVersion:1 }, $unset:{ 'work.transfer':1 } },
    { returnDocument:'after' }).select('+teamRequests');
  if (!updated) return res.status(409).json({ message:'Event changed. Refresh and try again.' });
  const [details] = await publicEvents([updated]);
  publishEvent(event.id,details);
  const recipients = [req.user._id, event.createdBy];
  if (cancel) {
    const legacy = await User.find({ participantEvent:event._id }).distinct('_id');
    recipients.push(...legacy,...event.participants,...event.waitlist,
      ...(event.teamRequests || []).filter(r => ['pending','approved'].includes(r.status)).map(r => r.user));
  }
  await record(updated,req.user,cancel ? 'Cancelled event - ' + reason.trim() : 'Archived event',recipients);
  res.json({ status:statusOf(updated) });
}
module.exports = { detail, report, transition };
