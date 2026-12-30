import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { Activity, ArrowUpRight, CalendarDays, CalendarPlus, CheckCheck, ChevronRight, Clock3,
  RefreshCw, Ticket, Users } from 'lucide-react';
import { AreaChart, Area, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { API_BASE } from '../config';
import { authHeaders } from '../session';

const roles = { participant: 'Participants', volunteer: 'Volunteers', core: 'Core members', admin: 'Admins' };
const colors = ['#635bde','#13ad98','#f1a34a','#8593ba'];
const format = value => value.toLocaleString();
const date = value => new Date(value).toLocaleDateString(undefined,{ day:'numeric', month:'short', timeZone:'UTC' });
const metrics = [
  ['users','Total users',Users,'#584ecb'],
  ['events','Total events',CalendarDays,'#2672cd'],
  ['live','Live events',Activity,'#038478'],
  ['registrations','Registrations',Ticket,'#9749cf'],
  ['attendance','Attendance',CheckCheck,'#288154'],
  ['pending','Pending requests',Clock3,'#c87312'],
];
function Distribution({ data }) {
  const entries = Object.entries(roles);
  let cursor = 0;
  const slices = entries.map(([key],i) => {
    const start = cursor;
    cursor += data.roles[key] / Math.max(1,data.totals.users) * 100;
    return colors[i] + ' ' + start + '% ' + cursor + '%';
  });
  return <section className="ms-panel">
    <h2>User distribution</h2>
    <div className="ms-ring" style={{background:data.totals.users ? 'conic-gradient(' + slices.join(',') + ')' : 'var(--line)'}}>
      <div><strong>{format(data.totals.users)}</strong>Users</div>
    </div>
    {entries.map(([key,label],i) => <div key={key} className="ms-key">
      <i style={{background:colors[i]}}/>{label}<strong>{format(data.roles[key])}</strong></div>)}
  </section>;
}

function Trend({ data, days, change }) {
  const sum = data.trend.reduce((s,r) => s+r.count,0);
  return <section className="ms-panel">
    <div className="ms-between"><h2>Registration trends</h2>
      <select aria-label="Registration range" value={days} onChange={e => change(+e.target.value)}>
        {[7,30,90].map(n => <option value={n} key={n}>Last {n} days</option>)}
      </select>
    </div>
    <p>{format(sum)} new registrations · UTC</p>
    {sum ? <div className="ms-chart">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data.trend} margin={{ left:-18, right:20, top:15 }}>
          <defs><linearGradient id="ms-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6860ea" stopOpacity={0.36}/><stop offset="100%" stopColor="#6860ea" stopOpacity={0.02}/>
          </linearGradient></defs>
          <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 4"/>
          <XAxis dataKey="day" tickFormatter={date} minTickGap={24} axisLine={false} tickLine={false} tickMargin={9} stroke="var(--muted)"/>
          <YAxis allowDecimals={false} axisLine={false} tickLine={false} stroke="var(--muted)"/>
          <Tooltip labelFormatter={date} contentStyle={{ background:'var(--paper)', borderColor:'var(--line)', borderRadius:10 }}/>
          <Area dataKey="count" name="Registrations" stroke="#766df5" strokeWidth={3} type="monotone" fill="url(#ms-area)" isAnimationActive={false}/>
        </AreaChart>
      </ResponsiveContainer>
    </div> : <div className="ms-zero"><Ticket aria-hidden="true"/><strong>No new registrations in this period</strong><small>Try a longer range to see earlier bookings.</small></div>}
    <small>Older bookings without dates count toward totals only. Leaving an event does not erase the booking from this chart.</small>
  </section>;
}

const filters = {
  events: () => true, upcoming:r => r.status === 'Upcoming', live:r => r.status === 'Live',
  registrations:r => !r.cancelled && r.registered > 0, attendance:r => !r.cancelled && ['Completed','Archived'].includes(r.status), pending:r => r.pending > 0,
};
function EventList({ data, filter, reset }) {
  const rows = data.rows.filter(filters[filter]);
  const title = filter === 'upcoming' ? 'Upcoming events' : metrics.find(m => m[0] === filter)[1];
  return <section className="ms-panel" id="ms-events" tabIndex={-1} aria-label={title}>
    <div className="ms-between"><h2>{title}</h2>
      {filter === 'upcoming' ? <Link to="/dashboard?view=events">View all</Link> : <button onClick={reset}>Reset</button>}
    </div>
    {!rows.length ? <p>No matching events.</p> :
      <div className="ms-scroll"><table><thead><tr><th>Event</th><th>Owner</th><th>Registered</th>
        <th>{filter === 'attendance' ? 'Checked in' : filter === 'pending' ? 'Pending' : 'Status'}</th></tr></thead>
        <tbody>{(filter === 'upcoming' ? rows.slice(0,5) : rows).map(r => <tr key={r.id}>
          <td><Link to={'/dashboard?view=events&event='+r.id}>{r.title}</Link>
            <small>{new Date(r.date).toLocaleString(undefined,{ dateStyle:'medium',timeStyle:'short' })}</small></td>
          <td>{r.owner || 'Unavailable'}</td><td>{r.registered}</td>
          <td>{filter === 'attendance' ? r.checkedIn : filter === 'pending' ? r.pending : <span className={'ms-status '+r.status}>{r.status}</span>}</td>
        </tr>)}</tbody></table></div>}
  </section>;
}

export default function Overview({ version, preferences }) {
  const [override, change] = useState(null);
  const days = override ?? preferences?.days ?? 30;
  const interval = preferences?.refresh ?? 60;
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [refresh, update] = useState(0);
  const [filter, select] = useState('upcoming');
  useEffect(() => {
    if (!interval) return;
    const timer = setInterval(() => { if (!document.hidden) update(n => n+1); }, interval*1000);
    return () => clearInterval(timer);
  }, [interval]);
  useEffect(() => {
    const controller = new AbortController();
    axios.get(API_BASE + '/api/admin/overview?days=' + days, { headers:authHeaders(), signal:controller.signal })
      .then(res => { if (!controller.signal.aborted) { setData(res.data); setError(false); } })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [days, version, refresh]);
  const totals = data?.totals;
  const values = totals && { ...totals, attendance:totals.completedSeats
    ? Math.round(totals.checkedIn/totals.completedSeats*100) + '%' : '—' };
  function focus(key) {
    select(key);
    const panel = document.getElementById('ms-events');
    panel.focus({preventScroll:true});
    panel.scrollIntoView({block:'center'});
  }
  return <>
    <div className="ms-between ms-title">
      <div><h1>Dashboard overview</h1><p>Platform activity across all teams</p></div>
      <div><button aria-label="Refresh overview" onClick={() => update(n => n+1)}><RefreshCw size={17}/></button>
        <Link to="/create"><CalendarPlus size={17}/>Create event</Link></div>
    </div>
    {error && <p role="alert">Could not refresh the overview. {data && 'Showing the last available data.'} <button onClick={() => update(n => n+1)}>Retry</button></p>}
    {!error && !data && <div className="ms-loading" role="status">Loading overview...<div className="ms-stats" aria-hidden="true">{metrics.map(([key]) => <div key={key}/>)}</div></div>}
    {data && <>
      <div className="ms-stats">{metrics.map(([key,label,Icon,color]) => {
        const stat = <><div><i style={{'--tone':color}}><Icon size={19}/></i><ArrowUpRight size={16}/></div>
          <span>{label}</span><strong>{format(values[key])}</strong></>;
        return key === 'users' ? <Link key={key} to="/dashboard?view=users">{stat}</Link> :
          <button key={key} title={key === 'attendance' ? 'Check-ins at completed events' : label} onClick={() => focus(key)}>{stat}</button>;
      })}</div>
      <div className="ms-grid">
        <Trend data={data} days={days} change={change}/><Distribution data={data}/>
        <EventList data={data} filter={filter} reset={() => select('upcoming')}/>
        <section className="ms-panel"><div className="ms-between"><h2>Recent activity</h2>
          <Link aria-label="View activity log" to="/dashboard?view=activity"><ChevronRight size={18}/></Link></div>
          {!data.recent.length && <p>No recent activity.</p>}
          {data.recent.map(r => <div className="ms-log" key={r._id}><strong>{r.actor}</strong> · {r.action}
            <small>{r.title} · {new Date(r.createdAt).toLocaleDateString()}</small></div>)}
        </section>
        <section className="ms-panel"><h2>Event categories</h2>
          {!data.categories.length && <p>No events yet.</p>}
          {data.categories.map(c => <div className="ms-bar" key={c.name}>{c.name}
            <progress value={c.count} max={data.categories[0].count} aria-label={c.name}/>{c.count}</div>)}
        </section>
      </div>
    </>}
  </>;
}
