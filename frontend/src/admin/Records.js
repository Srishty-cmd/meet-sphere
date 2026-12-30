import { useEffect, useState } from 'react';
import axios from 'axios';
import { Award, ExternalLink, RefreshCw } from 'lucide-react';
import { API_BASE } from '../config';
import { authHeaders } from '../session';

const date = value => new Date(value).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});

function Analysis({ event }) {
  const [result,set] = useState('');
  async function analyze() {
    set('Analyzing…');
    try {
      const {data} = await axios.get(API_BASE+'/api/events/'+event+'/feedback/sentiment',{headers:authHeaders()});
      set(data.text);
    } catch { set('Analysis unavailable. Please try again.'); }
  }
  return <div className="ms-analysis">
    <button disabled={result === 'Analyzing…'} onClick={analyze}>Analyze event feedback</button>
    <p>Uses up to 50 responses across all ratings. When enabled, Gemini receives ratings and comment excerpts without account names.</p>
    <div role="status">{result}</div>
  </div>;
}

function Summary({ data, event, rating, choose }) {
  return <section className="ms-panel ms-review">
    <div><h2>Average rating</h2><strong>{data.average ?? '—'} <small>/ 5</small></strong>
      <p>{data.total} {data.total === 1 ? 'response' : 'responses'} across all ratings</p></div>
    <div>{[5,4,3,2,1].map(n => <button key={n} aria-label={'Filter '+n+' stars'} aria-pressed={rating === String(n)}
      onClick={() => choose(rating === String(n) ? '' : String(n))}>
      <span>{n} ★</span><progress max={data.total || 1} value={data.stars[n-1]}/><b>{data.stars[n-1]}</b>
    </button>)}</div>
    {event && data.total > 0 && <Analysis key={event} event={event}/>}
  </section>;
}

function Certificate({ row }) {
  return <article className="ms-between">
    <div><h3>{row.name}</h3><p>{row.title} · {row.dateLabel}</p><small>{row.kind} · Issued {date(row.createdAt)}</small></div>
    <div><b>{row.downloads ? row.downloads+' PDF '+(row.downloads === 1 ? 'request' : 'requests') : 'No recorded download'}</b>
      {row.lastDownloadedAt && <p>Last requested {new Date(row.lastDownloadedAt).toLocaleString()}</p>}
      <small>{row.code}</small></div>
    <a href={API_BASE+'/api/events/certificates/'+row.code+'/verify'} target="_blank" rel="noreferrer">Verify <ExternalLink size={14}/></a>
  </article>;
}

export default function Records({ section, version }) {
  const feedback = section === 'feedback';
  const [filters,setFilters] = useState({page:1});
  const [query,setQuery] = useState('');
  const [retry,refresh] = useState(0);
  const [state,set] = useState({});
  const change = (key,value) => setFilters(old => ({...old,[key]:value,page:1}));
  const url = API_BASE+'/api/admin/'+section+'?'+new URLSearchParams(filters);
  useEffect(() => {
    if (query === (filters.q || '')) return;
    const timer = setTimeout(() => setFilters(old => ({...old,q:query,page:1})),250);
    return () => clearTimeout(timer);
  },[query,filters.q]);
  useEffect(() => {
    const controller = new AbortController();
    axios.get(url,{headers:authHeaders(),signal:controller.signal})
      .then(({data}) => { if (!controller.signal.aborted) set({url,data}); })
      .catch(() => { if (!controller.signal.aborted) set({url,error:true}); });
    return () => controller.abort();
  },[url,retry,version]);
  const data = state.url === url && state.data;
  const pages = data && Math.max(1,Math.ceil(data.matched/data.size));
  return <div className="ms-records">
    <div className="ms-title ms-between"><div>
      <h1>{feedback ? 'Event feedback' : 'Certificate register'}</h1>
      <p>{feedback ? 'Review responses from checked-in participants at completed events.' : 'Certificates are issued when eligible recipients open Profile.'}</p>
    </div><div><button onClick={() => refresh(v => v+1)}><RefreshCw size={15}/> Refresh</button></div></div>
    <div className="ms-filters">{feedback ? <>
      <select aria-label="Feedback event" value={filters.event || ''} onChange={e => change('event',e.target.value)}>
        <option value="">All completed events</option>
        {state.data?.events.map(e => <option value={e.id} key={e.id}>{e.title} · {date(e.date)}</option>)}
      </select>
      <select aria-label="Filter ratings" value={filters.rating || ''} onChange={e => change('rating',e.target.value)}>
        <option value="">All ratings</option>{[5,4,3,2,1].map(n => <option key={n} value={n}>{n} ★</option>)}
      </select>
    </> : <>
      <input type="search" maxLength={120} aria-label="Search certificates" placeholder="Recipient, event or code" value={query} onChange={e => setQuery(e.target.value)}/>
      <select aria-label="Certificate type" value={filters.kind || ''} onChange={e => change('kind',e.target.value)}>
        <option value="">All types</option>{['Participation','Appreciation','Organization'].map(k => <option key={k}>{k}</option>)}
      </select>
      <select aria-label="Download status" value={filters.status || ''} onChange={e => change('status',e.target.value)}>
        <option value="">Any download status</option><option value="downloaded">PDF requested</option><option value="untracked">No recorded download</option>
      </select>
    </>}
    <button onClick={() => { setFilters({page:1}); setQuery(''); }}>Reset</button></div>
    {state.url !== url ? <p role="status">Loading records…</p> : state.error ? <p role="alert">Could not load records. Reset filters or refresh.</p> : <>
      {feedback ? <Summary data={data} event={filters.event} rating={filters.rating} choose={v => change('rating',v)}/>
        : <><div className="ms-stats">{[['Issued',data.total],['PDF requested',data.downloaded],['No recorded download',data.total-data.downloaded]].map(([label,n]) =>
          <section key={label}><div><Award size={20}/>{label}</div><strong>{n}</strong></section>)}</div>
          <p>Counts reflect search and type. Earlier downloads were not tracked. A PDF request does not confirm a saved file.</p></>}
      <section className="ms-panel"><h2>{feedback ? 'Responses' : 'Certificates'} ({data.matched})</h2>
        {data.rows.map((row,i) => feedback ? <article key={i}>
          <div className="ms-between"><h3>{row.title}</h3><b className="ms-stars">{row.rating} ★</b></div>
          <p>{row.comment || 'Rating only'}</p><small>{row.author || 'Anonymous'}</small>
        </article> : <Certificate key={row.code} row={row}/>)}
        {!data.rows.length && <p>No matching records.</p>}
        {(pages > 1 || filters.page > 1) && <div className="ms-between">
          <button disabled={filters.page <= 1} onClick={() => setFilters({...filters,page:filters.page-1})}>Previous</button>
          Page {filters.page} of {pages}
          <button disabled={filters.page >= pages} onClick={() => setFilters({...filters,page:filters.page+1})}>Next</button>
        </div>}
      </section>
    </>}
  </div>;
}
