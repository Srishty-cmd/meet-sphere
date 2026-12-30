// Builds an RFC 5545 calendar file for one event. Event text is organizer
// supplied, so every text value is stripped of control characters and escaped,
// which stops a title or description from adding its own calendar fields.
const CRLF = '\r\n';

const clean = (value) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ');
const escapeText = (value) => clean(value)
  .replace(/\\/g, '\\\\')
  .replace(/\r\n|\r|\n/g, '\\n')
  .replace(/;/g, '\\;')
  .replace(/,/g, '\\,');

// Lines must be at most 75 octets; continuation lines start with one space.
function fold(line) {
  const parts = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const bytes = Buffer.byteLength(char);
    if (size + bytes > (parts.length ? 74 : 75)) {
      parts.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join(CRLF + ' ');
}

const stamp = (date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const dateOnly = (date) => stamp(date).slice(0, 8);

function buildIcs(event, { durationHours = 2 } = {}) {
  const start = new Date(event.date);
  const midnight = start.getUTCHours() === 0 && start.getUTCMinutes() === 0 && start.getUTCSeconds() === 0;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MeetSphere//Events//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.id}@meetsphere`,
    `DTSTAMP:${stamp(new Date(event.updatedAt ?? start))}`,
  ];
  if (midnight && !event.durationMinutes) {
    lines.push(`DTSTART;VALUE=DATE:${dateOnly(start)}`, `DTEND;VALUE=DATE:${dateOnly(new Date(start.getTime() + 24 * 3600 * 1000))}`);
  } else {
    lines.push(`DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(start.getTime() + (event.durationMinutes ?? durationHours * 60) * 60000))}`);
  }
  lines.push(
    `SUMMARY:${escapeText(event.title)}`,
    `LOCATION:${escapeText(event.location)}`,
    `DESCRIPTION:${escapeText(event.description)}`,
    'END:VEVENT',
    'END:VCALENDAR'
  );
  return lines.map(fold).join(CRLF) + CRLF;
}

const fileName = (title) => `${String(title ?? 'event').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'event'}.ics`;

module.exports = { buildIcs, fileName };
