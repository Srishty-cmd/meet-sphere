import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, X } from 'lucide-react';
import axios from 'axios';
import { API_BASE } from '../config';
import { authHeaders, getStoredToken } from '../session';
import { getErrorMessage } from '../apiErrors';
import { TeamPanel } from '../EventTeams';
import { CheckInPanel } from '../CheckIn';
import EventFeedback from '../EventFeedback';

const options = () => ({ headers:authHeaders() });
function EditEvent({ data, save, busy, cancel }) {
  const e = data.event;
  const time = new Date(e.date);
  const local = new Date(+time - time.getTimezoneOffset()*60000).toISOString().slice(0,16);
  function submit(ev) {
    ev.preventDefault();
    const body = Object.fromEntries(new FormData(ev.currentTarget));
    if (body.date === local) delete body.date;
    else body.date = new Date(body.date).toISOString();
    if (+body.durationMinutes === data.minutes) delete body.durationMinutes;
    else body.durationMinutes = Number(body.durationMinutes);
    if (body.capacity === String(e.capacity ?? '')) delete body.capacity;
    save(body);
  }
  return <form className="ms-event-form" onSubmit={submit}>
    <label>Title<input name="title" defaultValue={e.title} maxLength={150} required/></label>
    <label>Description<textarea name="description" defaultValue={e.description} rows={4} maxLength={5000} required/></label>
    <label>Location<input name="location" defaultValue={e.location} maxLength={250} required/></label>
    <label>Category<input name="category" defaultValue={e.category} maxLength={100} required/></label>
    <label>Start in local time<input type="datetime-local" name="date" defaultValue={local} required/></label>
    <label>Duration (minutes)<input type="number" name="durationMinutes" min="1" max="10080" defaultValue={data.minutes} required/></label>
    <label>Capacity<input type="number" name="capacity" min={Math.max(1,data.registrations.length)} max="100000"
      defaultValue={e.capacity ?? ''} placeholder="Unlimited"/></label>
    <div className="ms-buttons"><button type="button" onClick={cancel}>Cancel</button>
      <button className="primary" disabled={busy}>Save changes</button></div>
  </form>;
}

export default function EventDrawer({ id, teams, user, refresh }) {
  const ref = useRef(null);
  const navigate = useNavigate();
  const [data,setData] = useState(null);
  const [tab,select] = useState('Details');
  const [error,fail] = useState('');
  const [busy,working] = useState(false);
  const [confirm,ask] = useState(null);
  const [notice,announce] = useState('');
  const [revision,update] = useState(0);
  const path = API_BASE + '/api/events/' + encodeURIComponent(id);
  const admin = API_BASE + '/api/admin/events/' + encodeURIComponent(id);
  const close = () => navigate('/dashboard?view=events',{ replace:true });
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    axios.get(admin,{ ...options(),signal:controller.signal }).then(res => {
      if (!controller.signal.aborted) setData(res.data);
    }).catch(() => { if (!controller.signal.aborted) fail('Unable to load event details.'); });
    const timer = setInterval(() => { if (!document.hidden) update(n=>n+1); },60000);
    return () => { clearInterval(timer); controller.abort(); };
  },[admin,teams.version,revision]);
  const reload = () => { update(n=>n+1); refresh(); };
  const event = data?.event;
  const closed = event?.archivedAt || event?.cancelledAt;
  const open = !closed && data?.status !== 'Completed';
  async function run(request,message) {
    if (busy) return;
    working(true);
    fail('');
    announce('');
    try {
      await request();
      ask(null);
      if (tab === 'Edit') select('Details');
      announce(message);
      reload();
    } catch (err) { fail(getErrorMessage(err,'Could not complete this action.')); }
    finally { working(false); }
  }
  async function download() {
    const result = await axios.get(admin+'/report',{...options(),responseType:'blob'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(result.data);
    a.download = 'event-' + id + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href),5000);
  }
  function transition(action) {
    ask({ label:action === 'cancel' ? 'Cancel event' : 'Archive event',
      text:action === 'cancel' ? 'Registration will close and attendees will be notified. This cannot be undone.' :
        'The event will become read-only. Reports and attendance records will remain available.',
      reason:action === 'cancel', request:reason => axios.patch(admin+'/status',{action,reason},options()) });
  }
  function people(rows,queue) {
    return rows.length ? rows.map((p,i) => <article key={p._id} className="ms-between">
      <div><strong>{queue ? '#' + (i+1) + ' ' : ''}{p.name}</strong><p>{p.email}</p></div>
      {!queue && <span>{p.checkedIn ? 'Checked in' : 'Registered'}</span>}
      {open && <button disabled={busy} onClick={() => ask({label:'Remove ' + p.name,
        text:queue ? 'Remove this person from the waitlist?' : 'This removes attendance and may promote the next person on the waitlist.',
        request:() => axios.delete(path+'/participants/'+p._id,options())})}>Remove</button>}
    </article>) : <p>{queue ? 'Nobody on the waitlist.' : 'No registrations yet.'}</p>;
  }
  return <dialog className="ms-drawer ms-event-drawer" ref={ref} aria-label="Event details" onCancel={close}>
    <div>
      <div className="ms-between"><h2>Event details</h2>
        <button aria-label="Close event details" onClick={close}><X size={18}/></button></div>
      {!data && !error && <p role="status">Loading event…</p>}
      {error && <p role="alert">{error} <button onClick={() => { fail(''); reload(); }}>Refresh</button></p>}
      {notice && <p role="status">{notice}</p>}
      {data && <>
        <div className="ms-between ms-event-name"><h2>{event.title}</h2><span className={'ms-status '+data.status}>{data.status}</span></div>
        <p>{new Date(event.date).toLocaleString()} · {data.minutes} minutes</p>
        <div className="ms-buttons">
          {['Details','Team','Attendance'].map(name => <button key={name} aria-pressed={tab===name}
            onClick={() => { select(name); announce(''); ask(null); fail(''); }}>{name}</button>)}
          <button disabled={busy} onClick={() => run(download,'CSV report prepared.')}><Download size={15}/>Report</button>
        </div>
        {confirm ? <form className="ms-event-form" onSubmit={e => {
          e.preventDefault();
          const reason = new FormData(e.currentTarget).get('reason');
          run(() => confirm.request(reason),'Change confirmed.');
        }}>
          <h3>{confirm.label}?</h3><p>{confirm.text}</p>
          {confirm.reason && <label>Reason for cancellation<textarea name="reason" required maxLength={300}/></label>}
          <div className="ms-buttons"><button type="button" onClick={() => ask(null)}>Go back</button>
            <button className="danger" disabled={busy}>Confirm change</button></div>
        </form> : tab === 'Edit' && !closed ?
          <EditEvent data={data} busy={busy} cancel={() => select('Details')}
            save={body => run(() => axios.put(path,body,options()),'Event updated.')}/> :
        tab === 'Team' ? <section>
          <h3>Organizer and team</h3><p>{data.owner?.name || 'Unavailable'} · Owner</p>
          {data.members.map(m => <p key={m._id}>{m.name} · {m.role === 'core' ? 'Core Member' : 'Volunteer'}</p>)}
          {!closed && <>
            <form className="ms-event-form" onSubmit={e => {
              e.preventDefault();
              const to = new FormData(e.currentTarget).get('to');
              ask({ label:data.transfer ? 'Withdraw offer' : 'Offer ownership',
                text:'The current owner stays in control until the new owner accepts.',
                request:() => axios.post(path+'/work/'+(data.transfer ? 'cancel-transfer' : 'offer'),{ to, version:data.version },options()) });
            }}>
              {data.transfer ? <p>Awaiting acceptance from {data.members.find(m=>m._id===data.transfer)?.name || 'a team member'}.</p> :
                <label>New owner<select name="to" defaultValue="" required>
                  <option value="">Choose an approved Core Member</option>
                  {data.members.filter(m => m.role === 'core' && !m.suspended).map(m => <option key={m._id} value={m._id}>{m.name}</option>)}
                </select></label>}
              <button disabled={busy}>{data.transfer ? 'Withdraw offer' : 'Offer ownership'}</button>
            </form>
            <TeamPanel event={event} user={user} info={teams.data?.[id]} manage refresh={teams.refresh}/>
          </>}
        </section> : tab === 'Attendance' ? <section>
          <h3>{data.registrations.filter(p=>p.checkedIn).length} of {data.registrations.length} checked in</h3>
          {open && <CheckInPanel apiBase={API_BASE} eventId={id} getToken={getStoredToken} getErrorMessage={getErrorMessage} onCheckedIn={reload}/>}
          {people(data.registrations,false)}
          <h3>Waitlist · {data.queue.length}</h3>{people(data.queue,true)}
        </section> : <section>
          <h3>{event.category} · {event.location}</h3><p>{event.description}</p>
          <p>Organizer · {data.owner?.name || 'Unavailable'}</p>
          <p>Registrations · {data.registrations.length} / {event.capacity ?? 'Unlimited'} · {data.queue.length} waitlisted</p>
          {event.cancelledAt && <p>Cancelled on {new Date(event.cancelledAt).toLocaleString()}</p>}
          {event.schedule?.map((s,i) => <p key={i}>{s.time} · {s.title} {s.notes}</p>)}
          <div className="ms-buttons">
            {!closed && <button className="primary" onClick={() => select('Edit')}>Edit event</button>}
            {open && <button className="danger" onClick={() => transition('cancel')}>Cancel event</button>}
            {!open && !event.archivedAt && <button onClick={() => transition('archive')}>Archive event</button>}
          </div>
          {!event.cancelledAt && !open && <EventFeedback id={id} manage/>}
        </section>}
      </>}
    </div>
  </dialog>;
}
