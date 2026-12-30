const mongoose = require('mongoose');
const User = require('../models/User');
const Event = require('../models/Event');
const { ROLES, isStaff } = require('../utils/roles');
const { Activity, record } = require('../utils/activity');
const { disconnectUser } = require('../utils/socketHub');
const { endOf } = require('../utils/eventTime');

const { once } = require('node:events');
const fields = 'name email role suspended createdAt updatedAt';
function csvCell(value) {
  let text = String(value ?? '');
  if (/^\s*[=+\-@]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

async function listUsers(req, res) {
  const { q = '', role, status, sort = 'createdAt', direction = 'desc', format } = req.query;
  const page = Number(req.query.page || 1);
  const size = Number(req.query.size || 10);
  if (typeof q !== 'string' || q.length > 150 || (role && !ROLES.includes(role)) ||
      (status && !['active','suspended'].includes(status)) || !['name','role','createdAt'].includes(sort) ||
      !['asc','desc'].includes(direction) || !Number.isSafeInteger(page) || page < 1 || page > 1000000 ||
      ![5,10,25,50].includes(size)) return res.status(400).json({ message: 'Invalid directory filters.' });
  const filter = {};
  if (role) filter.role = role;
  if (status) filter.suspended = status === 'suspended' ? true : { $ne: true };
  if (q.trim()) {
    const match = new RegExp(q.trim().replace(/[.*+?^$()|[\]{}\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: match }, { email: match }];
  }
  res.set('Cache-Control','private, no-store');
  const query = User.find(filter).select(fields).sort({ [sort]: direction === 'asc' ? 1 : -1, _id: 1 })
    .collation({ locale: 'en', strength: 2 });
  if (format === 'csv') {
    res.attachment('meetsphere-users.csv').type('text/csv');
    res.write('\uFEFFName,Email,Role,Status,Joined\r\n');
    const streamClosed = new AbortController();
    res.once('close', () => streamClosed.abort());
    for await (const u of query.cursor()) {
      if (res.destroyed) break;
      const ready = res.write([u.name, u.email, u.role, u.suspended ? 'Suspended' : 'Active', u.createdAt?.toISOString()]
        .map(csvCell).join(',') + '\r\n');
      if (!ready) {
        try { await once(res, 'drain', { signal: streamClosed.signal }); }
        catch (error) { if (streamClosed.signal.aborted) return; throw error; }
      }
    }
    return res.end();
  }
  // Preserve the original unpaginated response for existing clients.
  if (!Object.keys(req.query).length) return res.json(await query);
  const total = await User.countDocuments(filter);
  const current = Math.min(page, Math.max(1, Math.ceil(total / size)));
  const rows = await query.skip((current - 1) * size).limit(size);
  res.json({ total, page: current, rows });
}

async function userHistory(req, res) {
  const user = await User.findById(req.params.id).select(fields + ' participantEvent');
  if (!user) return res.status(404).json({ message: 'Account not found.' });
  const id = user._id;
  const [events, activity] = await Promise.all([
    Event.find({ $or: [{ createdBy:id }, { participants:id }, { _id:user.participantEvent || null },
      { waitlist:id }, { 'teamRequests.user':id }, { 'work.assignments.assignee':id }, { 'checkIns.user':id }] })
      .select('title date createdBy participants waitlist checkIns.user teamRequests.user teamRequests.status work.assignments')
      .sort({ date:-1 }),
    Activity.find({ $or:[{ actorId:id }, { title:'Account roles', recipients:id }, { title:'Account status', recipients:id }] })
      .select('title action actor createdAt').sort({ createdAt:-1 }).limit(20),
  ]);
  const history = events.map(e => {
    const verified = (e.work?.assignments || []).filter(t => t.assignee?.equals(id) && t.state === 'Completed');
    const team = e.teamRequests?.find(r => r.user.equals(id));
    const status = e.createdBy.equals(id) ? 'Owner' : e.checkIns.some(c => c.user.equals(id)) ? 'Checked in' :
      e.participants.includes(id) || e._id.equals(user.participantEvent) ? 'Registered' :
      e.waitlist.includes(id) ? 'Waitlisted' : team ? 'Team request · ' + team.status : 'Assigned';
    return { id:e.id, title:e.title, date:e.date, status, tasks:verified.length,
      hours:verified.reduce((sum,t) => sum + (t.hours || 0), 0) };
  });
  const { participantEvent, ...profile } = user.toObject();
  res.set('Cache-Control','private, no-store').json({ profile, history, activity });
}

// Serialize administrative writes across API processes, including on standalone MongoDB.
// The fixed unique ID rejects a competing lease. Expiry allows crash recovery.
const AccessLock = mongoose.model('AccessLock', new mongoose.Schema({ _id:String, until:Date, holder:mongoose.ObjectId }));
async function change(req, res, field, value) {
  const id = req.params.id;
  if (req.user._id.equals(id)) return res.status(400).json({ message:'You cannot modify your own access.' });
  const holder = new mongoose.Types.ObjectId();
  try {
    await AccessLock.findOneAndUpdate({ _id:'accounts', until:{ $lte:new Date() } },
      { $set:{ holder, until:new Date(Date.now()+30000) } }, { upsert:true, returnDocument:'after' });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message:'Another administrator is making changes. Try again.' });
    throw err;
  }
  try {
    const actor = await User.exists({ _id:req.user._id, role:'admin', suspended:{ $ne:true } });
    if (!actor) return res.sendStatus(403);
    const target = await User.findById(id).select(fields + ' participantEvent');
    if (!target) return res.status(404).json({ message:'Account not found.' });
    if (req.body.expected !== undefined && req.body.expected !== target[field]) {
      return res.status(409).json({ message:'Account changed. Reopen the profile and review it.' });
    }
    if (target[field] === value) return res.json(await User.findById(id).select(fields));
    if (field === 'role') {
      if (isStaff(target) && !isStaff({ role:value }) && await Event.exists({ createdBy:id, archivedAt:null, cancelledAt:null })) {
        return res.status(409).json({ message:'Transfer event ownership before removing organizer access.' });
      }
      if (target.role === 'participant') {
        const seats = await Event.find({ cancelledAt:null, $or:[{ participants:id }, { waitlist:id }, { _id:target.participantEvent || null }] })
          .select('date durationMinutes');
        if (seats.some(e => endOf(e) > new Date())) return res.status(409).json({
          message:'Resolve active bookings and waitlist places before changing this participant’s role.',
        });
      }
    }
    // The verified actor remains an active admin distinct from the target.
    const updated = await User.findOneAndUpdate({ _id:id, updatedAt:target.updatedAt },
      { $set:{ [field]:value }, $inc:{ sessionVersion:1 } }, { returnDocument:'after', runValidators:true }).select(fields);
    if (!updated) return res.status(409).json({ message:'Account changed. Reopen the profile and try again.' });
    disconnectUser(id);
    const roleChange = field === 'role';
    const action = roleChange ? 'Changed ' + target.name + ' from ' + target.role + ' to ' + value :
      (value ? 'Suspended ' : 'Reactivated ') + target.name;
    await record({ title:roleChange ? 'Account roles' : 'Account status' }, req.user, action, [target._id, req.user._id]);
    return res.json(updated);
  } finally {
    await AccessLock.deleteOne({ _id:'accounts', holder });
  }
}

function updateUserRole(req,res) {
  if (!ROLES.includes(req.body?.role)) return res.status(400).json({ message:'Invalid role.' });
  return change(req,res,'role',req.body.role);
}
function updateStatus(req,res) {
  if (typeof req.body?.suspended !== 'boolean') return res.status(400).json({ message:'Invalid account status.' });
  return change(req,res,'suspended',req.body.suspended);
}
module.exports = { listUsers, userHistory, updateUserRole, updateStatus };
