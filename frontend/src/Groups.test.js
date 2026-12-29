import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import io from 'socket.io-client';
import Groups from './Groups';

jest.mock('axios');
jest.mock('socket.io-client');
jest.mock('@jitsi/react-sdk', () => ({ JitsiMeeting: () => null }));

test('a core member can type, correct a blank name and create a group', async () => {
  const user = userEvent.setup();
  const member = { id: 'owner', role: 'core' };
  const details = { name: 'Planning team', description: 'Discuss logistics' };
  axios.get.mockResolvedValueOnce({ data: [] });
  axios.post.mockResolvedValueOnce({ data: { ...details, _id: 'team', members: [member.id] } });
  render(<Groups apiBase="" getToken={() => 'session'} getErrorMessage={e => e.message} currentUser={member} />);
  const name = screen.getByLabelText('Group Name');
  const description = screen.getByLabelText('Brief Description');
  const create = screen.getByRole('button', { name: 'Create' });
  await user.type(name, '  ');
  await user.click(create);
  expect(screen.getByRole('alert')).toHaveTextContent('Enter a group name');
  expect(axios.post).not.toHaveBeenCalled();
  await user.type(name, details.name);
  await user.type(description, details.description);
  await user.click(create);
  expect(axios.post).toHaveBeenCalledWith('/api/groups/create', details, {
    headers: { Authorization: 'Bearer session' },
  });
  expect(await screen.findByRole('heading', { name: details.name })).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent(details.name);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(name).toHaveValue('');
  expect(description).toHaveValue('');
});

test('recovers missed history and merges overlapping messages and deletions on reconnect', async () => {
  const member = { id: 'member', name: 'Member', role: 'participant' };
  const group = { _id: 'team', name: 'Planning team', members: [member.id] };
  const old = { _id: 'old', text: 'Older message' };
  const missed = { _id: 'missed', text: 'Sent while offline' };
  const live = { _id: 'live', text: 'Received during sync' };
  let finishHistory;
  let historyRequests = 0;
  axios.get.mockImplementation((url) => {
    if (!url.includes('/messages')) return Promise.resolve({ data: [group] });
    historyRequests++;
    if (historyRequests === 1) return Promise.resolve({ data: [old] });
    return new Promise(resolve => { finishHistory = resolve; });
  });

  const events = new Map();
  const socket = {
    on: (name, handler) => events.set(name, handler),
    removeAllListeners: () => events.clear(),
    connect: jest.fn(),
    disconnect: jest.fn(),
    emitWithAck: jest.fn().mockResolvedValue({ ok: true }),
    timeout() { return this; },
  };
  io.mockReturnValue(socket);

  const user = userEvent.setup();
  render(<Groups apiBase="" getToken={() => 'test-session'} getErrorMessage={error => error.message} currentUser={member} />);
  await user.click(await screen.findByRole('button', { name: 'Join' }));
  await act(async () => events.get('connect')());
  expect(await screen.findByText(old.text)).toBeInTheDocument();

  act(() => events.get('disconnect')());
  await user.type(screen.getByRole('textbox', { name: 'Message' }), 'Draft while disconnected');
  expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled();

  act(() => { events.get('connect')(); });
  await waitFor(() => expect(finishHistory).toBeDefined());
  await act(async () => {
    events.get('message')(live);
    events.get('messageDeleted')(old._id);
    finishHistory({ data: [old, missed, live] });
  });

  expect(socket.emitWithAck.mock.calls).toEqual([['joinRoom', group._id], ['joinRoom', group._id]]);
  expect(screen.queryByText(old.text)).toBeNull();
  expect(screen.getByText(missed.text)).toBeInTheDocument();
  expect(screen.getAllByText(live.text)).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled();
});

test('long histories show only the latest page and load older messages on request', async () => {
  const member = { id: 'member', name: 'Member', role: 'participant' };
  const group = { _id: 'team', name: 'Planning team', members: [member.id] };
  const message = (n) => ({ _id: `m${String(n).padStart(3, '0')}`, text: `Message ${n}`, createdAt: new Date(Date.UTC(2030, 0, 1, 0, n)).toISOString() });
  // The server returns 51 (page size + 1) of the 60 messages, oldest first.
  const latest = Array.from({ length: 51 }, (_, index) => message(10 + index));
  const older = Array.from({ length: 9 }, (_, index) => message(1 + index));
  const urls = [];
  axios.get.mockReset();
  axios.get.mockImplementation((url) => {
    urls.push(url);
    if (!url.includes('/messages')) return Promise.resolve({ data: [group] });
    return Promise.resolve({ data: url.includes('before=') ? older : latest });
  });
  const events = new Map();
  io.mockReturnValue({
    on: (name, handler) => events.set(name, handler), removeAllListeners: () => events.clear(), connect: jest.fn(),
    disconnect: jest.fn(), emitWithAck: jest.fn().mockResolvedValue({ ok: true }), timeout() { return this; },
  });
  const user = userEvent.setup();
  render(<Groups apiBase="" getToken={() => 'test-session'} getErrorMessage={error => error.message} currentUser={member} />);
  await user.click(await screen.findByRole('button', { name: 'Join' }));
  await act(async () => events.get('connect')());

  expect(await screen.findByText('Message 60')).toBeInTheDocument();
  expect(screen.queryByText('Message 10')).toBeNull();
  expect(screen.getByText('Message 11')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Load older messages' }));
  expect(await screen.findByText('Message 1')).toBeInTheDocument();
  expect(screen.getByText('Message 11')).toBeInTheDocument();
  expect(urls.some((url) => url.includes('limit=51&before=m011'))).toBe(true);
  expect(screen.queryByRole('button', { name: 'Load older messages' })).toBeNull();
});
