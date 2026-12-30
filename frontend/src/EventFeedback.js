import { useState } from 'react';
import axios from 'axios';
import { API_BASE } from './config';
import { authHeaders } from './session';
import { getErrorMessage } from './apiErrors';

export default function EventFeedback({ id, manage }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState('');
  const path = API_BASE + '/api/events/' + id + '/feedback';
  async function run(mode, body) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const { data } = await axios.request({
        url: path + (mode === 'analyze' ? '/sentiment' : ''), method: body ? 'POST' : 'GET',
        headers: authHeaders(), data: body,
      });
      if (mode === 'analyze') setSummary(data.text);
      else setData(data);
    } catch (err) { setError(getErrorMessage(err, 'Could not load feedback.')); }
    finally { setBusy(false); }
  }
  return <details className="event-team" onToggle={e => { if (e.currentTarget.open) run('load'); }}>
    <summary>{manage ? 'Feedback analytics' : 'Event feedback'}</summary>
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">Working…</p>}
    {manage && data?.rows && <>
      <h4>{data.average === null ? 'No responses yet' : data.average + ' / 5 · ' + data.rows.length + ' responses'}</h4>
      {data.distribution.map((n, i) => <div key={i}>{i + 1} ★ <meter min="0" max={data.rows.length || 1} value={n} /> {n}</div>)}
      {data.rows.length > 0 && <>
        {data.ai && <p>AI analysis sends up to 50 comments and ratings to Gemini without account names.</p>}
        <button disabled={busy} onClick={() => run('analyze')}>{data.ai ? 'Analyze sentiment' : 'Summarize ratings'}</button>
        {summary && <p>{summary}</p>}
        {data.rows.map((row, i) => <p key={i}><strong>{row.author || 'Anonymous'} · {row.rating} ★</strong> {row.comment}</p>)}
      </>}
    </>}
    {!manage && data && (data.submitted ? <p role="status">Thank you for your feedback.</p> :
      <form onSubmit={e => {
        e.preventDefault();
        const values = new FormData(e.currentTarget);
        run('send', { rating: Number(values.get('rating')), comment: values.get('comment'), anonymous: values.has('anonymous') });
      }}>
        <label>Rating<select required name="rating" defaultValue="">
          <option value="">Choose a rating</option>
          {[5,4,3,2,1].map(n => <option key={n} value={n}>{'★'.repeat(n)} ({n}/5)</option>)}
        </select></label>
        <label>Comments (optional)<textarea name="comment" rows={3} maxLength={1500} /></label>
        <label><input style={{width:'auto'}} type="checkbox" defaultChecked name="anonymous" /> Hide my name from organizers</label>
        <button disabled={busy}>Submit feedback</button>
      </form>)}
  </details>;
}
