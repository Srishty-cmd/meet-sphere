const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');
const Event = require('../models/Event');
const { endOf } = require('../utils/eventTime');
const { certificatePdf } = require('../utils/certificatePdf');

const schema = new mongoose.Schema({
  code: { type: String, unique: true }, recipient: mongoose.ObjectId, event: mongoose.ObjectId,
  name: String, title: String, dateLabel: String, kind: String,
}, { timestamps: true });
schema.index({ recipient: 1, event: 1 }, { unique: true });
const Certificate = mongoose.model('Certificate', schema);

function eligible(event, user) {
  if (endOf(event) > new Date()) return null;
  if (user.role === 'participant' && event.checkIns.some(c => c.user.equals(user._id))) return 'Participation';
  if (user.role === 'volunteer' && event.work?.assignments.some(t =>
    t.state === 'Completed' && t.assignee?.equals(user._id) && t.hours > 0)) return 'Appreciation';
  const organizer = event.teamRequests?.some(r => r.kind === 'core' && r.status === 'approved' &&
    r.user.equals(user._id) && r.requestedAt <= endOf(event));
  if (['core', 'admin'].includes(user.role) && (event.createdBy.equals(user._id) || organizer)) return 'Organization';
  return null;
}

// Issue once when the recipient opens Profile. The record survives later event edits.
async function list(req, res) {
  const user = req.user;
  const events = await Event.find({ cancelledAt:null, date: { $lte: new Date() }, $or: [
    { createdBy: user._id }, { 'teamRequests.user': user._id }, { 'checkIns.user': user._id },
    { 'work.assignments.assignee': user._id },
  ] }).select('title date durationMinutes createdBy checkIns +teamRequests +work');
  for (const event of events) {
    const kind = eligible(event, user);
    if (!kind) continue;
    const key = { recipient: user._id, event: event._id };
    const dateLabel = event.date.toLocaleDateString('en-GB', { timeZone: process.env.EVENT_TIMEZONE || 'Asia/Kolkata', dateStyle: 'long' });
    await Certificate.updateOne(key, { $setOnInsert: {
      ...key, code: randomUUID(), kind, dateLabel, name: user.name, title: event.title,
    } }, { upsert: true });
  }
  res.json(await Certificate.find({ recipient: user._id }).select('title name kind dateLabel code -_id').sort({ createdAt: -1 }));
}

async function download(req, res) {
  const item = await Certificate.findOne({ code: req.params.code, recipient: req.user._id });
  if (!item) return res.status(404).json({ message: 'Certificate unavailable' });
  const data = await certificatePdf(item);
  res.set('Cache-Control', 'private, no-store').attachment('MeetSphere-' + item.code + '.pdf').send(data);
}

const escape = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
async function verify(req, res) {
  const item = await Certificate.findOne({ code: req.params.code });
  res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" });
  if (!item) return res.status(404).type('text').send('No matching MeetSphere certificate.');
  res.type('html').send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>MeetSphere certificate</title><style>body{font:17px/1.5 system-ui;background:#191b40;color:#191b40;padding:6vw}main{max-width:570px;margin:auto;padding:5vw;border-radius:18px;background:#fffcf5;overflow-wrap:anywhere}strong{color:#14624c}h1{font-family:Georgia,serif}</style>
    <main>MeetSphere &nbsp; / &nbsp; <strong>Verified certificate</strong><h1>${escape(item.name)}</h1>
    <p>Certificate of ${escape(item.kind)}</p><h2>${escape(item.title)}</h2><p>${escape(item.dateLabel)}</p>
    <p>Compare these details with the PDF.</p><code>${escape(item.code)}</code></main></html>`);
}
module.exports = { list, download, verify };
