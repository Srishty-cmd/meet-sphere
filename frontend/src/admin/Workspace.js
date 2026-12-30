import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { Download, RefreshCw } from 'lucide-react';
import { authHeaders } from '../session';
import { API_BASE } from '../config';

const base = API_BASE + '/api/admin/';
export function useWorkspace(id) {
  const [state,set] = useState({});
  const [retry,reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    axios.get(base+'settings',{headers:authHeaders(),signal:controller.signal})
      .then(({data}) => { if (!controller.signal.aborted) set({...data,id}); })
      .catch(() => { if (!controller.signal.aborted) set({error:true,id}); });
    return () => controller.abort();
  },[id,retry]);
  return { ...(state.id === id ? state : {}), retry:() => reload(n => n+1),
    update:values => set(old => ({...old,...values})) };
}

export function Settings({ workspace }) {
  if (workspace.error) return <p role="alert">Could not load settings. <button onClick={workspace.retry}>Retry</button></p>;
  if (!workspace.preferences) return <p role="status">Loading settings…</p>;
  return <SettingsForms workspace={workspace}/>;
}

function SettingsForms({ workspace }) {
  const [prefs,set] = useState(workspace.preferences);
  const [hours,change] = useState(workspace.reminderHours);
  const [message,show] = useState('');
  const [busy,lock] = useState(false);
  async function save(event,personal) {
    event.preventDefault();
    lock(true);
    show('');
    try {
      const {data} = await axios.patch(base+(personal ? 'preferences' : 'reminders'),
        personal ? prefs : {reminderHours:hours},{headers:authHeaders()});
      workspace.update(personal ? {preferences:data} : data);
      show(personal ? 'Preferences saved.' : 'Platform reminders updated.');
    } catch { show('Unable to save changes. Please try again.'); }
    finally { lock(false); }
  }
  return <div className="ms-records ms-workspace">
    <h1>Settings</h1><p>Personal preferences follow your admin account across devices.</p>
    <form className="ms-panel" onChange={() => show('')} onSubmit={e => save(e,true)}>
      <h2>Dashboard & notifications</h2>
      <div className="ms-filters">
        <label>Default registration range<select value={prefs.days} onChange={e => set({...prefs,days:+e.target.value})}>
          {[7,30,90].map(n => <option key={n} value={n}>Last {n} days</option>)}</select></label>
        <label>Overview auto-refresh<select value={prefs.refresh} onChange={e => set({...prefs,refresh:+e.target.value})}>
          {[0,30,60,120].map(n => <option key={n} value={n}>{n ? n+' seconds' : 'Manual only'}</option>)}</select></label>
      </div>
      {[['badge','Show unread count on the bell'],['unreadOnly','Show only unread notifications in the inbox']].map(([key,label]) =>
        <label key={key}><input type="checkbox" checked={prefs[key]} onChange={e => set({...prefs,[key]:e.target.checked})}/>{label}</label>)}
      <button disabled={busy}>Save preferences</button>
    </form>
    <form className="ms-panel" onChange={() => show('')} onSubmit={e => save(e,false)}>
      <h2>Platform reminders</h2>
      <p>Applies to all participants with registered or saved events. Already sent reminders are never repeated for the same start time.</p>
      <div className="ms-filters"><label>Send reminders before event start
        <select value={hours} onChange={e => change(+e.target.value)}>
          {[1,6,12,24].map(n => <option key={n} value={n}>{n} {n === 1 ? 'hour' : 'hours'}</option>)}
        </select></label></div>
      <button disabled={busy || hours === workspace.reminderHours}>Update platform reminders</button>
    </form>
    <p role="status">{message}</p>
  </div>;
}

const blank = {q:'',actor:'',type:'',from:'',to:''};
export function ActivityLog({version}) {
  const [draft,edit] = useState(blank);
  const [filters,apply] = useState({...blank,page:1});
  const [state,set] = useState({});
  const [retry,refresh] = useState(0);
  const url = base+'activity?'+new URLSearchParams(filters);
  useEffect(() => {
    const controller = new AbortController();
    axios.get(url,{headers:authHeaders(),signal:controller.signal})
      .then(({data}) => { if (!controller.signal.aborted) set({url,data}); })
      .catch(() => { if (!controller.signal.aborted) set({url,error:true}); });
    return () => controller.abort();
  },[url,version,retry]);
  const data = state.url === url ? state.data : null;
  const invalid = draft.from && draft.to && draft.from > draft.to;
  function download() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data.rows,null,2)],{type:'application/json'}));
    link.download = 'activity-page-'+filters.page+'.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),30000);
  }
  return <div className="ms-records ms-workspace">
    <div className="ms-between ms-title"><div><h1>Activity log</h1><p>Search recorded actions across the platform. Dates use UTC.</p></div>
      <div><button aria-label="Refresh activity" onClick={() => refresh(n => n+1)}><RefreshCw size={16}/></button>
        <button onClick={download} disabled={!data?.rows.length}><Download size={16}/>Export page</button></div></div>
    <form className="ms-panel ms-filters" onSubmit={e => {e.preventDefault(); if (!invalid) apply({...draft,page:1});}}>
      <label>Category<select value={draft.type} onChange={e => edit({...draft,type:e.target.value})}>
        {Object.entries({'':'All activity',admin:'Admin actions',accounts:'Account changes',settings:'Platform settings',events:'Events',reminders:'Reminders'})
          .map(([key,label]) => <option value={key} key={key}>{label}</option>)}</select></label>
      {[['q','Title or action'],['actor','Actor'],['from','From'],['to','To']].map(([key,label]) =>
        <label key={key}>{label}<input type={['from','to'].includes(key) ? 'date' : 'search'} maxLength={100}
          value={draft[key]} onChange={e => edit({...draft,[key]:e.target.value})}/></label>)}
      <button disabled={!!invalid}>Apply filters</button><button type="button" onClick={() => {edit(blank);apply({...blank,page:1});}}>Reset</button>
    </form>
    {invalid && <p role="alert">The end date must be on or after the start date.</p>}
    {filters.type === 'admin' && <p>Older records without a role are omitted except for account changes.</p>}
    {state.url !== url ? <p role="status">Loading activity…</p> : state.error ? <p role="alert">Unable to load activity. Reset filters or refresh.</p> :
      <section className="ms-panel"><h2>{data.total} matching {data.total === 1 ? 'record' : 'records'}</h2>
        {data.rows.map(r => <article key={r._id}>
          <div className="ms-between"><h3>{r.event ? <Link to={'/dashboard?view=events&event='+r.event}>{r.title}</Link> : r.title}</h3>
            <small>{new Date(r.createdAt).toUTCString()}</small></div>
          <p><b>{r.actor}{r.actorRole && ' ('+r.actorRole+')'}</b> · {r.action}</p>
        </article>)}
        {(filters.page > 1 || data.total > data.size) && <div className="ms-between">
          <button disabled={filters.page === 1} onClick={() => apply({...filters,page:filters.page-1})}>Previous</button>
          Page {filters.page} of {Math.ceil(data.total/data.size)}
          <button disabled={filters.page*data.size >= data.total} onClick={() => apply({...filters,page:filters.page+1})}>Next</button>
        </div>}
      </section>}
  </div>;
}
