import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { ArrowDown, ArrowUp, ArrowUpDown, CalendarPlus, ChevronRight, Search } from 'lucide-react';
import { API_BASE } from '../config';
import { authHeaders } from '../session';
import EventDrawer from './EventDrawer';
import './events.css';

const statuses = ['All events','Upcoming','Live','Completed','Cancelled','Archived'];
const defaults = { status:'All events', query:'', category:'', from:'', until:'', sort:'date', order:1, page:1 };
const localDay = date => {
  const time = new Date(date);
  return new Date(+time - time.getTimezoneOffset()*60000).toISOString().slice(0,10);
};

export default function EventDirectory({ selected, teams, user }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(false);
  const [filters, setFilters] = useState(defaults);
  const [tick, update] = useState(0);
  const refresh = () => update(n => n+1);
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) update(n => n+1); },60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const request = new AbortController();
    axios.get(API_BASE + '/api/admin/overview?days=7', { headers:authHeaders(), signal:request.signal })
      .then(({data}) => { if (!request.signal.aborted) { setRows(data.rows); setError(false); } })
      .catch(() => { if (!request.signal.aborted) setError(true); });
    return () => request.abort();
  }, [teams.version,tick]);
  const change = values => setFilters(f => ({ ...f, page:1, ...values }));
  const { query, category, status, from, until, sort, order } = filters;
  const categories = [...new Set((rows || []).map(e => e.category))].sort();
  const filtered = (rows || []).filter(e =>
    [e.title,e.owner,e.location].join(' ').toLowerCase().includes(query.trim().toLowerCase()) &&
    (!category || category === e.category) && (!from || localDay(e.date) >= from) && (!until || localDay(e.date) <= until));
  const matches = state => state === statuses[0] ? filtered : filtered.filter(e => e.status === state);
  const results = [...matches(status)].sort((a,b) => order * (sort === 'registered' ? a.registered-b.registered :
    String(a[sort] || '').localeCompare(String(b[sort] || ''))));
  const pages = Math.max(1,Math.ceil(results.length/10));
  const page = Math.min(pages, filters.page);
  return <div className="ms-directory ms-events">
    <div className="ms-between ms-title">
      <div><h1>Events</h1><p>Manage schedules, teams and attendance across MeetSphere.</p></div>
      <Link to="/create"><CalendarPlus size={17}/> Create event</Link>
    </div>
    {error && <p role="alert">Could not refresh events. <button onClick={refresh}>Retry</button></p>}
    {!rows && !error && <p role="status">Loading events…</p>}
    {rows && <>
      <div className="ms-event-counts">{statuses.map(name =>
        <button key={name} aria-pressed={name === status} onClick={() => change({status:name})}>
          <span>{name}</span><strong>{matches(name).length}</strong>
        </button>)}</div>
      <section className="ms-panel">
        <div className="ms-filters">
          <label><Search size={16}/><input aria-label="Search events" type="search" placeholder="Event, owner or venue"
            value={query} onChange={e => change({query:e.target.value})}/></label>
          <select aria-label="Event category" value={category} onChange={e => change({category:e.target.value})}>
            <option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}
          </select>
          <div className="ms-date">From<input aria-label="From date" type="date" value={from} onChange={e => change({from:e.target.value})}/></div>
          <div className="ms-date">To<input aria-label="To date" type="date" min={from} value={until} onChange={e => change({until:e.target.value})}/></div>
          <button onClick={() => setFilters(defaults)}>Reset</button>
        </div>
        {from && until && from > until ? <p role="alert">Choose an end date on or after the start date.</p> :
          !results.length ? <div className="ms-zero" role="status"><CalendarPlus aria-hidden="true"/><strong>{rows.length ? "No matching events." : "No events yet."}</strong>{rows.length ? <button onClick={() => setFilters(defaults)}>Clear all filters</button> : <Link to="/create">Create your first event</Link>}</div> :
          <><div className="ms-directory-table"><table aria-label="Events"><thead><tr>
            {[['title','Event'],['owner','Owner'],['date','Starts'],['registered','Registrations']].map(([key,label]) => {
              const Icon = sort !== key ? ArrowUpDown : order === 1 ? ArrowUp : ArrowDown;
              return <th key={key} aria-sort={sort !== key ? 'none' : order === 1 ? 'ascending' : 'descending'}>
                <button onClick={() => change({sort:key,order:sort === key ? -order : 1})}>{label}<Icon size={14}/></button></th>;
            })}
            <th>Status</th><th aria-label="Details"/></tr></thead><tbody>
              {results.slice((page-1)*10,page*10).map(row => {
                const href = '/dashboard?view=events&event=' + row.id;
                return <tr key={row.id}>
                  <td><Link to={href}><span>{row.title}<small>{row.category} · {row.location}</small></span></Link></td>
                  <td>{row.owner || 'Unavailable'}</td>
                  <td>{new Date(row.date).toLocaleString(undefined,{ dateStyle:'medium', timeStyle:'short' })}</td>
                  <td>{row.registered} / {row.capacity ?? '∞'}<small>{row.waitlisted} waitlisted</small></td>
                  <td><span className={'ms-status '+row.status}>{row.status}</span></td>
                  <td><Link to={href} aria-label={'Manage ' + row.title}><ChevronRight size={18}/></Link></td>
                </tr>;
              })}
            </tbody></table></div>
            <div className="ms-between ms-pagination"><span>{results.length} {results.length === 1 ? 'event' : 'events'} · Page {page} of {pages}</span>
              <div className="ms-buttons"><button disabled={page === 1} onClick={() => change({page:page-1})}>Previous</button>
                <button disabled={page === pages} onClick={() => change({page:page+1})}>Next</button></div></div>
          </>}
      </section>
    </>}
    {selected && <EventDrawer key={selected} id={selected} teams={teams} user={user} refresh={refresh}/>}
  </div>;
}
