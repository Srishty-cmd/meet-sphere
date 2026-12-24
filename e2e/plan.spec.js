const { test, expect } = require('@playwright/test');
const { PASSWORD, USERS } = require('./constants');

test('an organizer proposes, trims and approves a schedule that then appears on the event', async ({ page, request }) => {
  const title = `AI plan demo ${Date.now()}`;
  const login = await request.post('/api/auth/login', { data: { email: USERS.organizer.email, password: PASSWORD } });
  const { token } = await login.json();
  const created = await request.post('/api/events/create', {
    headers: { Authorization: `Bearer ${token}` },
    data: { title, description: 'Plan me', date: '2031-04-01T10:00:00.000Z', location: 'Studio B', category: 'Workshop', capacity: 30 },
  });
  expect(created.status()).toBe(201);
  const eventId = (await created.json())._id;

  await page.goto('/login');
  await page.getByLabel('Email Address').fill(USERS.organizer.email);
  await page.getByPlaceholder('Enter your password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Login to your space' }).click();
  await expect(page).toHaveURL(/\/home$/);

  await page.goto('/event-prep');
  await page.getByLabel('Event', { exact: true }).selectOption({ label: title });
  await page.getByRole('button', { name: 'Propose schedule' }).click();
  await expect(page.getByText('Template proposal')).toBeVisible();
  await expect(page.getByText('Doors open and check-in')).toBeVisible();

  // Nothing is saved yet.
  let plan = await (await request.get(`/api/event-prep/plan/${eventId}`, { headers: { Authorization: `Bearer ${token}` } })).json();
  expect(plan.schedule).toHaveLength(0);

  await page.getByRole('button', { name: 'Remove Break and networking' }).click();
  await page.getByRole('button', { name: 'Approve and save' }).click();
  await expect(page.getByText('Saved the schedule to the event.')).toBeVisible();

  plan = await (await request.get(`/api/event-prep/plan/${eventId}`, { headers: { Authorization: `Bearer ${token}` } })).json();
  expect(plan.schedule.map((slot) => slot.title)).not.toContain('Break and networking');
  expect(plan.schedule.length).toBeGreaterThan(3);

  await page.goto('/dashboard');
  const card = page.locator('.dashboard-event-card', { hasText: title });
  await card.getByRole('button', { name: 'View details' }).click();
  await expect(card.getByText('Doors open and check-in')).toBeVisible();
});
