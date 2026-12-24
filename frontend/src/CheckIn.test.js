import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { CheckInPanel, TicketButton } from './CheckIn';

jest.mock('axios');
const handlers = {};
jest.mock('socket.io-client', () => ({
  io: () => ({ on: (name, fn) => { handlers[name] = fn; }, emit: jest.fn(), disconnect: jest.fn() }),
}));

const props = { apiBase: '', eventId: 'event1', getToken: () => 'session', getErrorMessage: (error) => error.message };

test('an attendee can open a QR ticket and sees the fallback code', async () => {
  axios.get.mockResolvedValueOnce({ data: { token: 'event1.user1.signature' } });
  render(<TicketButton {...props} />);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Show ticket' }));
  expect(await screen.findByAltText('Check-in QR code')).toBeInTheDocument();
  expect(screen.getByText('event1.user1.signature')).toBeInTheDocument();
});

test('an organizer checks someone in, sees repeat scans and a live count update', async () => {
  const roster = (checked) => ({ data: [
    { _id: 'a', role: 'participant', checkedIn: checked }, { _id: 'b', role: 'participant', checkedIn: false },
    { _id: 'c', role: 'volunteer', checkedIn: false },
  ] });
  axios.get.mockResolvedValueOnce(roster(false)).mockResolvedValue(roster(true));
  axios.post.mockResolvedValueOnce({ data: { status: 'checked-in', person: { name: 'Alex' } } })
    .mockResolvedValueOnce({ data: { status: 'already-checked-in', person: { name: 'Alex' } } })
    .mockRejectedValueOnce(new Error('This ticket is not valid for this event'));
  const user = userEvent.setup();
  render(<CheckInPanel {...props} />);
  await user.click(screen.getByRole('button', { name: 'Check-in' }));
  expect(await screen.findByText('0 of 2 registered attendees checked in')).toBeInTheDocument();

  const input = screen.getByLabelText('Ticket code');
  await user.type(input, 'ticket-one');
  await user.click(screen.getByRole('button', { name: 'Check in' }));
  expect(await screen.findByText('Alex is checked in.')).toBeInTheDocument();
  expect(await screen.findByText('1 of 2 registered attendees checked in')).toBeInTheDocument();

  await user.type(input, 'ticket-one');
  await user.click(screen.getByRole('button', { name: 'Check in' }));
  expect(await screen.findByText('Alex was already checked in.')).toBeInTheDocument();

  await user.type(input, 'bad');
  await user.click(screen.getByRole('button', { name: 'Check in' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('not valid for this event');

  const before = axios.get.mock.calls.length;
  handlers.checkInUpdate({ eventId: 'event1' });
  await screen.findByText('1 of 2 registered attendees checked in');
  expect(axios.get.mock.calls.length).toBeGreaterThan(before);
});
