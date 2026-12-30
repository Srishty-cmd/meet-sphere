import { useState, useEffect } from 'react';
import axios from 'axios';
import { Download, FileText } from 'lucide-react';
import { Area, Bar, CartesianGrid, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { API_BASE } from '../config';
import { authHeaders } from '../session';

const day = 86400000;
const iso = time => new Date(time).toISOString().slice(0,10);
const presets = { 1:'Today', 7:'Last 7 days', 30:'Last 30 days', 365:'Last 365 days', custom:'Custom dates' };
const metrics = { bookings:'Bookings', users:'New users', events:'Events created', hours:'Verified hours' };
const colors = ['#685fe3','#0da592','#e9a13b','#3087d9','#c765aa','#8391aa'];
const rate = (n,d) => d ? Math.round(100*n/d)+'%' : '—';

function Trend({ data, metric }) {
  const attendance = !metric;
  return <div className="ms-chart"><ResponsiveContainer width="100%" height="100%">
    <ComposedChart data={data} margin={{ top:12,right:14,left:-20 }}>
      <defs><linearGradient id="trendFill" x2="0" y2="1">
        <stop stopColor={colors[0]} stopOpacity=".32"/><stop offset="100%" stopColor={colors[0]} stopOpacity=".01"/>
      </linearGradient></defs>
      <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 4"/>
      <XAxis dataKey="day" minTickGap={20} stroke="var(--muted)" tickLine={false} axisLine={false}
        tickFormatter={value => value.length === 10 ? value.slice(5) : value}/>
      <YAxis allowDecimals={false} stroke="var(--muted)" axisLine={false} tickLine={false}/>
      <Tooltip contentStyle={{ background:'var(--paper)',borderColor:'var(--line)',borderRadius:10 }}/>
      {attendance ? ['registered','attended'].map((k,i) => <Bar key={k} dataKey={k} name={i ? 'Checked in' : 'Registered'}
        fill={colors[i]} maxBarSize={34} radius={[4,4,0,0]} isAnimationActive={false}/>)
        : <Area dataKey={metric} name={metrics[metric]} stroke={colors[0]} strokeWidth={2.5} fill="url(#trendFill)"
          type="monotone" dot={data.length < 12} isAnimationActive={false}/>}
    </ComposedChart>
  </ResponsiveContainer></div>;
}

function Breakdown({ label, items, max, unit='' }) {
  return <div className="ms-breakdown" role="region" aria-label={label} tabIndex={0}>{items.map(({name,value},i) => <div key={i}>
    <div className="ms-between"><span>{name}</span><b>{value}{unit}</b></div>
    <progress aria-label={name} max={max || 1} value={value}/>
  </div>)}</div>;
}

function Categories({ items, total }) {
  let cursor = 0;
  const slices = items.map(({value},i) => {
    const start = cursor;
    cursor += value/total*100;
    return colors[i%colors.length]+' '+start+'% '+cursor+'%';
  });
  return <section className="ms-panel"><h2>Event categories</h2>
    <div className="ms-ring" style={{background:total ? 'conic-gradient('+slices.join(',')+')' : 'var(--line)'}}>
      <div><strong>{total}</strong>Scheduled</div></div>
    <div className="ms-breakdown" tabIndex={items.length ? 0 : undefined} role="region" aria-label="Category totals">{items.map(({name,value},i) => <div key={name} className="ms-between">
      <span><i style={{background:colors[i%colors.length]}}/>{name}</span><b>{value}</b></div>)}</div>
  </section>;
}

function Results({ report }) {
  const { current:c, previous, series, volunteers, categories, stars } = report;
  const [metric,setMetric] = useState('bookings');
  const ratings = stars.reduce((a,b) => a+b,0);
  const keys = Object.keys(metrics).filter(k => k in c);
  return <>
    <p>Compared with {report.previousFrom} – {report.previousTo} UTC</p>
    <div className="ms-stats">{keys.map(k => <section key={k}>
      <h3>{metrics[k]}</h3><strong>{c[k].toLocaleString()}</strong>
      <small>Previously {previous[k].toLocaleString()}</small></section>)}</div>
    <div className="ms-grid">
      <section className="ms-panel">
        <div className="ms-between"><h2>Growth over time</h2>
          <select aria-label="Growth metric" value={metric} onChange={e => setMetric(e.target.value)}>
            {keys.filter(k => k !== 'hours').map(k => <option key={k} value={k}>{metrics[k]}</option>)}
          </select></div>
        <Trend data={series} metric={metric}/>
        <small>Bookings include waitlist promotions. Older bookings without dates are missing. Withdrawals do not reduce the trend.</small>
      </section>
      <Categories items={categories} total={c.scheduled}/>
      <section className="ms-panel"><div className="ms-between"><h2>Attendance</h2>
        <strong>{rate(c.attended,c.registered)}</strong></div>
        <p><i style={{background:colors[0]}}/>{c.registered} registered　<i style={{background:colors[1]}}/>{c.attended} checked in</p>
        {c.registered ? <Trend data={series}/> : <p>No registrations for completed events in this period.</p>}
        <small>Current rosters of completed events, grouped by event start.</small>
      </section>
      <section className="ms-panel"><h2>Event completion</h2>
        <strong>{rate(c.completed,c.scheduled)}</strong>
        <Breakdown label="Completed events" items={[{name:'Completed',value:c.completed}]} max={c.scheduled}/>
        <p>Out of {c.scheduled} scheduled events, including upcoming and cancelled events.</p>
        <small>Previous period　{rate(previous.completed,previous.scheduled)}</small>
      </section>
      <section className="ms-panel"><h2>Volunteer contributions</h2><p>Hours by verification date</p>
        {volunteers.length ? <Breakdown label="Verified hours by volunteer" items={volunteers} max={volunteers[0].value} unit=" h"/> : <p>No hours verified in this period.</p>}
      </section>
      <section className="ms-panel"><h2>Feedback ratings</h2><p>{ratings} ratings by event start date</p>
        <Breakdown label="Ratings by star count" items={stars.map((value,i) => ({name:(i+1)+' ★',value})).reverse()} max={ratings}/>
      </section>
    </div>
  </>;
}

export default function Analytics({ version, events }) {
  const [days,setDays] = useState('30');
  const [event,setEvent] = useState('');
  const [start,setStart] = useState(iso(Date.now()-29*day));
  const [end,setEnd] = useState(iso(Date.now()));
  const [state,set] = useState({});
  const [retry,refresh] = useState(0);
  const [download,setDownload] = useState('');
  const from = days === 'custom' ? start : iso(Date.now()-(days-1)*day);
  const to = days === 'custom' ? end : iso(Date.now());
  const valid = from && to && from <= to && Date.parse(to)-Date.parse(from) < 3660*day;
  const url = valid ? API_BASE+'/api/admin/analytics?from='+from+'&to='+to+(event ? '&event='+event : '') : '';
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    axios.get(url,{headers:authHeaders(),signal:controller.signal})
      .then(({data}) => { if (!controller.signal.aborted) set({url,data}); })
      .catch(() => { if (!controller.signal.aborted) set({url,error:true}); });
    return () => controller.abort();
  },[url,version,retry]);
  const report = url === state.url && state.data;
  async function save(format) {
    setDownload('busy');
    try {
      const {data} = await axios.get(url+'&format='+format,{headers:authHeaders(),responseType:'blob'});
      const link = document.createElement('a');
      link.href = URL.createObjectURL(data);
      link.download = 'meetsphere-'+from+'-'+to+'.'+format;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href),30000);
      setDownload('');
    } catch { setDownload('error'); }
  }
  return <div className="ms-analytics">
    <div className="ms-title ms-between"><div><h1>Analytics & reports</h1><p>{from} – {to} UTC</p></div>
      <div>{['csv','pdf'].map((f,i) => <button key={f} disabled={!report || download === 'busy'} onClick={() => save(f)}>
        {i ? <FileText size={16}/> : <Download size={16}/>}{i ? 'PDF summary' : 'Export CSV'}</button>)}</div>
    </div>
    {download === 'error' && <p role="alert">Download failed. Try again.</p>}
    <div className="ms-filters">
      <select aria-label="Report period" value={days} onChange={e => setDays(e.target.value)}>
        {Object.entries(presets).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select>
      {days === 'custom' && <><label>From <input type="date" min="1900-01-01" value={start} onChange={e => setStart(e.target.value)}/></label>
        <label>To <input type="date" min="1900-01-01" value={end} onChange={e => setEnd(e.target.value)}/></label></>}
      <select aria-label="Report event" value={event} onChange={e => setEvent(e.target.value)}>
        <option value="">All events</option>{events.map(e => <option key={e._id} value={e._id}>{e.title} · {iso(e.date)}</option>)}</select>
    </div>
    {!url ? <p role="alert">Choose an ordered range of up to 3,660 days.</p>
      : state.url !== url ? <p role="status">Loading report…</p>
      : state.error ? <p role="alert">Unable to load report. <button onClick={() => refresh(v => v+1)}>Retry</button></p>
      : <Results key={event} report={report}/>}
  </div>;
}
