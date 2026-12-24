import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router-dom';
import App from './App';

jest.mock('axios', () => ({
  get: jest.fn().mockResolvedValue({ data: [] }),
}));
jest.mock('@jitsi/react-sdk', () => ({ JitsiMeeting: () => null }));

test('opens the login form from the landing page', async () => {
  window.history.replaceState(null, '', '/');
  const user = userEvent.setup();
  render(<BrowserRouter><App /></BrowserRouter>);

  await user.click(screen.getByRole('button', { name: 'Get Started For Free' }));

  expect(await screen.findByRole('heading', { name: 'Welcome Back' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/login');
});
