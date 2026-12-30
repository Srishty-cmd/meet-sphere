import { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import { API_BASE } from './config';
import { authHeaders } from './session';
import { getErrorMessage } from './apiErrors';
import './EventWork.css';

const base = API_BASE + '/api/events';
const options = () => ({ headers: authHeaders() });
const stages = ['To do', 'In progress', 'Under review', 'Changes requested', 'Completed'];
const format = value => new Date(value).toLocaleString();
function Modal({ title, close, children }) {
  const ref = useRef();
  useEffect(() => {
    const node = ref.current;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog className="work-modal" ref={ref} onCancel={close} aria-label={title}>
    <header><h2>{title}</h2><button type="button" onClick={close}>Close</button></header>
    {children}
  </dialog>;
}

function Timeline({ rows }) {
  return <ol className="work-log">{rows.map(row => <li key={row._id}>
    <time>{format(row.createdAt)}</time> <strong>{row.actor}</strong> {row.action}
  </li>)}</ol>;
}

export function Inbox({ user, version }) {
  const [items, setItems] = useState([]);
  const [view, setView] = useState('');
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let ignore = false;
    setError('');
    const admin = view === 'Activity';
    axios.get(base + (admin ? '/activity' : '/inbox'), options()).then(({ data }) => {
      if (!ignore) (admin ? setLogs : setItems)(data);
    }).catch(() => { if (!ignore) setError('Could not load notifications.'); });
    return () => { ignore = true; };
  }, [version, view, retry]);
  async function mark(item) {
    try {
      await axios.patch(base + '/inbox/' + item.id, { read: !item.read }, options());
      setRetry(n => n + 1);
    } catch { setError('Could not change read status.'); }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(logs, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'meetsphere-activity.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const count = items.filter(i => !i.read).length;
  return <div className="team-tabs">
    <button onClick={() => setView('Notifications')}>Notifications ({count})</button>
    {user.role === 'admin' && <button onClick={() => setView('Activity')}>Platform activity</button>}
    {view && <Modal title={view} close={() => setView('')}>
      {error && <p role="alert">{error}</p>}
      {view === 'Activity' ? <>
        <button onClick={download}>Export JSON</button>
        <Timeline rows={logs.map(row => ({ ...row, action: row.title + ' / ' + row.action }))} />
      </> : <>
        {!items.length && <p>No notifications yet.</p>}
        {items.map(item => <article key={item.id} className="work-entry">
          <strong>{item.title}</strong> · {format(item.createdAt)}
          <p>{item.actor} · {item.action}</p>
          <button onClick={() => mark(item)}>{item.read ? 'Mark unread' : 'Mark read'}</button>
        </article>)}
      </>}
    </Modal>}
  </div>;
}

function Form({ action, run, task, label, children }) {
  return <form onSubmit={e => {
    e.preventDefault();
    const form = e.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    if (body.due) body.due = new Date(body.due).toISOString();
    if (task) body.taskId = task._id;
    run(action, body).then(ok => { if (ok) form.reset(); });
  }}>{children}<button type="submit">{label}</button></form>;
}

function Assignee({ members, selected }) {
  return <label>Volunteer<select name="assignee" defaultValue={selected || ''}>
    <option value="">Unassigned</option>
    {members.filter(m => m.role === 'volunteer').map(m => <option key={m.id} value={m.id}>
      {m.name}{m.skills ? ' / ' + m.skills : ''}
    </option>)}
  </select></label>;
}

function Task({ task, board, worker, run }) {
  const member = board.members.find(m => m.id === task.assignee);
  const review = task.state === 'Under review';
  const done = task.state === 'Completed';
  return <article className="work-entry">
    <h4>{task.title}</h4>
    <p>{member?.name || 'Unassigned'} · {task.priority} priority</p>
    <p>{task.department || 'General'} · {format(task.due)}</p>
    {!done && Date.parse(task.due) < Date.now() && <strong className="work-late">Overdue</strong>}
    {task.feedback && <p>Feedback · {task.feedback}</p>}
    {task.submission && <p>Work · {task.submission} ({task.hours} h)</p>}
    {done && <p>Verified {format(task.completedAt)}</p>}
    {worker && task.state === 'To do' && <button onClick={() => run('start', { taskId: task._id })}>Start task</button>}
    {worker && ['In progress', 'Changes requested'].includes(task.state) &&
      <Form action="submit" label="Submit work" run={run} task={task}>
        <label>Work completed<textarea name="submission" required maxLength={1000} defaultValue={task.submission} /></label>
        <label>Hours worked<input name="hours" type="number" min="0.01" step="0.01" max="1000" required defaultValue={task.hours || ''} /></label>
      </Form>}
    {board.coordinate && review && <>
      <button onClick={() => run('complete', { taskId: task._id })}>Verify completion</button>
      <Form action="revise" label="Request changes" run={run} task={task}>
        <label>Feedback<input name="feedback" required maxLength={500} /></label>
      </Form>
    </>}
    {board.coordinate && !done && <details>
      <summary>Reassign task</summary>
      <p>Reassigning restarts the task and clears the submission.</p>
      <Form action="reassign" label="Reassign" run={run} task={task}>
        <Assignee members={board.members} selected={member?.id} />
      </Form>
    </details>}
  </article>;
}

function Ownership({ board, run, user, event }) {
  const target = board.transfer?.to;
  const recipient = target && target === (user.id || user._id);
  if (!board.manage && !recipient) return null;
  return <section className="work-entry">
    <h3>Ownership</h3>
    {target ? <>
      <p>{recipient ? 'You have been offered ownership.' : 'Awaiting acceptance from ' + (board.members.find(m => m.id === target)?.name || 'a team member')}</p>
      {recipient && <button onClick={() => run('accept')}>Accept ownership</button>}
      <button onClick={() => run('cancel-transfer')}>{recipient ? 'Decline offer' : 'Cancel transfer'}</button>
    </> : <Form action="offer" run={run} label="Offer ownership">
      <label>New owner<select name="to" required defaultValue="">
        <option value="">Choose an approved Core Member</option>
        {board.members.filter(m => m.role === 'core').map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select></label>
      <p>The current owner keeps control until acceptance. A former Core owner becomes a read-only collaborator.</p>
    </Form>}
    {user.role === 'admin' && event.createdBy !== (user.id || user._id) && <details>
      <summary>Admin recovery</summary>
      <Form action="recover" label="Take ownership" run={run}>
        <label>Reason for recovery<input required maxLength={200} name="reason" /></label>
      </Form>
    </details>}
  </section>;
}

export function WorkBoard({ event, user, info, refresh }) {
  const [open, setOpen] = useState(false);
  const [board, setBoard] = useState(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [advice, setAdvice] = useState(null);
  const [draft, setDraft] = useState('');
  const url = base + '/' + event._id + '/work';
  const worker = user.role === 'volunteer';
  const load = useCallback(signal => {
    axios.get(url, { ...options(), signal }).then(({ data }) => {
      if (!signal.aborted) setBoard(data);
    }).catch(err => {
      if (!signal.aborted) {
        setBoard(null);
        setError(getErrorMessage(err, 'Could not load work.'));
      }
    });
  }, [url]);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [open, info, load]);
  async function run(action, body = {}) {
    if (busy || !board) return false;
    if (['recover', 'accept', 'reassign'].includes(action) && !window.confirm('Confirm this change?')) return false;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const { data } = await axios.post(url + '/' + action, { ...body, version: board.version }, options());
      if (action === 'advice') setAdvice(data);
      else {
        setFeedback(data.message);
        if (action === 'assign') setDraft('');
        refresh();
      }
      return true;
    } catch (err) {
      setError(getErrorMessage(err, 'Could not save changes.'));
      refresh();
      return false;
    } finally { setBusy(false); }
  }
  return <>
    <button onClick={() => { setOpen(true); setFeedback(''); setError(''); }}>
      {info.transfer?.to === (user.id || user._id) ? 'Review ownership offer' : worker ? 'My tasks and hours' : 'Open work board'}
    </button>
    {open && <Modal title={event.title} close={() => { setOpen(false); setBoard(null); }}>
      {error && <p role="alert">{error}</p>}
      {feedback && <p role="status">{feedback}</p>}
      {!board && !error && <p>Loading board…</p>}
      {board && <fieldset disabled={busy}>
        <div className="work-stats">
          <strong>{board.stats.completed} / {board.stats.total} complete</strong>
          <span>{board.stats.hours} verified hours</span>
          <span>{board.stats.overdue} overdue</span>
          {!worker && <span>{board.stats.unassigned} unassigned</span>}
        </div>
        {board.coordinate && <details className="work-entry">
          <summary>Departments and new tasks</summary>
          <Form action="department" label="Add department" run={run}>
            <label>Department name<input name="name" maxLength={80} required /></label>
          </Form>
          {board.suggestions.length > 0 && <label>Use an approved Event Prep suggestion
            <select value="" onChange={e => setDraft(e.target.value)}>
              <option value="">Select task</option>
              {board.suggestions.map((t,i) => <option key={i} value={t.title}>{t.title}</option>)}
            </select>
          </label>}
          <Form action="assign" label="Create task" run={run}>
            <label>Task title<input required name="title" maxLength={150} value={draft} onChange={e => setDraft(e.target.value)} /></label>
            <label>Department<select name="department"><option value="">General</option>
              {board.departments.map(d => <option key={d}>{d}</option>)}
            </select></label>
            <Assignee members={board.members} />
            <label>Priority<select name="priority"><option>Normal</option><option>High</option><option>Low</option></select></label>
            <label>Deadline<input name="due" type="datetime-local" required /></label>
          </Form>
          <button onClick={() => run('advice')}>Suggest assignments and summarize progress</button>
          {advice && <p style={{ whiteSpace: 'pre-wrap' }}>{advice.demo ? 'Local skill matching' : 'AI suggestions'}{'\n'}{advice.text}</p>}
        </details>}
        <div className="work-grid">
          {stages.map(stage => <section key={stage}><h3>{stage}</h3>
            {board.tasks.filter(t => t.state === stage).map(task =>
              <Task key={task._id} task={task} board={board} worker={worker} run={run} />)}
          </section>)}
        </div>
        <Ownership board={board} run={run} user={user} event={event} />
        {!worker && <details className="work-entry"><summary>Activity history</summary><Timeline rows={board.history} /></details>}
      </fieldset>}
    </Modal>}
  </>;
}
