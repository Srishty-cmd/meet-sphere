const Event = require('../models/Event');
const Feedback = require('../models/Feedback');
const Certificate = require('../models/Certificate');
const { endOf } = require('../utils/eventTime');

const size = 10;
function pageNumber(value = '1') {
  return typeof value === 'string' && /^[1-9]\d{0,6}$/.test(value) ? Number(value) : null;
}

async function feedback(req, res) {
  res.set('Cache-Control', 'private, no-store');
  const { event = '', rating = '' } = req.query;
  const page = pageNumber(req.query.page);
  if (!page || typeof event !== 'string' || !['','1','2','3','4','5'].includes(rating)) {
    return res.status(400).json({ message:'Invalid feedback filter.' });
  }
  const now = new Date();
  const events = await Event.find({ cancelledAt:null, date:{ $lte:now } })
    .select('title date durationMinutes').sort({ date:-1 }).lean();
  const completed = events.filter(e => endOf(e) <= now);
  const titles = new Map(completed.map(e => [String(e._id),e.title]));
  if (event && !titles.has(event)) return res.status(404).json({ message:'Event unavailable.' });
  const filter = { event:{ $in:completed.filter(e => !event || String(e._id) === event).map(e => e._id) } };
  const [counts, rows] = await Promise.all([
    Feedback.aggregate([
      { $match:filter },
      { $group:{ _id:'$rating', count:{ $sum:1 } } },
    ]),
    Feedback.find(rating ? { ...filter,rating:Number(rating) } : filter)
      .sort({ _id:-1 }).skip((page-1)*size).limit(size).select('event rating comment author -_id').lean(),
  ]);
  const stars = [0,0,0,0,0];
  for (const row of counts) stars[row._id-1] = row.count;
  const total = stars.reduce((a,b) => a+b,0);
  res.json({ size, total, stars, matched:rating ? stars[Number(rating)-1] : total,
    average:total ? +(stars.reduce((sum,n,i) => sum+n*(i+1),0)/total).toFixed(1) : null,
    events:completed.map(e => ({ id:e._id,title:e.title,date:e.date })),
    rows:rows.map(({event,...row}) => ({ ...row,title:titles.get(String(event)) })) });
}

async function certificates(req, res) {
  res.set('Cache-Control', 'private, no-store');
  const { q = '', kind = '', status = '' } = req.query;
  const page = pageNumber(req.query.page);
  if (!page || typeof q !== 'string' || q.length > 120 ||
      !['','Participation','Appreciation','Organization'].includes(kind) ||
      !['','downloaded','untracked'].includes(status)) {
    return res.status(400).json({ message:'Invalid certificate filter.' });
  }
  const filter = {};
  if (kind) filter.kind = kind;
  if (q.trim()) {
    const term = new RegExp(q.trim().replace(/[.*+?^$()|[\]\\]/g,'\\$&'),'i');
    filter.$or = [{ name:term },{ title:term },{ code:term }];
  }
  const match = { ...filter };
  if (status) match.downloads = status === 'downloaded' ? { $gt:0 } : { $not:{ $gt:0 } };
  const [total,downloaded,rows] = await Promise.all([
    Certificate.countDocuments(filter),
    Certificate.countDocuments({ ...filter, downloads:{ $gt:0 } }),
    Certificate.find(match).sort({ createdAt:-1,_id:-1 }).skip((page-1)*size).limit(size)
      .select('title name dateLabel kind code createdAt downloads lastDownloadedAt -_id').lean(),
  ]);
  res.json({ size,total,downloaded,matched:!status ? total : status === 'downloaded' ? downloaded : total-downloaded,rows });
}
module.exports = { feedback, certificates };
