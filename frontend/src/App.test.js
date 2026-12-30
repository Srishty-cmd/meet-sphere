import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router-dom';
import axios from 'axios';
import App from './App';

jest.mock('axios', () => ({
  get: jest.fn().mockResolvedValue({ data: [] }),
  post: jest.fn(),
  request: jest.fn(),
}));
jest.mock('socket.io-client', () => ({ io: () => ({
  on: jest.fn(), removeAllListeners: jest.fn(), disconnect: jest.fn(),
}) }));
jest.mock('@jitsi/react-sdk', () => ({ JitsiMeeting: () => null }));

afterEach(() => localStorage.clear());

test('shows a newly created event on redirect without a browser reload', async () => {
  window.history.replaceState(null, '', '/create');
  localStorage.setItem('token', 'test-session');
  localStorage.setItem('user', JSON.stringify({ id: 'owner', name: 'Organizer', role: 'core' }));
  const events = [];
  axios.get.mockImplementation(async url => ({ data: url.endsWith('/api/events') ? [...events] : [] }));
  axios.post.mockImplementationOnce(async (url, payload) => {
    const event = { ...payload, _id: 'new-event', createdBy: 'owner' };
    events.push(event);
    return { data: event };
  });
  const { container } = render(<BrowserRouter><App /></BrowserRouter>);
  const form = container.querySelector('form');
  for (const [name, value] of Object.entries({
    title: 'Coding competition', date: '2030-01-01', time: '10:00',
    category: 'Technology', location: 'Lab', description: 'Team coding contest',
  })) {
    fireEvent.change(form.elements.namedItem(name), { target: { value } });
  }
  fireEvent.submit(form);
  expect(await screen.findByRole('heading', { name: 'Coding competition' }, { timeout: 3500 })).toBeVisible();
  expect(window.location.pathname).toBe('/dashboard');
});

test('opens the login form from the landing page', async () => {
  window.history.replaceState(null, '', '/');
  const user = userEvent.setup();
  render(<BrowserRouter><App /></BrowserRouter>);

  await user.click(screen.getByRole('button', { name: 'Get Started For Free' }));

  expect(await screen.findByRole('heading', { name: 'Welcome Back' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/login');
});

test('joins and leaves an event from the dashboard', async () => {
  window.history.replaceState(null, '', '/dashboard');
  localStorage.setItem('token', 'test-session');
  localStorage.setItem('user', JSON.stringify({ id: 'person', name: 'Participant', role: 'participant' }));
  const event = { _id: 'workshop', title: 'Campus workshop', participantCount: 0 };
  axios.get.mockImplementation((url) => Promise.resolve({ data: url.endsWith('/joined-events') ? [] : [event] }));
  axios.request
    .mockResolvedValueOnce({ data: { event: { ...event, participantCount: 1 }, message: 'Joined event successfully' } })
    .mockResolvedValueOnce({ data: { event, message: 'Left event successfully' } });

  const user = userEvent.setup();
  render(<BrowserRouter><App /></BrowserRouter>);
  await user.click(await screen.findByRole('button', { name: 'Join event' }));
  await user.click(await screen.findByRole('button', { name: 'Leave event' }));
  expect(await screen.findByRole('button', { name: 'Join event' })).toBeEnabled();
  expect(axios.request.mock.calls.map(([config]) => config.method)).toEqual(['POST', 'DELETE']);
});

test('lets a visitor explore the event catalog from the landing page', async () => {
  window.history.replaceState(null, '', '/');
  axios.get.mockResolvedValue({ data: [{ _id: 'event', title: 'Campus Tech Talk', participantCount: 2 }] });
  render(<BrowserRouter><App /></BrowserRouter>);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Explore events' }));
  expect(await screen.findByRole('heading', { name: 'Campus Tech Talk' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/dashboard');
});

test('shows a retryable error on the dashboard when events fail to load', async () => {
  window.history.replaceState(null, '', '/dashboard');
  const event = { _id: 'retry-event', title: 'Retry workshop', participantCount: 0 };
  axios.get.mockReset();
  axios.get.mockRejectedValueOnce(new Error('Events offline')).mockResolvedValue({ data: [event] });
  const user = userEvent.setup();
  render(<BrowserRouter><App /></BrowserRouter>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Events offline');
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Retry workshop')).toBeInTheDocument();
});

test('home reports a load failure instead of claiming there are no events', async () => {
  window.history.replaceState(null, '', '/home');
  localStorage.setItem('token', 'test-session');
  localStorage.setItem('user', JSON.stringify({ id: 'person', name: 'Participant', role: 'participant' }));
  axios.get.mockReset();
  axios.get.mockImplementation((url) => url.endsWith('/joined-events')
    ? Promise.resolve({ data: [] }) : Promise.reject(new Error('Events offline')));
  render(<BrowserRouter><App /></BrowserRouter>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Events offline');
  expect(screen.queryByText('No upcoming events scheduled.')).toBeNull();
});

test('a full event offers a waitlist and lets the participant leave it', async () => {
  window.history.replaceState(null, '', '/dashboard');
  localStorage.setItem('token', 'test-session');
  localStorage.setItem('user', JSON.stringify({ id: 'person', name: 'Participant', role: 'participant' }));
  const full = { _id: 'full', title: 'Tiny workshop', participantCount: 2, capacity: 2, spotsLeft: 0, waitlistCount: 0 };
  axios.get.mockReset();
  axios.get.mockImplementation((url) => Promise.resolve({ data: url.endsWith('/joined-events') ? [] : [full] }));
  axios.request.mockReset();
  axios.request
    .mockResolvedValueOnce({ data: { waitlisted: true, event: { ...full, waitlistCount: 1 }, message: 'You are on the waitlist' } })
    .mockResolvedValueOnce({ data: { event: full, message: 'Left event successfully' } });
  const user = userEvent.setup();
  render(<BrowserRouter><App /></BrowserRouter>);
  expect(await screen.findByText(/Full/)).toBeInTheDocument();
  await user.click(await screen.findByRole('button', { name: 'Join waitlist' }));
  expect(await screen.findByRole('status')).toHaveTextContent('You are on the waitlist');
  await user.click(await screen.findByRole('button', { name: 'Leave waitlist' }));
  expect(await screen.findByRole('button', { name: 'Join waitlist' })).toBeEnabled();
});

test('shows a waitlist place and a promotion notice that can be dismissed', async () => {
  window.history.replaceState(null, '', '/dashboard');
  localStorage.setItem('token', 'test-session');
  localStorage.setItem('user', JSON.stringify({ id: 'person', name: 'Participant', role: 'participant' }));
  const full = { _id: 'full', title: 'Tiny workshop', participantCount: 1, capacity: 1, spotsLeft: 0, waitlistCount: 2 };
  axios.get.mockReset();
  axios.get.mockImplementation((url) => Promise.resolve({ data: url.endsWith('/joined-events')
    ? [{ ...full, waitlisted: true, waitlistPosition: 2 }]
    : url.endsWith('/notices') ? [{ message: 'A seat opened up for "Earlier talk".', createdAt: '2030-01-01' }] : [full] }));
  const user = userEvent.setup();
  render(<BrowserRouter><App /></BrowserRouter>);
  expect(await screen.findByText('#2 on the waitlist')).toBeInTheDocument();
  expect(await screen.findByText(/A seat opened up for "Earlier talk"/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Dismiss' }));
  expect(screen.queryByText(/A seat opened up/)).toBeNull();
});
