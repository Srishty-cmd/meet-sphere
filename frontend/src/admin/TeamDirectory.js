import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { ArrowRightLeft, ChevronRight, CircleAlert, Clock3, History, RefreshCw, Search, ShieldAlert, UsersRound, X } from 'lucide-react';
import { API_BASE } from '../config';
import { authHeaders } from '../session';
import { getErrorMessage } from '../apiErrors';
import './teams.css';

const panels = [
  ['Teams', UsersRound], ['Pending', Clock3], ['Escalated', ShieldAlert],
  ['Transfers', ArrowRightLeft], ['Owner issues', CircleAlert], ['Decisions', History],
];
const kindLabel = kind => kind === 'volunteer' ? 'Volunteer' : 'Core Member';
const date = value => value ? new Date(value).toLocaleDateString(undefined,{dateStyle:'medium'}) : 'Date unavailable';
const labels = { approve:'Approve request', reject:'Reject request', remove:'Remove member',
  recover:'Take ownership', 'cancel-transfer':'Withdraw offer' };

function TeamDrawer({ team, initial, focus, user, close, refresh }) {
  const ref = useRef(null);
  const [tab, select] = useState(initial);
  const [action, ask] = useState(null);
  const [message, notify] = useState('');
  const [error, fail] = useState('');
  const [busy, saving] = useState(false);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const first = rows => [...rows].sort((a,b) => Number(b.id === focus) - Number(a.id === focus));
  const owner = team.ownerId === (user.id || user._id);
  const base = API_BASE + '/api/events/' + team.id;
  function prepare(op, row) {
    ask({ op, row, version:team.version });
    fail('');
    notify('');
    ref.current.scrollTop = 0;
  }
  async function submit(e) {
    e.preventDefault();
    const note = new FormData(e.currentTarget).get('note').trim();
    const { op, row, version } = action;
    if (!note && op !== 'cancel-transfer') return fail('Enter a reason to continue.');
    saving(true);
    fail('');
    try {
      const options = { headers:authHeaders() };
      if (row) await axios.patch(base+'/requests/'+row.id+'/'+op, { decision:note, version }, options);
      else await axios.post(base+'/work/'+op, { version, reason:note }, options);
      notify(({approve:'Request approved.',reject:'Request rejected.',remove:'Member removed.',
        recover:'Ownership recovered.','cancel-transfer':'Ownership offer withdrawn.'})[op]);
      ask(null);
      refresh();
    } catch (err) {
      fail(getErrorMessage(err,'Could not make this change.'));
      refresh();
    } finally { saving(false); }
  }
  const application = action?.row;
  return <dialog ref={ref} className="ms-drawer ms-team-drawer" aria-label="Team details" onCancel={close}>
    <div>
      <div className="ms-between"><h2>Team details</h2><button aria-label="Close team details" onClick={close}><X size={18}/></button></div>
      <h2>{team.title}</h2>
      <p>{team.owner} · {team.status} · {date(team.date)}</p>
      <Link to={'/dashboard?view=events&event='+team.id}>Open event</Link>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {action ? <form onSubmit={submit}>
        <h3>{labels[action.op]}{application ? ' · '+application.applicant : ''}</h3>
        {action.op === 'recover' && <p>You will become the owner. Any outstanding ownership offer will close.</p>}
        {action.op === 'remove' && <p>This ends team and private channel access immediately.</p>}
        {action.op === 'cancel-transfer' ? <p>Withdraw the offer to {team.transfer?.name}? The owner will stay the same.</p> :
          <label>{action.op === 'reject' ? 'Reason shared with the applicant' :
            action.op === 'recover' ? 'Reason shared in event activity' : 'Reason for the admin record'}
            <textarea required rows={4} maxLength={action.op === 'recover' ? 200 : 500} name="note"/></label>}
        {team.version !== action.version && <p role="alert">The team changed. Go back to review the latest information.</p>}
        <div className="ms-buttons">
          <button disabled={busy} type="button" onClick={() => {ask(null);fail('');}}>Go back</button>
          <button className="primary" disabled={busy || team.closed || team.version !== action.version}>Confirm change</button>
        </div>
      </form> : <>
        <div className="ms-buttons">{['Members','Requests','Ownership','Decisions'].map(t =>
          <button key={t} aria-pressed={tab===t} onClick={() => { select(t); notify(''); }}>{t}</button>)}</div>
        {team.closed && <p>Closed event · Read only</p>}
        {tab === 'Members' && <section>
          <h3>Organizer</h3><p>{team.owner} {team.issue && ' · '+team.issue}</p>
          {!team.members.length && <p>No additional members.</p>}
          {team.members.map(r => <article key={r.id}>
            <strong>{r.applicant}</strong> · {kindLabel(r.kind)}
            <p>{r.unavailable ? 'Account unavailable or role changed' : r.kind === 'core' ?
              [r.canEdit ? 'Can edit' : 'View only',r.canCoordinate && 'Can coordinate'].filter(Boolean).join(' · ') :
              r.department || 'No department assigned'}</p>
            {!team.closed && <button className="danger" onClick={() => prepare('remove',r)}>Remove member</button>}
          </article>)}
        </section>}
        {tab === 'Requests' && <section>
          <h3>Pending applications</h3>
          {!team.requests.length && <p>No pending applications.</p>}
          {first(team.requests).map(r => <article key={r.id} className={r.id === focus ? 'ms-focused' : ''}>
            <strong>{r.applicant}</strong> · {kindLabel(r.kind)}
            <p>{date(r.requestedAt)} · {r.escalatedAt ? 'Escalated' : 'Pending'}</p>
            {r.escalationNote && <blockquote>Admin review · {r.escalationNote}</blockquote>}
            {r.reason && <p>{r.reason}</p>}
            {r.skills && <p>Skills · {r.skills}</p>}
            {r.department && <p>Department · {r.department}</p>}
            {r.availability && <p>Availability · {r.availability}</p>}
            {r.unavailable && <p>Account unavailable or role changed</p>}
            {r.escalatedAt || owner || team.issue ? <div className="ms-buttons">
              {!r.unavailable && <button className="primary" onClick={() => prepare('approve',r)}>Approve request</button>}
              <button onClick={() => prepare('reject',r)}>Reject request</button>
            </div> : <p>Awaiting organizer review.</p>}
          </article>)}
        </section>}
        {tab === 'Ownership' && <section>
          <h3>{team.issue || 'Current organizer'}</h3><p>{team.owner}</p>
          {team.issue && !team.closed && <button onClick={() => prepare('recover')}>Take ownership</button>}
          {team.transfer ? <article>
            <strong>Offer to {team.transfer.name}</strong><p>{date(team.transfer.at)} · {team.transfer.unavailable ? 'Recipient unavailable' : 'Awaiting acceptance'}</p>
            <button onClick={() => prepare('cancel-transfer')}>Withdraw offer</button>
          </article> : <p>No outstanding ownership offer.</p>}
        </section>}
        {tab === 'Decisions' && <section>
          <h3>Decision history</h3>
          {!team.history.length && <p>No recorded decisions.</p>}
          {first([...team.history].reverse()).map(r => <article key={r.id} className={r.id === focus ? 'ms-focused' : ''}>
            <strong>{r.applicant}</strong> · {kindLabel(r.kind)} · {r.status}
            <p>{r.actor} · {date(r.at)}{r.escalated && ' · Escalated'}</p>
            {r.note && <p>{r.note}</p>}
          </article>)}
        </section>}
      </>}
    </div>
  </dialog>;
}

function entries(teams, view) {
  return teams.flatMap(team => {
    const base = {team, key:team.id, title:team.title, person:team.owner, at:team.date};
    if (view === 'Teams') return [{...base, info:team.members.length+' members · '+team.requests.length+' pending', badge:team.status}];
    if (view === 'Owner issues') return team.issue && !team.closed ? [{...base,info:team.issue,badge:'Needs review'}] : [];
    if (view === 'Transfers') return team.transfer ? [{...base,person:team.transfer.name,info:'From '+team.owner,
      badge:team.transfer.unavailable ? 'Unavailable' : 'Offered',at:team.transfer.at}] : [];
    const history = view === 'Decisions';
    return (history ? team.history : team.requests).filter(r => view !== 'Escalated' || r.escalatedAt).map(r => ({
      ...base, focus:r.id, key:team.id+r.id, person:r.applicant, kind:r.kind, info:kindLabel(r.kind),
      at:history ? r.at : r.escalatedAt || r.requestedAt, badge:history ? r.status : r.escalatedAt ? 'Escalated' : 'Pending',
    }));
  });
}

export default function TeamDirectory({ version, user }) {
  const [teams,setTeams] = useState(null);
  const [error,fail] = useState(false);
  const [tick,update] = useState(0);
  const [view,pick] = useState('Teams');
  const [query,search] = useState('');
  const [kind,filter] = useState('');
  const [decision,outcome] = useState('');
  const [selected,open] = useState(null);
  const [page,go] = useState(1);
  const refresh = () => update(n=>n+1);
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) update(n=>n+1); },30000);
    return () => clearInterval(timer);
  },[]);
  useEffect(() => {
    const controller = new AbortController();
    axios.get(API_BASE+'/api/admin/teams',{headers:authHeaders(),signal:controller.signal}).then(({data}) => {
      if (!controller.signal.aborted) { setTeams(data); fail(false); }
    }).catch(() => { if (!controller.signal.aborted) fail(true); });
    return () => controller.abort();
  },[version,tick]);
  const active = teams?.find(t => t.id === selected?.id);
  const groups = Object.fromEntries(panels.map(([name]) => [name,entries(teams || [],name)]));
  const matches = groups[view].filter(r => (!kind || kind===r.kind) && (!decision || decision===r.badge) &&
    [r.title,r.person,r.team.owner,r.info].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b) => (Date.parse(b.at)||0)-(Date.parse(a.at)||0));
  const pages = Math.max(1,Math.ceil(matches.length/10));
  const current = Math.min(pages,page);
  const applications = ['Pending','Escalated','Decisions'].includes(view);
  const initial = view==='Teams' ? 'Members' : view==='Decisions' ? 'Decisions' : applications ? 'Requests' : 'Ownership';
  return <div className="ms-directory ms-teams">
    <div className="ms-between"><div><h1>Teams &amp; approvals</h1>
      <p>Organizers review routine requests. Admins can resolve escalations and ownership issues.</p></div>
      <button onClick={refresh}><RefreshCw size={16}/>Refresh</button></div>
    {error && <p role="alert">Could not refresh team records. Try again.</p>}
    {!teams && !error && <p role="status">Loading teams…</p>}
    {teams && <>
      <div className="ms-team-tabs">{panels.map(([name, Icon]) =>
        <button aria-pressed={name===view} key={name} onClick={() => {pick(name);filter('');outcome('');search('');go(1);}}>
          <Icon size={17}/>{name}<b>{groups[name].length}</b>
        </button>)}</div>
      <section className="ms-panel">
        <div className="ms-filters"><label><Search size={17}/><input aria-label="Search team records" placeholder="Search events or people"
          type="search" value={query} onChange={e=>{search(e.target.value);go(1);}}/></label>
          {applications && <select aria-label="Application role" value={kind} onChange={e=>{filter(e.target.value);go(1);}}>
            <option value="">All roles</option><option value="core">Core Member</option><option value="volunteer">Volunteer</option>
          </select>}
          {view==='Decisions' && <select aria-label="Decision status" value={decision} onChange={e=>{outcome(e.target.value);go(1);}}>
            <option value="">All decisions</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="removed">Removed</option>
          </select>}
        </div>
        <div className="ms-team-line ms-team-head"><span>Event</span><span>{applications ? 'Applicant' : view==='Transfers' ? 'Recipient' : 'Owner'}</span>
          <span>{applications ? 'Role' : 'Details'}</span><span>Status</span></div>
        {!matches.length && <p role="status">No matching records.</p>}
        {matches.slice((current-1)*10,current*10).map(r => <button key={r.key} className="ms-team-line" onClick={() => open({id:r.team.id,focus:r.focus})}>
          <span><strong>{r.title}</strong><small>{date(r.at)}</small></span><span>{r.person}</span><span>{r.info}</span>
          <span className={'ms-status '+r.badge}>{r.badge}</span><ChevronRight size={17}/>
        </button>)}
        {matches.length > 10 && <div className="ms-between ms-pagination"><span>Page {current} of {pages}</span>
          <div className="ms-buttons"><button disabled={current===1} onClick={() => go(current-1)}>Previous</button>
          <button disabled={current===pages} onClick={() => go(current+1)}>Next</button></div></div>}
      </section>
    </>}
    {active && <TeamDrawer team={active} focus={selected.focus} initial={initial} user={user} refresh={refresh} close={() => open(null)}/>}
  </div>;
}
