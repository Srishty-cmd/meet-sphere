const { test, expect } = require('@playwright/test');
const { PASSWORD, USERS } = require('./constants');

async function signIn(page, user) {
  await page.goto('/login');
  await page.getByLabel('Email Address').fill(user.email);
  await page.getByPlaceholder('Enter your password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Login to your space' }).click();
  await expect(page).toHaveURL(/\/home$/);
}

test('an attendee registers, shows a ticket and the organizer checks them in with a live count', async ({ browser, request }) => {
  const title = `Check-in demo ${Date.now()}`;
  const login = await request.post('/api/auth/login', { data: { email: USERS.organizer.email, password: PASSWORD } });
  const { token } = await login.json();
  const created = await request.post('/api/events/create', {
    headers: { Authorization: `Bearer ${token}` },
    data: { title, description: 'Door check', date: '2031-03-01', location: 'Main hall', category: 'Demo', capacity: 5 },
  });
  expect(created.status()).toBe(201);

  const organizerPage = await (await browser.newContext()).newPage();
  const attendeePage = await (await browser.newContext()).newPage();
  await signIn(organizerPage, USERS.organizer);
  await signIn(attendeePage, USERS.attendee);
  const watcherPage = await (await browser.newContext()).newPage();
  await signIn(watcherPage, USERS.organizer);
  await watcherPage.goto('/dashboard');
  const card = (page) => page.locator('.dashboard-event-card', { hasText: title });

  await organizerPage.goto('/dashboard');
  await card(organizerPage).getByRole('button', { name: 'Check-in' }).click();
  await expect(card(organizerPage).getByText('0 of 0 registered attendees checked in')).toBeVisible();

  await attendeePage.goto('/dashboard');
  await expect(card(attendeePage).getByText('5 of 5 left')).toBeVisible();
  await card(attendeePage).getByRole('button', { name: 'Join event' }).click();
  await expect(card(attendeePage).getByRole('button', { name: 'Leave event' })).toBeVisible();
  await card(attendeePage).getByRole('button', { name: 'Show ticket' }).click();
  await expect(card(attendeePage).getByAltText('Check-in QR code')).toBeVisible();
  const code = (await card(attendeePage).locator('.ticket-code').textContent()).trim();

  // A second organizer session watching the same event must update without reloading.
  await card(watcherPage).getByRole('button', { name: 'Check-in' }).click();
  await expect(card(watcherPage).getByText('0 of 1 registered attendees checked in')).toBeVisible();
  await card(organizerPage).getByLabel('Ticket code').fill(code);
  await card(organizerPage).getByRole('button', { name: 'Check in', exact: true }).click();
  await expect(card(organizerPage).getByText('Alex Attendee is checked in.')).toBeVisible();
  await expect(card(organizerPage).getByText('1 of 1 registered attendees checked in')).toBeVisible();
  await expect(card(watcherPage).getByText('1 of 1 registered attendees checked in')).toBeVisible({ timeout: 10000 });

  await card(organizerPage).getByLabel('Ticket code').fill(code);
  await card(organizerPage).getByRole('button', { name: 'Check in', exact: true }).click();
  await expect(card(organizerPage).getByText('Alex Attendee was already checked in.')).toBeVisible();
  await expect(card(organizerPage).getByText('1 of 1 registered attendees checked in')).toBeVisible();

  // After leaving, the old ticket no longer works.
  await card(attendeePage).getByRole('button', { name: 'Leave event' }).click();
  await expect(card(attendeePage).getByRole('button', { name: 'Join event' })).toBeVisible();
  await card(organizerPage).getByLabel('Ticket code').fill(code);
  await card(organizerPage).getByRole('button', { name: 'Check in', exact: true }).click();
  await expect(card(organizerPage).getByRole('alert')).toContainText('no longer registered');
});
