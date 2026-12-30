import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import EventPrep from './EventPrep';

jest.mock('axios');

test('a volunteer can retry the saved library and open a shared plan without author controls', async () => {
  const summary = { _id: 'prep', title: 'Campus workshop', createdBy: 'organizer', source: 'template', updatedAt: '2030-05-01T00:00:00.000Z' };
  axios.get.mockRejectedValueOnce(new Error('Library temporarily unavailable'))
    .mockResolvedValueOnce({ data: [summary] })
    .mockResolvedValueOnce({ data: { ...summary, details: 'Bring supplies', blueprint: 'Arrange the demo tables' } });

  const user = userEvent.setup();
  render(<EventPrep apiBase="" getToken={() => 'test-session'} getErrorMessage={error => error.message}
    currentUser={{ id: 'volunteer', role: 'volunteer' }} />);

  expect(await screen.findByRole('alert')).toHaveTextContent('Library temporarily unavailable');
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  const plan = await screen.findByRole('button', { name: /Campus workshop/ });
  await user.click(plan);
  expect(await screen.findByText('Arrange the demo tables')).toBeInTheDocument();
  expect(plan).toHaveAttribute('aria-expanded', 'true');
  expect(plan).toHaveTextContent('Template');
  expect(screen.queryByRole('button', { name: 'Delete prep' })).toBeNull();
  expect(screen.queryByRole('button', { name: /generate blueprint/i })).toBeNull();
  expect(axios.get.mock.calls.map(([url]) => url)).toEqual([
    '/api/event-prep/mine?view=summary', '/api/event-prep/mine?view=summary', '/api/event-prep/prep',
  ]);
});
