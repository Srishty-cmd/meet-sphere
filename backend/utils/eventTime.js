// Legacy date-only events were exported as all-day calendar entries.
function duration(event) {
  if (event.durationMinutes) return event.durationMinutes;
  const start = new Date(event.date);
  return start.getTime() % 86400000 === 0 ? 1440 : 120;
}
function endOf(event) {
  return new Date(new Date(event.date).getTime() + duration(event) * 60000);
}
function overlaps(a, b) {
  return new Date(a.date) < endOf(b) && new Date(b.date) < endOf(a);
}
function statusOf(event, now = new Date()) {
  if (event.archivedAt) return 'Archived';
  if (event.cancelledAt) return 'Cancelled';
  return new Date(event.date) > now ? 'Upcoming' : endOf(event) > now ? 'Live' : 'Completed';
}
module.exports = { statusOf, duration, endOf, overlaps };
