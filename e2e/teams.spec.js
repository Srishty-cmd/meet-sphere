const { test, expect } = require('@playwright/test');
const { PASSWORD, USERS } = require('./constants');

test('two Core dashboards request, approve, grant editing and revoke access live', async ({ browser, request }) => {
  const title = 'Team test ' + Date.now();
  const login = await request.post('/api/auth/login', { data: { email: USERS.organizer.email, password: PASSWORD } });
  const { token } = await login.json();
  const created = await request.post('/api/events/create', {
    headers: { Authorization: 'Bearer ' + token },
    data: { title, description: 'Organize together', date: '2031-05-01', location: 'Lab', category: 'Workshop' },
  });
  expect(created.status()).toBe(201);
  async function dashboard(user) {
    const page = await browser.newPage();
    await page.goto('/login');
    await page.getByLabel('Email Address').fill(user.email);
    await page.getByPlaceholder('Enter your password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Login to your space' }).click();
    await expect(page).toHaveURL(/\/home$/);
    await page.goto('/dashboard');
    return page;
  }
  const [owner, other] = await Promise.all([dashboard(USERS.organizer), dashboard(USERS.collaborator)]);
  const card = page => page.locator('.dashboard-event-card', { hasText: title });
  const button = (page, name) => card(page).getByRole('button', { name, exact: true });
  await other.getByRole('button', { name: /Explore Events/ }).click();
  await button(other, 'Request to join').click();
  await expect(button(other, 'Join event')).toHaveCount(0);
  await card(other).getByLabel(/Why would/).fill('I can run the registration desk');
  await button(other, 'Send request').click();
  await other.getByRole('button', { name: /My Requests/ }).click();
  await expect(button(other, 'Cancel request')).toBeVisible();
  await card(owner).getByText(/Manage team.*1 pending/).click();
  await expect(card(owner).getByText('I can run the registration desk')).toBeVisible();
  await button(owner, 'Approve').click();
  await expect(card(other).getByText('Approved', { exact: true })).toBeVisible();
  await other.getByRole('button', { name: /My Collaborations/ }).click();
  await card(other).getByText('Team, tasks and analytics').click();
  await expect(card(other).getByText(/0 registered/)).toBeVisible();
  await expect(button(other, 'Edit')).toHaveCount(0);
  await button(owner, 'Allow editing').click();
  await expect(button(owner, 'Revoke editing')).toBeVisible();
  await button(other, 'Edit').click();
  await expect(card(other).getByLabel('Title', { exact: true })).toBeVisible();
  await expect(button(other, 'Delete')).toHaveCount(0);
  await card(other).getByLabel('Location', { exact: true }).fill('North auditorium');
  await button(other, 'Save changes').click();
  await expect(card(owner).getByText(/North auditorium/)).toBeVisible();
  await expect(card(other).getByLabel('Title', { exact: true })).toHaveCount(0);
  await button(other, 'Edit').click();
  await button(owner, 'Revoke editing').click();
  await expect(card(other).getByLabel('Title', { exact: true })).toHaveCount(0);
  await expect(button(other, 'Edit')).toHaveCount(0);
  owner.once('dialog', dialog => dialog.accept());
  await button(owner, 'Remove from team').click();
  await expect(card(other)).toHaveCount(0);
  await other.getByRole('button', { name: /My Requests/ }).click();
  await expect(card(other).getByText('Removed', { exact: true })).toBeVisible();
  await expect(button(other, 'Edit')).toHaveCount(0);
  await button(other, 'Request to join').click();
  await card(other).getByLabel(/Why would/).fill('Take the lead');
  await button(other, 'Send request').click();
  await button(owner, 'Approve').click();
  await button(owner, 'Open work board').click();
  await owner.getByLabel('New owner').selectOption({ label: USERS.collaborator.name });
  await owner.getByRole('button', { name: 'Offer ownership' }).click();
  await button(other, 'Review ownership offer').click();
  other.once('dialog', dialog => dialog.accept());
  await other.getByRole('button', { name: 'Accept ownership' }).click();
  await other.getByRole('button', { name: /My Events/ }).click();
  await expect(button(other, 'Delete')).toBeVisible();
  await owner.getByRole('button', { name: /My Collaborations/ }).click();
  await expect(button(owner, 'Open work board')).toBeVisible();
  await expect(button(owner, 'Delete')).toHaveCount(0);
  await owner.getByRole('button', { name: /Notifications/ }).click();
  await expect(owner.getByRole('dialog').getByRole('article').filter({ hasText:title }).getByText(/Accepted ownership/)).toBeVisible();
  await Promise.all([owner.close(), other.close()]);
});
