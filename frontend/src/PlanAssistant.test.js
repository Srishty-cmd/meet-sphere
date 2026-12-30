import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import PlanAssistant from './PlanAssistant';

jest.mock('axios');
const props = {
  apiBase: '', getToken: () => 'session', getErrorMessage: (error) => error.message,
  events: [{ _id: 'event1', title: 'Spring workshop' }],
};
const proposal = {
  kind: 'tasks', demo: true, basedOn: { registered: 12, capacity: 20, waitlistCount: 0 },
  items: [{ title: 'Staff the check-in desk', detail: 'Scan tickets' }, { title: 'Test audio', detail: '' }],
};

test('nothing is saved until the organizer reviews, edits and approves', async () => {
  axios.post.mockResolvedValueOnce({ data: proposal }).mockResolvedValueOnce({ data: { kind: 'tasks', items: [proposal.items[0]] } });
  const user = userEvent.setup();
  render(<PlanAssistant {...props} />);

  await user.click(screen.getByRole('button', { name: 'Propose volunteer tasks' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Choose one of your events first.');
  expect(axios.post).not.toHaveBeenCalled();

  await user.selectOptions(screen.getByLabelText('Event'), 'event1');
  await user.click(screen.getByRole('button', { name: 'Propose volunteer tasks' }));
  expect(await screen.findByText('Template proposal')).toBeInTheDocument();
  expect(screen.getByText(/based on 12 registered, capacity 20/)).toBeInTheDocument();
  expect(axios.post).toHaveBeenCalledTimes(1);

  await user.click(screen.getByRole('button', { name: 'Remove Test audio' }));
  await user.click(screen.getByRole('button', { name: 'Approve and save' }));
  expect(await screen.findByText('Saved the volunteer task list to the event.')).toBeInTheDocument();
  const [url, body] = axios.post.mock.calls[1];
  expect(url).toBe('/api/event-prep/plan/apply');
  expect(body).toEqual({ eventId: 'event1', kind: 'tasks', items: [proposal.items[0]] });
  expect(screen.queryByText('Template proposal')).toBeNull();
});

test('discarding saves nothing and an API error is shown', async () => {
  axios.post.mockReset();
  axios.post.mockResolvedValueOnce({ data: proposal }).mockRejectedValueOnce(new Error('AI offline'));
  const user = userEvent.setup();
  render(<PlanAssistant {...props} />);
  await user.selectOptions(screen.getByLabelText('Event'), 'event1');
  await user.click(screen.getByRole('button', { name: 'Propose volunteer tasks' }));
  await user.click(await screen.findByRole('button', { name: 'Discard' }));
  expect(screen.queryByText('Template proposal')).toBeNull();
  expect(axios.post).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole('button', { name: 'Propose schedule' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('AI offline');
});
