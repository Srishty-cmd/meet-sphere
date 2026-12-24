import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import io from 'socket.io-client';
import Groups from './Groups';

jest.mock('axios');
jest.mock('socket.io-client');
jest.mock('@jitsi/react-sdk', () => ({ JitsiMeeting: () => null }));

test('recovers missed history and merges overlapping messages and deletions on reconnect', async () => {
  const member = { id: 'member', name: 'Member', role: 'participant' };
  const group = { _id: 'team', name: 'Planning team', members: [member.id] };
  const old = { _id: 'old', text: 'Older message' };
  const missed = { _id: 'missed', text: 'Sent while offline' };
  const live = { _id: 'live', text: 'Received during sync' };
  let finishHistory;
  let historyRequests = 0;
  axios.get.mockImplementation((url) => {
    if (!url.endsWith('/messages')) return Promise.resolve({ data: [group] });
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
