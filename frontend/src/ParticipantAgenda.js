import { useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from './config';
import { authHeaders, getStoredToken } from './session';

const url = API_BASE + '/api/events/';
export const ended = event => !!(event.cancelledAt || event.archivedAt) || Date.parse(event.endsAt) <= Date.now();
const byDate = (a, b) => Date.parse(a.date) - Date.parse(b.date);

export function useAgenda(user, page) {
  const token = user?.role === 'participant' && page === 'dashboard' && getStoredToken();
  const [tab, select] = useState('All events');
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    select('All events');
    setSaved(null);
    setError('');
    if (!token) return;
    const request = new AbortController();
    axios.get(url + 'bookmarks', { headers: authHeaders(token), signal: request.signal })
      .then(({ data }) => { if (!request.signal.aborted) setSaved(data); })
      .catch(() => { if (!request.signal.aborted) setError('Could not load saved events. Refresh to retry.'); });
    return () => request.abort();
  }, [token]);

  async function toggle(id) {
    setBusy(true);
    setError('');
    try {
      const config = { headers: authHeaders(token) };
      const path = url + id + '/bookmark';
      const result = saved.includes(id) ? await axios.delete(path, config) : await axios.put(path, {}, config);
      if (token === getStoredToken()) setSaved(result.data);
    } catch {
      setError('Could not update your saved events. Try again.');
    } finally { setBusy(false); }
  }

  function sections(events, joined, waiting) {
    return {
      'All events': events.filter(e => !e.archivedAt),
      'My calendar': events.filter(e => !ended(e) && (joined.includes(e._id) || waiting.includes(e._id))).sort(byDate),
      Saved: events.filter(e => saved?.includes(e._id)).sort(byDate),
      History: events.filter(e => ended(e) && joined.includes(e._id)).sort((a,b) => byDate(b,a)),
    };
  }
  return { tab, select, sections, error, saved, busy, toggle };
}

export function AgendaTabs({ agenda, sections }) {
  return <>
    <nav className="team-tabs" aria-label="Participant events">
      {Object.entries(sections).map(([name, rows]) =>
        <button key={name} type="button" aria-pressed={agenda.tab === name} onClick={() => agenda.select(name)}>
          {name} <b>{rows.length}</b>
        </button>)}
    </nav>
    <p className="page-subtitle">Registered and saved events get an inbox reminder within 24 hours of the start. Saving an event does not reserve a seat.</p>
    {agenda.error && <p role="alert">{agenda.error}</p>}
  </>;
}
