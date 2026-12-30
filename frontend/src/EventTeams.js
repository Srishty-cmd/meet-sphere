import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { io } from 'socket.io-client';
import { API_BASE } from './config';
import { getStoredToken, authHeaders } from './session';
import { isStaff, canManageResource } from './roles';
import { getErrorMessage } from './apiErrors';
import './EventTeams.css';
import { WorkBoard } from './EventWork';

const url = API_BASE + '/api/events';
const labels = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected', cancelled: 'Cancelled', removed: 'Removed', left: 'Left team' };

export function useEventTeams(user, page, setEvents) {
  const [snapshot, setSnapshot] = useState(null);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [tab, setTab] = useState('My Events');
  const volunteer = user?.role === "volunteer";
  const token = user ? getStoredToken() : null;
  const refresh = useCallback(() => setVersion(v => v + 1), []);
  useEffect(() => {
    setSnapshot(null);
    setNotice('');
    setError('');
    setTab(volunteer ? 'Explore Events' : 'My Events');
    if (!token) return;
    const socket = io(API_BASE, { auth: { token } });
    socket.on('connect', refresh);
    socket.on('disconnect', reason => {
      if (reason === 'io server disconnect') window.location.reload();
    });
    socket.on('eventPublished', ({ id, event }) => {
      setEvents(previous => {
        if (!event) return previous.filter(item => item._id !== id);
        if (!previous.some(item => item._id === id)) return [event, ...previous];
        return previous.map(item => item._id === id ? event : item);
      });
      refresh();
    });
    socket.on('teamChanged', ({ message }) => {
      setNotice(message);
      refresh();
    });
    return () => { socket.removeAllListeners(); socket.disconnect(); };
  }, [token, refresh, setEvents, volunteer]);

  useEffect(() => {
    if (!token || (!volunteer && !isStaff(user)) || page !== 'dashboard') return;
    const controller = new AbortController();
    const { signal } = controller;
    axios.get(url + '/team-overview', { headers: authHeaders(token), signal })
      .then(({ data }) => {
        if (signal.aborted) return;
        setSnapshot({ token, data });
        setError('');
      })
      .catch(() => {
        if (signal.aborted) return;
        setSnapshot(null);
        setError('Unable to load team permissions.');
      });
    return () => controller.abort();
  }, [token, page, version, volunteer, user]);

  return {
    data: snapshot?.token === token ? snapshot?.data : null,
    version, notice, dismiss: () => setNotice(''), error, tab: volunteer && !['Explore Events', 'My Applications', 'Approved Events'].includes(tab) ? 'Explore Events' : tab, setTab, refresh,
  };
}

export function sectionsFor(events, user, data) {
  if (user.role === 'volunteer') return {
    'Explore Events': events,
    'My Applications': events.filter(e => data?.[e._id]?.mine),
    'Approved Events': events.filter(e => data?.[e._id]?.mine?.status === 'approved'),
  };
  const owned = event => canManageResource(user, event);
  const mine = event => data?.[event._id]?.mine;
  return {
    'My Events': events.filter(owned),
    'Explore Events': events.filter(event => !owned(event)),
    'My Collaborations': events.filter(event => mine(event)?.status === 'approved'),
    'My Requests': events.filter(mine),
  };
}

export function TeamTabs({ sections, teams }) {
  const pending = Object.values(teams.data || {}).reduce((n, team) =>
    n + team.requests.filter(r => r.status === 'pending').length, 0);
  return (
    <nav className="team-tabs" aria-label="Event sections">
      {Object.entries(sections).map(([name, list]) => (
        <button key={name} type="button" aria-pressed={teams.tab === name}
          onClick={() => teams.setTab(name)}>{name} <b>{list.length}</b></button>
      ))}
      {pending > 0 && <button type="button" onClick={() => teams.setTab('My Events')}>
        {pending} incoming {pending === 1 ? 'request' : 'requests'}
      </button>}
    </nav>
  );
}

function Review({ row, run, busy }) {
  const pending = row.status === 'pending';
  const [reason, setReason] = useState('');
  return (
    <div className="team-review">
      <strong>{row.user.name}</strong> / {row.kind === 'volunteer' ? 'Volunteer' : 'Core'}
      {row.kind === 'volunteer' && <p>{[row.contact, row.department, row.availability, row.experience].filter(Boolean).join(' / ')}</p>} · {labels[row.status]}
      {pending ? <>
        {row.reason && <p>{row.reason}</p>}
        {row.skills && <p>Skills · {row.skills}</p>}
        <label>Reason if declining (optional)
          <input value={reason} onChange={e => setReason(e.target.value)} maxLength={500} />
        </label>
        <button disabled={busy} onClick={() => run('approve', row)}>Approve</button>
        <button className="team-secondary" disabled={busy} onClick={() => run('reject', row, { decision: reason })}>Reject</button>
      </> : <>
        {row.kind !== 'volunteer' && <><p>{row.canEdit ? 'Can edit event details' : 'View access only'}</p>
        <button disabled={busy} onClick={() => run('permissions', row, { canEdit: !row.canEdit })}>
          {row.canEdit ? 'Revoke editing' : 'Allow editing'}
        </button>
        <button disabled={busy} onClick={() => run('coordination', row, { canCoordinate: !row.canCoordinate })}>
          {row.canCoordinate ? 'Revoke coordination' : 'Allow coordination'}
        </button>
        <p>Coordinators can review applications, view contact details and assign tasks.</p></>}
        <button className="team-secondary" disabled={busy} onClick={() => {
          if (window.confirm('Remove ' + row.user.name + ' from this event team?')) run('remove', row);
        }}>Remove from team</button>
      </>}
    </div>
  );
}

function Collaboration({ id, info }) {
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  async function load() {
    const opts = { headers: authHeaders() };
    try {
      const [analytics, plan] = await Promise.all([
        axios.get(url + '/' + id + '/analytics', opts),
        axios.get(API_BASE + '/api/event-prep/plan/' + id, opts),
      ]);
      setError('');
      setReport({ ...analytics.data, tasks: plan.data.tasks });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load team details.'));
    }
  }
  return <>
    <p>{info.mine.canEdit ? 'You can edit event details.' : 'Event details are read-only.'}</p>
    <details onToggle={e => { if (e.currentTarget.open) load(); }}>
      <summary>Team, tasks and analytics</summary>
      <p>{[info.owner, ...info.members].join(', ')}</p>
      {error ? <p role="alert">{error}</p> : report ? <>
        <p>{report.registered} registered · {report.checkedIn} checked in · {report.waitlistCount} waiting</p>
        {report.tasks.length ? report.tasks.map((task, i) => <p key={i}><strong>{task.title}</strong> {task.detail}</p>) : <p>No tasks yet.</p>}
      </> : <p>Loading…</p>}
    </details>
  </>;
}

export function TeamPanel({ user, event, info, manage, refresh }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [open, setOpen] = useState(false);
  if (!info) return null;
  const volunteer = user.role === 'volunteer';
  const { mine, requests, owner } = info;
  const pending = requests.filter(r => r.status === 'pending');
  async function run(action, row, body = {}) {
    if (busy) return;
    setBusy(true);
    setError('');
    setFeedback('');
    const base = url + '/' + event._id + '/requests';
    try {
      const options = { headers: authHeaders() };
      if (row) await axios.patch(base + '/' + row._id + '/' + action, body, options);
      else await axios.post(base, body, options);
      setFeedback(({ escalate:'Admin review requested.', request: 'Request sent.', approve: 'Member approved.', reject: 'Request declined.',
        cancel: 'Request cancelled.', coordination: 'Coordination permission updated.', permissions: 'Editing permission updated.', remove: 'Member removed.', leave: 'You left the team.' })[action]);
      setOpen(false);
    } catch (err) {
      setError(getErrorMessage(err, 'Team update failed. Please retry.'));
    } finally {
      setBusy(false);
      refresh();
    }
  }
  return (
    <div className="event-team">
      <p>Owner · <strong>{owner}</strong></p>
      {(manage || info.coordinator) && (
        <details>
          <summary>Manage team · {info.members.length + 1} {pending.length > 0 && ' · ' + pending.length + ' pending'}</summary>
          {!requests.length && <p>No other members or pending requests.</p>}
          {requests.map(row => <Review key={row._id} row={row} run={run} busy={busy} />)}
        </details>
      )}
      {(manage || mine?.status === 'approved') &&
        <WorkBoard info={info} user={user} event={event} refresh={refresh} />}
      {!manage && <>
        {mine && <p><strong>{labels[mine.status]}</strong>{mine.decision && ' · ' + mine.decision}</p>}
        {mine?.status === 'approved' ? <>
          {!volunteer && <Collaboration id={event._id} info={info} />}
          <button disabled={busy} className="team-secondary" onClick={() => {
            if (window.confirm('Leave this team and lose your access?')) run('leave', mine);
          }}>Leave team</button>
        </> : mine?.status === 'pending' ? (
          <>
            {mine.escalatedAt ? <p>Awaiting admin review</p> :
              <details>
                <summary>Ask an admin for help</summary>
                <form onSubmit={e => {
                  e.preventDefault();
                  run('escalate', mine, { note:new FormData(e.currentTarget).get('note') });
                }}>
                  <label>Why do you need admin review?
                    <textarea name="note" maxLength={500} required />
                  </label>
                  <p>Only admins can see your note. The organizer can still decide your request.</p>
                  <button disabled={busy}>Request admin review</button>
                </form>
              </details>}
            <button disabled={busy} className="team-secondary" onClick={() => run('cancel', mine)}>Cancel request</button>
          </>
        ) : open ? (
          <form onSubmit={e => {
            e.preventDefault();
            run('request', null, Object.fromEntries(new FormData(e.currentTarget)));
          }}>
            <label>Why would you like to join?
              <textarea name="reason" rows={3} maxLength={500} required />
            </label>
            <label>Skills (optional)<input name="skills" maxLength={200} /></label>
            {volunteer && <>
              <strong>{user.name}</strong>
              <label>Contact<input name="contact" defaultValue={user.email} maxLength={150} /></label>
              <label>Availability<input name="availability" required maxLength={200} /></label>
              <label>Experience<textarea name="experience" maxLength={500} /></label>
              <label>Preferred department<select name="department"><option value="">Any</option>
                {info.departments.map(d => <option key={d}>{d}</option>)}</select></label>
            </>}
            <button disabled={busy} type="submit">Send request</button>
            <button disabled={busy} type="button" className="team-secondary" onClick={() => setOpen(false)}>Cancel</button>
          </form>
        ) : <button disabled={busy} onClick={() => setOpen(true)}>{volunteer ? 'Apply as volunteer' : 'Request to join'}</button>}
      </>}
      {busy && <p role="status">Saving...</p>}
      {error && <p role="alert">{error}</p>}
      {feedback && <p role="status">{feedback}</p>}
    </div>
  );
}
