import { useEffect, useState } from 'react';
import axios from 'axios';
import { API_BASE } from './config';
import { authHeaders } from './session';

const base = API_BASE + '/api/events/certificates';

export default function Certificates() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    axios.get(base, { headers: authHeaders(), signal: controller.signal })
      .then(({ data }) => setItems(data))
      .catch(() => { if (!controller.signal.aborted) setError('Certificates could not be loaded.'); });
    return () => controller.abort();
  }, []);
  async function download(code) {
    setError('');
    try {
      const { data } = await axios.get(base + '/' + code + '/pdf', { headers: authHeaders(), responseType: 'blob' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(data);
      a.download = 'MeetSphere-' + code + '.pdf';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    } catch { setError('Download failed. Please try again.'); }
  }
  return <section className="award-list">
    <h3>My certificates</h3>
    {error && <p role="alert">{error}</p>}
    {!items && !error && <p>Checking eligibility…</p>}
    {items?.length === 0 && <p>Certificates appear after an event ends for checked-in participants, volunteers with verified work and organizers.</p>}
    {items?.map(item => <article key={item.code}>
      <small>{item.kind} · {item.dateLabel}</small>
      <h4>{item.title}</h4>
      <button type="button" onClick={() => download(item.code)}>Download PDF</button>
      <a href={base + '/' + item.code + '/verify'} target="_blank" rel="noreferrer">Verify</a>
    </article>)}
  </section>;
}
