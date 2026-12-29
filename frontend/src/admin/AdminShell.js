import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, CalendarDays, ChevronDown, CirclePlus, ClipboardList, History, LayoutDashboard,
  LogOut, Menu, MessageSquare, Moon, Orbit, PanelLeft, Search, Sun, UserRound, Users, X } from 'lucide-react';
import axios from 'axios';
import { authHeaders } from '../session';
import { API_BASE } from '../config';
import '@fontsource-variable/inter/index.css';
import './admin.css';

const navigation = [
  ['Overview', LayoutDashboard, '/dashboard'],
  ['Users', Users, '/dashboard?view=users'],
  ['Events', CalendarDays, '/dashboard?view=events'],
  ['Create event', CirclePlus, '/create'],
  ['Event prep', ClipboardList, '/event-prep'],
  ['Chatbox', MessageSquare, '/chatbox'],
  ['Activity log', History, '/dashboard?view=activity'],
  ['Profile', UserRound, '/profile'],
];
const initials = name => name.split(' ').map(n => n[0]).join('').slice(0,2).toUpperCase();
const eventUrl = id => '/dashboard?view=events&event=' + id;
const userUrl = id => '/dashboard?view=users&user=' + id;

function useRows(path, version) {
  const [state, set] = useState({ rows: [], loading: true });
  const [retry, refresh] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    axios.get(API_BASE + '/api/' + path, { headers: authHeaders(), signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) set({ rows: data }); })
      .catch(() => { if (!controller.signal.aborted) set({ rows: [], error: true }); });
    return () => controller.abort();
  }, [path, version, retry]);
  return { ...state, refresh: () => refresh(v => v + 1) };
}

function Rows({ data, children }) {
  if (data.error) return <p role="alert">Unable to load records. <button onClick={data.refresh}>Retry</button></p>;
  if (data.loading) return <p role="status">Loading…</p>;
  return data.rows.length ? children : <p>No records yet.</p>;
}

function Notifications({ data }) {
  const [error, setError] = useState(false);
  async function mark(row) {
    setError(false);
    try {
      await axios.patch(API_BASE + '/api/events/inbox/' + row.id, { read: !row.read }, { headers: authHeaders() });
      data.refresh();
    } catch { setError(true); }
  }
  return <section className="ms-pop"><h3>Notifications</h3>
    {error && <p role="alert">Could not change read status.</p>}
    <Rows data={data}>{data.rows.map(r => <article key={r.id}>
      <strong>{r.title}</strong><p>{r.actor} · {r.action}</p>
      <button onClick={() => mark(r)}>{r.read ? 'Mark unread' : 'Mark read'}</button>
    </article>)}</Rows>
  </section>;
}

function SearchBox({ open, show, users, events, close }) {
  const [query, set] = useState('');
  const input = useRef(null);
  useEffect(() => {
    const focus = e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.current?.focus();
      }
    };
    document.addEventListener('keydown', focus);
    return () => document.removeEventListener('keydown', focus);
  }, []);
  const q = query.trim().toLowerCase();
  const people = users.rows.filter(u => (u.name + ' ' + u.email).toLowerCase().includes(q)).slice(0,5);
  const matches = events.filter(e => e.title.toLowerCase().includes(q)).slice(0,5);
  return <div className="ms-search">
    <Search size={18}/><input ref={input} aria-label="Search users and events" placeholder="Search users or events"
      value={query} onFocus={show} onChange={e => { set(e.target.value); show(); }}/>
    <kbd>Ctrl K</kbd>
    {open && q && <section className="ms-pop" onClick={e => { if (e.target.closest('a')) { set(''); close(); } }}>
      {people.map(u => <Link key={u._id} to={userUrl(u._id)}><UserRound/>{u.name} · {u.email}</Link>)}
      {matches.map(e => <Link key={e._id} to={eventUrl(e._id)}><CalendarDays/>{e.title}</Link>)}
      {users.error ? <p role="alert">User search unavailable</p> : users.loading ? <p>Searching…</p> :
        !people.length && !matches.length && <p>No matching users or events.</p>}
    </section>}
  </div>;
}

export default function AdminShell({ user, events, version, dark, toggleTheme, logout, children }) {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const section = params.get('view');
  const path = location.pathname;
  const current = path === '/dashboard' && section ? '/dashboard?view=' + section : path;
  const [compact, collapse] = useState(false);
  const [mobile, expand] = useState(false);
  const [pop, setPop] = useState('');
  const header = useRef(null);
  const users = useRows('admin/users', version);
  const inbox = useRows('events/inbox', version);
  const activity = useRows(section === 'activity' ? 'events/activity' : '', version);
  useEffect(() => { expand(false); setPop(''); }, [location]);
  useEffect(() => {
    const outside = e => { if (!header.current?.contains(e.target)) setPop(''); };
    const escape = e => { if (e.key === 'Escape') { setPop(''); expand(false); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, []);
  const toggle = name => setPop(pop === name ? '' : name);
  const unread = inbox.rows.filter(i => !i.read).length;
  const selected = params.get('user');
  const upcoming = events.filter(e => Date.parse(e.date) > Date.now()).sort((a,b) => Date.parse(a.date)-Date.parse(b.date));
  return <div className={'ms-admin' + (dark ? ' night' : '') + (compact ? ' compact' : '') + (mobile ? ' expanded' : '')}>
    {mobile && <button className="ms-shade" aria-label="Dismiss navigation" onClick={() => expand(false)}/>}
    <aside>
      <div className="ms-brand"><Orbit size={30}/><span>MeetSphere</span>
        <button className="ms-mobile" aria-label="Close menu" onClick={() => expand(false)}><X/></button></div>
      <nav aria-label="Administration">{navigation.map(([name, Icon, href], i) =>
        <div key={href}>{[0,1,3,6].includes(i) && <small>{{0:'Workspace',1:'Management',3:'Tools',6:'System'}[i]}</small>}
          <Link to={href} title={name} aria-label={name} aria-current={current === href ? 'page' : undefined}>
            <Icon/><span>{name}</span></Link></div>)}</nav>
      <button className="ms-exit" onClick={logout} aria-label="Sign out"><LogOut/><span>Sign out</span></button>
    </aside>
    <div className="ms-body">
      <header ref={header}>
        <button className="ms-desktop" aria-label="Toggle sidebar" onClick={() => collapse(!compact)}><PanelLeft/></button>
        <button className="ms-mobile" aria-label="Open menu" onClick={() => expand(true)}><Menu/></button>
        <SearchBox open={pop === 'search'} show={() => setPop('search')} close={() => setPop('')} users={users} events={events}/>
        <button aria-label={dark ? 'Light mode' : 'Dark mode'} onClick={() => { setPop(''); toggleTheme(); }}>{dark ? <Sun/> : <Moon/>}</button>
        <button className="ms-bell" aria-label={'Notifications, ' + unread + ' unread'} aria-expanded={pop === 'alerts'} onClick={() => toggle('alerts')}>
          <Bell/>{unread > 0 && <b>{unread}</b>}</button>
        {pop === 'alerts' && <Notifications data={inbox}/>}
        <button className="ms-account" aria-label="Account menu" aria-expanded={pop === 'profile'} onClick={() => toggle('profile')}>
          <b>{initials(user.name)}</b><span>{user.name}<small>Administrator</small></span><ChevronDown/></button>
        {pop === 'profile' && <section className="ms-pop"><strong>{user.email}</strong>
          <Link to="/profile"><UserRound/>My profile</Link><button onClick={logout}><LogOut/>Sign out</button></section>}
      </header>
      <main>
        {path !== '/dashboard' || section === 'events' ? <>
          {params.get('event') && <Link to="/dashboard?view=events">← All events</Link>}
          {children}
        </> : section === 'users' ? <>
          <h1>Users</h1>{selected && <Link to="/dashboard?view=users">← All users</Link>}
          <section className="ms-panel"><Rows data={users}>{users.rows.filter(u => !selected || u._id === selected).map(u =>
            <article key={u._id}><strong>{u.name}</strong><p>{u.email} · {u.role}</p></article>)}</Rows></section>
        </> : section === 'activity' ? <>
          <h1>Activity log</h1><section className="ms-panel"><Rows data={activity}>{activity.rows.map(r =>
            <article key={r._id}><strong>{r.title}</strong><p>{r.actor} · {r.action} · {new Date(r.createdAt).toLocaleString()}</p></article>)}</Rows></section>
        </> : <>
          <h1>Dashboard overview</h1><p>Welcome back, {user.name}.</p>
          <section className="ms-panel"><h2>Upcoming events</h2>
            {!upcoming.length && <p>No upcoming events.</p>}
            {upcoming.slice(0,6).map(e => <article key={e._id}><Link to={eventUrl(e._id)}>{e.title}</Link>
              <p>{new Date(e.date).toLocaleString()} · {e.location}</p></article>)}
          </section>
        </>}
      </main>
    </div>
  </div>;
}
