import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router-dom';
import axios from 'axios';
import App from './App';

jest.mock('axios', () => ({
  get: jest.fn().mockResolvedValue({ data: [] }),
  request: jest.fn(),
}));
jest.mock('@jitsi/react-sdk', () => ({ JitsiMeeting: () => null }));

afterEach(() => localStorage.clear());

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
