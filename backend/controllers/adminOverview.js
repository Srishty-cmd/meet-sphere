const Event = require('../models/Event');
const User = require('../models/User');
const { Activity } = require('../utils/activity');
const { statusOf } = require('../utils/eventTime');

module.exports = async (req, res) => {
  const days = Number(req.query.days || 30);
  if (![7, 30, 90].includes(days)) return res.status(400).json({ message: 'Choose 7, 30 or 90 days.' });
  const now = new Date();
  const [users, events, recent] = await Promise.all([
    User.find().select('name role participantEvent').lean(),
    Event.find().select('title category location date durationMinutes cancelledAt archivedAt capacity waitlist participants checkIns.user createdBy bookingDays teamRequests.status')
      .sort({ date: 1 }).lean(),
    Activity.find({ reminder: { $exists: false } }).select('title action actor createdAt').sort({ createdAt: -1 }).limit(5).lean(),
  ]);
  const names = new Map(users.map(u => [String(u._id), u.name]));
  const roles = { admin: 0, core: 0, volunteer: 0, participant: 0 };
  const attendees = new Set();
  const legacy = new Map();
  for (const person of users) {
    roles[person.role]++;
    if (person.role !== 'participant') continue;
    const id = String(person._id);
    attendees.add(id);
    if (person.participantEvent) {
      const key = String(person.participantEvent);
      if (!legacy.has(key)) legacy.set(key, []);
      legacy.get(key).push(id);
    }
  }
  const totals = { users: users.length, events: events.length, live: 0, registrations: 0, pending: 0,
    checkedIn: 0, completedSeats: 0 };
  const trend = {};
  for (let i = days - 1; i >= 0; i--) trend[new Date(+now - i * 86400000).toISOString().slice(0, 10)] = 0;
  const categories = new Map();
  const rows = events.map(e => {
    const id = String(e._id);
    const roster = new Set(legacy.get(id));
    for (const person of e.participants || []) if (attendees.has(String(person))) roster.add(String(person));
    const checkedIn = new Set((e.checkIns || []).map(c => String(c.user)).filter(uid => roster.has(uid))).size;
    const status = statusOf(e, now);
    const pending = e.cancelledAt || e.archivedAt ? 0 : (e.teamRequests || []).filter(r => r.status === 'pending').length;
    if (status === 'Live') totals.live++;
    if (status === 'Completed' || (e.archivedAt && !e.cancelledAt)) {
      totals.checkedIn += checkedIn;
      totals.completedSeats += roster.size;
    }
    totals.pending += pending;
    if (!e.cancelledAt) totals.registrations += roster.size;
    for (const [day, count] of Object.entries(e.bookingDays || {})) {
      if (Object.hasOwn(trend, day)) trend[day] += count;
    }
    categories.set(e.category, (categories.get(e.category) || 0) + 1);
    return { id, category:e.category, location:e.location, capacity:e.capacity, waitlisted:e.waitlist?.length || 0, cancelled:!!e.cancelledAt,
      title: e.title, date: e.date, owner: names.get(String(e.createdBy)), status, pending, registered: roster.size, checkedIn };
  });
  res.set('Cache-Control', 'private, no-store').json({
    totals, roles, recent, rows, trend: Object.entries(trend).map(([day, count]) => ({ day, count })),
    categories: Array.from(categories, ([name, count]) => ({ name, count })).sort((a,b) => b.count - a.count),
  });
};
