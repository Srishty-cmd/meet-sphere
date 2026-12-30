const PDFDocument = require('pdfkit');
const metrics = { users:'New users', events:'Events created', bookings:'Dated bookings', hours:'Verified hours',
  scheduled:'Scheduled events', completed:'Completed events', registered:'Registered seats', attended:'Checked in' };
const notes = [
  'Bookings include promotions and exclude undated history. Withdrawals do not reverse bookings.',
  'Categories, completion and ratings use event start dates. Completion includes all scheduled events in the denominator.',
  'Seats and check-ins reflect current rosters of completed events only. Hours use verification dates.',
];
const rate = (n,d) => d ? Math.round(n/d*100)+'%' : 'N/A';
function rows({current:a,previous:b}) {
  return [...Object.keys(a).map(k => [metrics[k],a[k],b[k]]),
    ['Completion rate',rate(a.completed,a.scheduled),rate(b.completed,b.scheduled)],
    ['Attendance rate',rate(a.attended,a.registered),rate(b.attended,b.registered)]];
}
function csv(r) {
  const keys = Object.keys(r.series[0]);
  const records = [['MeetSphere',r.scope],['UTC',r.from,r.to],['Previous',r.previousFrom,r.previousTo],
    ['Metric','Current','Previous'],...rows(r),[],keys.map(k => metrics[k] || 'Period'),
    ...r.series.map(row => keys.map(k => row[k]))];
  for (const [label,data] of [['Category',r.categories],['Volunteer',r.volunteers]]) {
    records.push([], [label,label === 'Category' ? 'Events' : 'Verified hours'], ...data.map(x => [x.name,x.value]));
  }
  records.push([],['Stars','Ratings'],...r.stars.map((n,i) => [i+1,n]),...notes.map(text => [text]));
  function quote(value) {
    const text = String(value).replace(/"/g,'""');
    return '"' + (/^\s*[=+@-]/.test(text) ? "'" : '') + text + '"';
  }
  return '\uFEFF'+records.map(row => row.map(quote).join(',')).join('\r\n');
}

function pdf(r,output) {
  const doc = new PDFDocument({ size:'A4', margin:0 });
  doc.pipe(output);
  const ink = '#192544', muted = '#53617a', accent = '#5147d8';
  function write(value,x,y,size=11,color=ink,bold=false,width=500) {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color)
      .text(String(value),x,y,{width,height:size+5,ellipsis:true});
  }
  doc.rect(0,0,596,136).fill(ink);
  write('MEETSPHERE    /    ADMIN ANALYTICS',42,28,10,'#c4c1ff',true);
  write(r.scope,42,51,22,'white',true);
  write(r.from+'   to   '+r.to+'   UTC',42,95,12,'white');
  write('Performance',42,163,17,ink,true);
  write('Previous period    '+r.previousFrom+' to '+r.previousTo,310,168,10,muted);
  [['Metric','Current','Previous'],...rows(r)].forEach((row,i) => {
    const y = 201+i*27;
    if (!(i%2)) doc.rect(42,y-6,510,27).fill('#f2f4fa');
    row.forEach((v,j) => write(v,[53,316,444][j],y,11,j===1 ? accent : ink,!i || j===1,210));
  });
  write('Feedback by rating',42,522,15,ink,true);
  const total = r.stars.reduce((a,b)=>a+b,0);
  r.stars.forEach((n,i) => {
    const y = 560+(4-i)*24;
    write((i+1)+' / 5',42,y);
    doc.roundedRect(98,y,382,10,4).fill('#edf0f8');
    if (n) doc.rect(98,y,382*n/total,10).fill(accent);
    write(n,500,y);
  });
  write('Reading the report',42,706,12,ink,true);
  notes.forEach((line,i) => write(line,42,732+i*18,9,muted,false,515));
  doc.end();
}
module.exports = { csv,pdf };
