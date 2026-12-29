import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, Download, Search, X } from 'lucide-react';
import axios from 'axios';
import { API_BASE } from '../config';
import { authHeaders } from '../session';
import './users.css';

const url = API_BASE + '/api/admin/users';
const directory = '/dashboard?view=users';
const roles = { admin:'Admin', core:'Core Member', volunteer:'Volunteer', participant:'Participant' };
const date = value => value ? new Date(value).toLocaleDateString(undefined,{ dateStyle:'medium' }) : 'Unknown';
const options = Object.entries(roles).map(([key,label]) => <option key={key} value={key}>{label}</option>);
const defaults = { q:'', status:'', role:'', page:1, size:10, sort:'createdAt', direction:'desc' };

function Status({ person }) {
  return <span className={'ms-state' + (person.suspended ? ' paused' : '')}>{person.suspended ? 'Suspended' : 'Active'}</span>;
}

function Access({ person, refresh }) {
  const [role, choose] = useState(person.role);
  const [pending, confirm] = useState(null);
  const [message, notify] = useState('');
  const [busy, setBusy] = useState(false);
  const action = person.suspended ? 'Reactivate' : 'Suspend';
  async function save() {
    setBusy(true);
    notify('');
    try {
      const body = pending === 'role' ? { role, expected:person.role } :
        { suspended:!person.suspended, expected:person.suspended };
      const { data } = await axios.patch(url + '/' + person._id + '/' + pending, body, { headers:authHeaders() });
      refresh(data);
    } catch (err) {
      notify(err.response?.data?.message || 'Could not update access. Please try again.');
    } finally { setBusy(false); confirm(null); }
  }
  return <section className="ms-access">
    <h3>Account access</h3>
    {pending ? <div role="alert">
      <p>{pending === 'role' ? 'Change ' + person.name + ' from ' + roles[person.role] + ' to ' + roles[role] + '?' :
        action + ' ' + person.name + '?'}</p>
      <p>{pending === 'status' && person.suspended ? 'A fresh login will be required.' :
        'This will end their active sessions.'} {pending === 'role' && role === 'admin' && 'They will have full administrative access.'}</p>
      <div className="ms-buttons">
        <button disabled={busy} onClick={() => confirm(null)}>Cancel</button>
        <button className="primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Confirm change'}</button>
      </div>
    </div> : <>
      <div className="ms-buttons">
        <select aria-label="Account role" value={role} onChange={e => choose(e.target.value)}>{options}</select>
        <button disabled={role === person.role} onClick={() => confirm('role')}>Change role</button>
      </div>
      <button className={person.suspended ? '' : 'danger'} onClick={() => confirm('status')}>{action} account</button>
    </>}
    {message && <p role="alert">{message}</p>}
  </section>;
}

function ProfileDrawer({ id, self, changed }) {
  const dialog = useRef(null);
  const navigate = useNavigate();
  const [data, set] = useState(null);
  const [error, fail] = useState(false);
  const [version, refresh] = useState(0);
  const [notice, announce] = useState('');
  const close = () => navigate(directory, { replace:true });
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    fail(false);
    axios.get(url + '/' + encodeURIComponent(id), { headers:authHeaders(), signal:controller.signal })
      .then(res => { if (!controller.signal.aborted) set(res.data); })
      .catch(() => { if (!controller.signal.aborted) fail(true); });
    return () => controller.abort();
  }, [id, version]);
  const person = data?.profile;
  return <dialog className="ms-drawer" ref={dialog} aria-labelledby="ms-profile-title"
    onCancel={close} onClick={e => { if (e.target === dialog.current) close(); }}>
    <div>
      <div className="ms-between"><h2 id="ms-profile-title">User profile</h2>
        <button aria-label="Close user profile" onClick={close}><X size={18}/></button></div>
      {error && <p role="alert">Unable to load this account. <button onClick={() => refresh(v => v+1)}>Retry</button></p>}
      {!error && !person && <p role="status">Loading profile…</p>}
      {person && <>
        <section><div className="ms-between"><h2>{person.name}</h2><Status person={person}/></div>
          <p>{person.email}</p><p>{roles[person.role]} · Joined {date(person.createdAt)}</p></section>
        {notice && <p role="status">{notice}</p>}
        {self === id ? <p>You cannot change your own access.</p> :
          <Access key={person.role + person.suspended} person={person} refresh={profile => {
            set(previous => ({ ...previous, profile }));
            announce('Account updated.');
            refresh(v => v+1);
            changed();
          }}/>}
        <section><h3>Events and contributions</h3>
          {!data.history.length && <p>No event history.</p>}
          {data.history.map(row => <article key={row.id}>
            <Link to={'/dashboard?view=events&event='+row.id}>{row.title}</Link>
            <p>{date(row.date)} · {row.status}</p>
            {row.tasks > 0 && <p>{row.tasks} verified tasks · {row.hours} hours</p>}
          </article>)}
        </section>
        <section><h3>Recent activity</h3>
          {!data.activity.length && <p>No recent activity.</p>}
          {data.activity.map(item => <article key={item._id}><strong>{item.action}</strong>
            <p>{item.actor} · {date(item.createdAt)} · {item.title}</p></article>)}
        </section>
      </>}
    </div>
  </dialog>;
}

export default function UserDirectory({ selected, user, version }) {
  const [filters, set] = useState(defaults);
  const [data, show] = useState(null);
  const [error, fail] = useState(false);
  const [retry, refresh] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const params = new URLSearchParams(filters).toString();
  const update = changes => set(current => ({ ...current, page:1, ...changes }));
  useEffect(() => {
    const controller = new AbortController();
    fail(false);
    const timer = setTimeout(() => {
      axios.get(url + '?' + params, { headers:authHeaders(), signal:controller.signal })
        .then(res => { if (!controller.signal.aborted) show({ ...res.data, params }); })
        .catch(() => { if (!controller.signal.aborted) fail(true); });
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [params, version, retry]);

  async function download() {
    setExporting(true);
    setExportError(false);
    try {
      const result = await axios.get(url + '?' + params + '&format=csv', { headers:authHeaders(), responseType:'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(result.data);
      link.download = 'meetsphere-users.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 3000);
    } catch { setExportError(true); }
    finally { setExporting(false); }
  }

  const pages = Math.ceil((data?.total || 0)/filters.size);
  const self = user.id || user._id;
  const ready = params === data?.params;
  return <div className="ms-directory">
    <div className="ms-between"><div><h1>Users</h1><p>Manage platform roles and account access.</p></div>
      <button className="primary" onClick={download} disabled={exporting || !ready || !data.total || error}>
        <Download size={16}/>{exporting ? 'Exporting…' : 'Export CSV'}</button></div>
    {exportError && <p role="alert">Export failed. Please retry.</p>}
    <section className="ms-panel">
      <div className="ms-filters">
        <label><Search size={17}/><input type="search" aria-label="Search directory" maxLength={150}
          placeholder="Search name or email" value={filters.q} onChange={e => update({ q:e.target.value })}/></label>
        <select aria-label="Filter role" value={filters.role} onChange={e => update({ role:e.target.value })}>
          <option value="">All roles</option>{options}</select>
        <select aria-label="Filter status" value={filters.status} onChange={e => update({ status:e.target.value })}>
          <option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option>
        </select>
        <button onClick={() => set(defaults)}>Reset</button>
      </div>
      {error ? <p role="alert">Unable to load users. <button onClick={() => refresh(v=>v+1)}>Retry</button></p> :
        !ready ? <p role="status">Loading users…</p> : !data.total ? <p role="status">No matching accounts. Try another filter.</p> :
        <>
          <div className="ms-directory-table"><table aria-label="User accounts"><thead><tr>
            {[['name','User'],['role','Role'],['createdAt','Joined']].map(([field,title]) => {
              const active = filters.sort === field;
              const Icon = !active ? ArrowUpDown : filters.direction === 'asc' ? ArrowUp : ArrowDown;
              return <th key={field} aria-sort={!active ? 'none' : filters.direction === 'asc' ? 'ascending' : 'descending'}>
                <button onClick={() => update({ sort:field, direction:active && filters.direction === 'asc' ? 'desc' : 'asc' })}>{title}<Icon size={14}/></button>
              </th>;
            })}
            <th>Status</th><th aria-label="Profile"/></tr></thead>
            <tbody>{data.rows.map(person => <tr key={person._id}>
              <td><Link to={directory + '&user=' + person._id}><b>{person.name.slice(0,1).toUpperCase()}</b>
                <span>{person.name}{self === person._id && ' (you)'}<small>{person.email}</small></span></Link></td>
              <td>{roles[person.role]}</td><td>{date(person.createdAt)}</td>
              <td><Status person={person}/></td><td><Link aria-label={'Open ' + person.name} to={directory + '&user=' + person._id}><ChevronRight size={18}/></Link></td>
            </tr>)}</tbody>
          </table></div>
          <div className="ms-between ms-pagination"><span>{data.total} {data.total === 1 ? 'account' : 'accounts'} · Page {data.page} of {pages}</span>
            <div className="ms-buttons"><select aria-label="Rows per page" value={filters.size} onChange={e => update({ size:Number(e.target.value) })}>
              {[5,10,25,50].map(n => <option key={n} value={n}>{n} rows</option>)}</select>
              <button disabled={data.page <= 1} onClick={() => update({ page:data.page-1 })}>Previous</button>
              <button disabled={data.page >= pages} onClick={() => update({ page:data.page+1 })}>Next</button>
            </div></div>
        </>}
    </section>
    {selected && <ProfileDrawer key={selected} id={selected} self={self} changed={() => refresh(v=>v+1)}/>}
  </div>;
}
