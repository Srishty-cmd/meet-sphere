const { test, expect } = require('@playwright/test');
const { USERS, PASSWORD } = require('./constants');

test('admin navigation, directory search, inbox, responsive theme and logout', async ({ page, request }) => {
  const login = async user => {
    const result = await request.post('/api/auth/login', { data: { email:user.email, password:PASSWORD } });
    return (await result.json()).token;
  };
  const token = await login(USERS.organizer);
  const headers = { Authorization: 'Bearer ' + token };
  expect((await request.get('/api/admin/users', { headers })).status()).toBe(403);
  const event = await request.post('/api/events/create', { headers, data: {
    title: 'Design meetup', date: '2037-03-14T09:00:00Z', location: 'Studio', category: 'Design', description: 'Systems and typography',
  } });
  expect(event.status()).toBe(201);
  await page.goto('/login');
  await page.getByLabel('Email Address').fill(USERS.admin.email);
  await page.getByPlaceholder('Enter your password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Login to your space' }).click();
  const button = name => page.getByRole('button', { name });
  const nav = page.getByRole('navigation', { name:'Administration' });
  await expect(nav).toBeVisible();
  await expect(page.getByRole('heading', { name:'Dashboard overview' })).toBeVisible();
  await expect(page.locator('.ms-stats strong')).toHaveCount(6);
  await expect(page.locator('.ms-ring')).toContainText('5');
  await expect(page.locator('.ms-scroll')).toContainText('Design meetup');
  await page.getByLabel('Registration range').selectOption('7');
  await expect(page.locator('.ms-chart svg').first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('overview.png') });
  await button('Pending requests').click();
  await expect(page.locator('#ms-events')).toContainText('No matching events');
  await button('Reset').click();
  await button('Toggle sidebar').click();
  await expect(nav.getByText('Users')).toBeHidden();
  await button('Toggle sidebar').click();
  const search = page.getByLabel('Search users and events');
  await search.fill('Alex');
  await page.getByRole('link', { name:/Alex Attendee/ }).click();
  await expect(page.locator('main')).toContainText(USERS.attendee.email);
  await search.fill('Design meetup');
  await page.locator('header').getByText('Design meetup').click();
  await expect(page.locator('.dashboard-event-card')).toHaveCount(1);
  await nav.getByText('Overview').click();
  await button(/Notifications,/).click();
  await expect(page.getByRole('heading', { name:'Notifications' })).toBeVisible();
  await page.keyboard.press('Escape');
  await button('Dark mode').click();
  await page.reload();
  await expect(button('Light mode')).toBeVisible();
  await page.setViewportSize({ width:375, height:812 });
  await expect(nav).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await button('Open menu').click();
  await nav.getByText('Activity log').click();
  await expect(page.locator('main')).toContainText('Design meetup');
  await button('Account menu').click();
  await page.locator('header').getByText('Sign out').click();
  await expect(page).toHaveURL(/login$/);
  await page.evaluate(({ user, token }) => {
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('token', token);
  }, { user:USERS.admin, token });
  await page.goto('/dashboard');
  await expect(page.getByRole('navigation', { name:'Administration' })).toHaveCount(0);
  await expect(page.getByText('My Events', { exact:false }).first()).toBeVisible();
});
