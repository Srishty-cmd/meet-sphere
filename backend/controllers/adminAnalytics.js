const User = require('../models/User');
const Event = require('../models/Event');
const Feedback = require('../models/Feedback');
const { endOf } = require('../utils/eventTime');
const { csv, pdf } = require('../utils/analyticsReports');

const DAY = 86400000;
const iso = time => new Date(time).toISOString().slice(0, 10);
const valid = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value)
  && Number.isFinite(Date.parse(value)) && iso(value) === value && value >= '1900-01-01';
const totals = () => ({ users:0, events:0, bookings:0, hours:0, scheduled:0, completed:0, registered:0, attended:0 });

function analyze(users, events, ratings, from, to, now) {
  const start = Date.parse(from);
  const stop = Date.parse(to) + DAY;
  const before = start - (stop - start);
  const current = totals(), previous = totals();
  const period = time => time >= start && time < stop ? current : time >= before && time < start ? previous : null;
  const precision = stop - start > 730 * DAY ? 4 : stop - start > 62 * DAY ? 7 : 10;
  const series = new Map(), categories = new Map(), hours = new Map();
  const bucket = time => iso(time).slice(0, precision);
  for (let t = start; t < stop; t += DAY) {
    const day = bucket(t);
    series.set(day, { day, users:0, events:0, bookings:0, registered:0, attended:0 });
  }
  function count(time, key, amount = 1) {
    const group = period(time);
    if (!group) return;
    group[key] += amount;
    if (group === current) series.get(bucket(time))[key] += amount;
  }
  const names = new Map(), participants = new Set(), legacy = new Map();
  for (const u of users) {
    count(u.createdAt, 'users');
    const id = String(u._id);
    names.set(id, u.name);
    if (u.role !== 'participant') continue;
    participants.add(id);
    if (u.participantEvent) {
      const key = String(u.participantEvent);
      if (!legacy.has(key)) legacy.set(key, []);
      legacy.get(key).push(id);
    }
  }
  for (const e of events) {
    count(e.createdAt, 'events');
    for (const [day, n] of Object.entries(e.bookingDays || {})) count(Date.parse(day), 'bookings', n);
    for (const task of e.work?.assignments || []) {
      const group = period(task.completedAt);
      if (!group || task.state !== 'Completed' || !(task.hours > 0)) continue;
      group.hours += task.hours;
      const key = String(task.assignee);
      if (group === current) hours.set(key, (hours.get(key) || 0) + task.hours);
    }
    const group = period(e.date);
    if (!group) continue;
    group.scheduled++;
    if (group === current) {
      const category = e.category || 'Other';
      categories.set(category, (categories.get(category) || 0) + 1);
    }
    if (e.cancelledAt || endOf(e) > now) continue;
    group.completed++;
    const roster = new Set(legacy.get(String(e._id)));
    for (const uid of e.participants || []) if (participants.has(String(uid))) roster.add(String(uid));
    const attended = new Set((e.checkIns || []).map(c => String(c.user)).filter(id => roster.has(id)));
    count(e.date, 'registered', roster.size);
    count(e.date, 'attended', attended.size);
  }
  for (const group of [current, previous]) group.hours = +group.hours.toFixed(2);
  const stars = [0,0,0,0,0];
  for (const r of ratings) if (Number.isInteger(r.rating) && r.rating >= 1 && r.rating <= 5) stars[r.rating - 1]++;
  return { from, to, previousFrom:iso(before), previousTo:iso(start - DAY), current, previous,
    series:[...series.values()], stars,
    categories:Array.from(categories, ([name,value]) => ({ name,value })).sort((a,b) => b.value-a.value),
    volunteers:Array.from(hours, ([id,value]) => ({ name:names.get(id) || 'Former volunteer', value:+value.toFixed(2) }))
      .sort((a,b) => b.value-a.value) };
}

module.exports = async (req, res) => {
  const { from, to, event, format = 'json' } = req.query;
  res.set('Cache-Control', 'private, no-store');
  if (!valid(from) || !valid(to) || from > to || Date.parse(to)-Date.parse(from) >= 3660*DAY ||
      !['json','csv','pdf'].includes(format) ||
      (event !== undefined && (typeof event !== 'string' || !/^[a-f\d]{24}$/i.test(event)))) {
    return res.status(400).json({ message:'Choose a valid event and up to 3,660 days.' });
  }
  const [users, events] = await Promise.all([
    User.find().select('name role createdAt participantEvent').lean(),
    Event.find(event ? { _id:event } : {}).select('title category date durationMinutes cancelledAt createdAt participants checkIns.user bookingDays work.assignments.assignee work.assignments.state work.assignments.hours work.assignments.completedAt').lean(),
  ]);
  if (event && !events.length) return res.status(404).json({ message:'Event unavailable.' });
  const ids = events.filter(e => e.date >= Date.parse(from) && e.date < Date.parse(to)+DAY).map(e => e._id);
  const ratings = await Feedback.find({ event:{ $in:ids } }).select('rating').lean();
  const report = analyze(users, events, ratings, from, to, new Date());
  report.scope = event ? events[0].title : 'All events';
  if (event) {
    for (const row of [report.current, report.previous, ...report.series]) delete row.users;
  }
  if (format === 'json') return res.json(report);
  res.attachment('meetsphere-' + from + '-' + to + '.' + format);
  if (format === 'csv') return res.type('text/csv').send(csv(report));
  pdf(report, res);
};
