const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const { PASSWORD, USERS } = require('./constants');

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

// Collects problems from every page so one failure does not hide the rest.
const problems = [];

async function scan(page, label) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  if (process.env.A11Y_REPORT) {
    for (const item of violations.filter((violation) => !['serious', 'critical'].includes(violation.impact))) {
      console.log(`[minor] ${label}: ${item.id} (${item.impact}) on ${item.nodes.length} node(s)`);
    }
  }
  for (const item of violations.filter((violation) => ['serious', 'critical'].includes(violation.impact))) {
    problems.push(`${label}: ${item.id} (${item.impact}) on ${item.nodes.length} node(s), e.g. ${item.nodes.slice(0, 3).map((node) => node.target.join(' ')).join(' | ')}`);
  }
}

test.afterEach(() => {
  const found = problems.splice(0);
  expect(found, 'serious or critical accessibility violations').toEqual([]);
});

async function signIn(page, user) {
  await page.goto('/login');
  await page.getByLabel('Email Address').fill(user.email);
  await page.getByPlaceholder('Enter your password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Login to your space' }).click();
  await expect(page).toHaveURL(/\/home$/);
}

test('public pages have no serious accessibility violations', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Get Started For Free' })).toBeVisible();
  await scan(page, 'landing page');
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Login to your space' })).toBeVisible();
  await scan(page, 'login page');
});

test('the signed-in demo path has no serious accessibility violations', async ({ page, request }) => {
  const login = await request.post('/api/auth/login', { data: { email: USERS.organizer.email, password: PASSWORD } });
  const { token } = await login.json();
  const title = `A11y event ${Date.now()}`;
  await request.post('/api/events/create', {
    headers: { Authorization: `Bearer ${token}` },
    data: { title, description: 'Scan me', date: '2031-05-01T10:00:00.000Z', location: 'Hall', category: 'Test', capacity: 10 },
  });
  await signIn(page, USERS.organizer);
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
  await scan(page, 'home');
  await page.goto('/dashboard');
  const card = page.locator('.dashboard-event-card', { hasText: title });
  await card.getByRole('button', { name: 'Check-in' }).click();
  await expect(card.getByText(/registered attendees checked in/)).toBeVisible();
  await scan(page, 'dashboard with check-in panel');
  await page.goto('/event-prep');
  await expect(page.getByRole('heading', { name: 'Event Prep', exact: true })).toBeVisible();
  await scan(page, 'event prep');
  await page.goto('/chatbox');
  await expect(page.getByRole('heading', { name: 'Community Chatbox' })).toBeVisible();
  await scan(page, 'chat groups');
  await page.goto('/create');
  await expect(page.getByLabel('Category')).toBeVisible();
  await scan(page, 'create event');
});
