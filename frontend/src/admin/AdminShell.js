import { ActivityLog, Settings, useWorkspace } from './Workspace';
import TeamDirectory from './TeamDirectory';
import EventDirectory from './EventDirectory';
import UserDirectory from './UserDirectory';
import Overview from './Overview';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Settings2, Award, Star, Bell, ChartNoAxesCombined, CalendarDays, ChevronDown, CirclePlus, ClipboardList, History, LayoutDashboard,
  LogOut, Menu, MessageSquare, Moon, Orbit, PanelLeft, Search, Sun, UserRound, Users, UsersRound, X } from 'lucide-react';
import axios from 'axios';
import { authHeaders } from '../session';
import { API_BASE } from '../config';
import '@fontsource-variable/inter/index.css';
import './admin.css';

const Analytics = lazy(() => import('./Analytics'));
const Records = lazy(() => import('./Records'));

const navigation = [
  ['Overview', LayoutDashboard, '/dashboard'],
  ['Users', Users, '/dashboard?view=users'],
  ['Events', CalendarDays, '/dashboard?view=events'],
  ['Teams & approvals', UsersRound, '/dashboard?view=teams'],
  ['Create event', CirclePlus, '/create'],
  ['Event prep', ClipboardList, '/event-prep'],
  ['Chatbox', MessageSquare, '/chatbox'],
  ['Analytics', ChartNoAxesCombined, '/dashboard?view=analytics'],
  ['Feedback', Star, '/dashboard?view=feedback'],
  ['Certificates', Award, '/dashboard?view=certificates'],
  ['Activity log', History, '/dashboard?view=activity'],
  ['Settings', Settings2, '/dashboard?view=settings'],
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
      .then(({ data }) => { if (!controller.signal.aborted) set({ rows: Array.isArray(data) ? data : data.rows, path }); })
      .catch(() => { if (!controller.signal.aborted) set({ rows: [], error: true, path }); });
    return () => controller.abort();
  }, [path, version, retry]);
  if (path && path !== state.path) return { rows: [], loading: true };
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

function SearchBox({ open, show, version, events, close }) {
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
  const [term, setTerm] = useState('');
  useEffect(() => {
    const delay = setTimeout(() => setTerm(q), 200);
    return () => clearTimeout(delay);
  }, [q]);
  const users = useRows(open && term ? 'admin/users?size=5&q=' + encodeURIComponent(term) : '', version);
  const people = q === term ? users.rows : [];
  const matches = [];
  if (open && q) {
    for (const event of events) {
      if (event.title.toLowerCase().includes(q)) matches.push(event);
      if (matches.length === 5) break;
    }
  }
  return <div className="ms-search">
    <Search size={18}/><input ref={input} aria-label="Search users and events" placeholder="Search" aria-keyshortcuts="Control+k Meta+k"
      value={query} onFocus={show} onChange={e => { set(e.target.value); show(); }}/>
    <kbd>Ctrl K</kbd>
    {open && q && <section className="ms-pop" onClick={e => { if (e.target.closest('a')) { set(''); close(); } }}>
      {people.map(u => <Link key={u._id} to={userUrl(u._id)}><UserRound/>{u.name} · {u.email}</Link>)}
      {matches.map(e => <Link key={e._id} to={eventUrl(e._id)}><CalendarDays/>{e.title}</Link>)}
      {users.error ? <p role="alert">User search unavailable</p> : users.loading || q !== term ? <p>Searching…</p> :
        !people.length && !matches.length && <p>No matching users or events.</p>}
    </section>}
  </div>;
}

export default function AdminShell({ user, events, teams, version, dark, toggleTheme, logout, children }) {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const section = params.get('view');
  const path = location.pathname;
  const current = path === '/dashboard' && section ? '/dashboard?view=' + section : path;
  const [compact, collapse] = useState(false);
  const [mobile, expand] = useState(false);
  const [pop, setPop] = useState('');
  const header = useRef(null);
  const opener = useRef(null);
  const closer = useRef(null);
  const content = useRef(null);
  const lastPath = useRef(current);
  const returnFocus = useRef(null);
  const inbox = useRows('events/inbox', version);
  const workspace = useWorkspace(user._id || user.email);
  const prefs = workspace.preferences;
  const alerts = prefs?.unreadOnly ? {...inbox,rows:inbox.rows.filter(i => !i.read)} : inbox;
  useEffect(() => {
    expand(false);
    setPop('');
    returnFocus.current = null;
    if (lastPath.current !== current) {
      lastPath.current = current;
      const frame = requestAnimationFrame(() => {
        if (!document.querySelector('dialog[open]')) content.current?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [location,current]);
  useEffect(() => {
    if (!mobile) return;
    closer.current?.focus();
    const wide = window.matchMedia('(min-width:901px)');
    const dismiss = () => expand(false);
    wide.addEventListener('change',dismiss);
    return () => {
      wide.removeEventListener('change',dismiss);
      opener.current?.focus();
    };
  }, [mobile]);
  useEffect(() => {
    const outside = e => { if (!header.current?.contains(e.target)) { setPop(''); returnFocus.current = null; } };
    const escape = e => { if (e.key === 'Escape') { setPop(''); expand(false); returnFocus.current?.focus(); returnFocus.current = null; } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, []);
  const toggle = (name,button) => {
    returnFocus.current = pop === name ? null : button;
    setPop(pop === name ? '' : name);
  };
  const unread = inbox.rows.filter(i => !i.read).length;
  const selected = params.get('user');
  return <div className={'ms-admin' + (dark ? ' night' : '') + (compact ? ' compact' : '') + (mobile ? ' expanded' : '')}>
    <button className="ms-skip" hidden={mobile} onClick={() => content.current?.focus()}>Skip to content</button>
    {mobile && <button tabIndex={-1} className="ms-shade" aria-label="Dismiss navigation" onClick={() => expand(false)}/>}
    <aside id="ms-nav">
      <div className="ms-brand"><Orbit size={30}/><span>MeetSphere</span>
        <button ref={closer} className="ms-mobile" aria-label="Close menu" onClick={() => expand(false)}><X/></button></div>
      <nav aria-label="Administration">{navigation.map(([name, Icon, href], i) =>
        <div key={href}>{[0,1,4,7].includes(i) && <small>{{0:'Workspace',1:'Management',4:'Tools',7:'Insights & settings'}[i]}</small>}
          <Link to={href} title={name} aria-label={name} aria-current={current === href ? 'page' : undefined}>
            <Icon/><span>{name}</span></Link></div>)}</nav>
      <button className="ms-exit" onClick={logout} aria-label="Sign out"><LogOut/><span>Sign out</span></button>
    </aside>
    <div className="ms-body" inert={mobile}>
      <header ref={header}>
        <button aria-expanded={!compact} aria-controls="ms-nav" className="ms-desktop" aria-label="Toggle sidebar" onClick={() => collapse(!compact)}><PanelLeft/></button>
        <button ref={opener} aria-controls="ms-nav" aria-expanded={mobile} className="ms-mobile" aria-label="Open menu" onClick={() => expand(true)}><Menu/></button>
        <SearchBox open={pop === 'search'} show={() => { returnFocus.current = null; setPop('search'); }} close={() => setPop('')} version={version} events={events}/>
        <button aria-label={dark ? 'Light mode' : 'Dark mode'} onClick={() => { returnFocus.current = null; setPop(''); toggleTheme(); }}>{dark ? <Sun/> : <Moon/>}</button>
        <button className="ms-bell" aria-label={'Notifications, ' + unread + ' unread'} aria-expanded={pop === 'alerts'} onClick={e => toggle('alerts',e.currentTarget)}>
          <Bell/>{prefs?.badge !== false && unread > 0 && <b>{unread}</b>}</button>
        {pop === 'alerts' && <Notifications data={alerts}/>}
        <button className="ms-account" aria-label="Account menu" aria-expanded={pop === 'profile'} onClick={e => toggle('profile',e.currentTarget)}>
          <b>{initials(user.name)}</b><span>{user.name}<small>Administrator</small></span><ChevronDown/></button>
        {pop === 'profile' && <section className="ms-pop"><strong>{user.email}</strong>
          <Link to="/profile"><UserRound/>My profile</Link><button onClick={logout}><LogOut/>Sign out</button></section>}
      </header>
      <main ref={content} tabIndex={-1}>
        <Suspense fallback={<p role="status">Loading section?</p>}>
        {path !== '/dashboard' ? children : section === 'events' ?
          <EventDirectory selected={params.get('event')} teams={teams} user={user}/>
        : ['feedback','certificates'].includes(section) ? <Records key={section} section={section} version={version}/>
        : section === 'analytics' ? <Analytics version={version} events={events}/>
        : section === 'teams' ? <TeamDirectory version={version} user={user}/>
        : section === 'users' ?
          <UserDirectory selected={selected} user={user} version={version}/>
        : section === 'activity' ? <ActivityLog version={version}/>
        : section === 'settings' ? <Settings workspace={workspace}/>
        : <Overview version={version} preferences={prefs}/> }
        </Suspense>
      </main>
    </div>
  </div>;
}
