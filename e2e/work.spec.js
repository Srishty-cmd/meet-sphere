const { test, expect } = require('@playwright/test');
const { PASSWORD, USERS } = require('./constants');

test('a volunteer applies, joins team chat, submits work and receives verified hours', async ({ browser, request }) => {
  test.setTimeout(90000);
  const title = 'Workshop ' + Date.now();
  const login = await request.post('/api/auth/login', { data: { email: USERS.organizer.email, password: PASSWORD } });
  const { token } = await login.json();
  const created = await request.post('/api/events/create', { headers: { Authorization: 'Bearer ' + token },
    data: { title, description: 'Workshop', date: '2031-03-01', location: 'Hall', category: 'Demo' } });
  expect(created.status()).toBe(201);
  async function dashboard(user) {
    const page = await browser.newPage();
    page.setDefaultTimeout(12000);
    await page.goto('/login');
    await page.getByLabel('Email Address').fill(user.email);
    await page.getByPlaceholder('Enter your password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Login to your space' }).click();
    await expect(page).toHaveURL(/\/home$/);
    await page.goto('/dashboard');
    return page;
  }
  const [owner, worker] = await Promise.all([dashboard(USERS.organizer), dashboard(USERS.volunteer)]);
  const card = p => p.locator('.dashboard-event-card', { hasText: title });
  const click = (el, name) => el.getByRole('button', { name, exact: true }).click();
  await click(card(worker), 'Apply as volunteer');
  await card(worker).getByLabel(/Why would/).fill('I like sound design');
  await card(worker).getByLabel('Availability').fill('Friday');
  await click(card(worker), 'Send request');
  await card(owner).getByText(/Manage team.*1 pending/).click();
  await click(card(owner), 'Approve');
  await click(card(worker), 'My tasks and hours');
  await click(card(owner), 'Open work board');
  const board = p => p.getByRole('dialog');
  await board(owner).getByText('Departments and new tasks').click();
  await board(owner).getByLabel('Department name').fill('Audio');
  await click(board(owner), 'Add department');
  await board(owner).getByLabel('Task title').fill('Test speakers');
  await board(owner).locator('select[name=department]').selectOption('Audio');
  await board(owner).locator('select[name=assignee]').selectOption({ label: 'Vera Volunteer' });
  await board(owner).getByLabel('Deadline').fill('2030-01-05T14:00');
  await click(board(owner), 'Create task');
  await click(board(worker), 'Start task');
  await board(worker).getByLabel('Work completed').fill('Verified audio');
  await board(worker).getByLabel('Hours worked').fill('2');
  await click(board(worker), 'Submit work');
  await click(board(owner), 'Verify completion');
  await expect(board(worker).getByText('2 verified hours')).toBeVisible();
  await click(board(worker), 'Close');
  await worker.goto('/chatbox');
  await expect(worker.getByText(title + ' / Core team')).toHaveCount(0);
  await click(worker.locator('.group-card', { hasText: title + ' / Event team' }), 'Open channel');
  await expect(worker.getByRole('textbox', { name: 'Message' })).toBeVisible();
  await Promise.all([owner.close(), worker.close()]);
});
