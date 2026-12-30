const { test, expect } = require('@playwright/test');
const { USERS, PASSWORD } = require('./constants');

test('adjacent registrations, saved events, attendance history, feedback and certificate', async ({ page, request, browser }) => {
  const login = async user => {
    const response = await request.post('/api/auth/login', { data: { email: user.email, password: PASSWORD } });
    return { Authorization: 'Bearer ' + (await response.json()).token };
  };
  const headers = await login(USERS.organizer);
  const prefix = 'Agenda ' + Date.now();
  const items = [];
  for (const hour of [10, 11]) {
    const response = await request.post('/api/events/create', { headers, data: {
      title: prefix + ' ' + hour, location: 'Hall', description: 'Registration demo', category: 'Workshop',
      date: '2035-04-01T' + hour + ':00:00Z', durationMinutes: 60,
    } });
    expect(response.status()).toBe(201);
    items.push(await response.json());
  }
  await page.goto('/login');
  await page.getByLabel('Email Address').fill(USERS.attendee.email);
  await page.getByPlaceholder('Enter your password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Login to your space' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await page.goto('/dashboard');
  const card = i => page.locator('.dashboard-event-card', { hasText: items[i].title });
  for (const i of [0,1]) {
    await card(i).getByText('Join event', { exact: true }).click();
    await expect(card(i).getByText('Leave event')).toBeVisible();
  }
  await page.getByRole('button', { name: /My calendar/ }).click();
  await expect(page.locator('.dashboard-event-card', { hasText: prefix })).toHaveCount(2);
  await card(1).getByText('Save event').click();
  await expect(card(1).getByText('Remove from saved')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /Saved 1/ }).click();
  await expect(card(1)).toBeVisible();
  await expect(card(0)).toHaveCount(0);

  const url = '/api/events/' + items[0]._id;
  const ticket = await request.get(url + '/ticket', { headers: await login(USERS.attendee) });
  expect((await request.post(url + '/check-in', { headers, data: await ticket.json() })).ok()).toBeTruthy();
  expect((await request.put(url, { headers, data: { date: '2021-01-01T10:00:00Z' } })).ok()).toBeTruthy();
  await page.reload();
  await page.getByRole('button', { name: /History [0-9]/ }).click();
  await card(0).getByText('Event feedback').click();
  await card(0).getByLabel('Rating').selectOption('5');
  await card(0).getByText('Submit feedback').click();
  await expect(card(0).getByText('Thank you for your feedback.')).toBeVisible();
  await page.goto('/profile');
  const award = page.locator('.award-list article', { hasText: items[0].title });
  // Check the actual download link and bytes without invoking Edge's native PDF handler,
  // which closes the headless browser during teardown on Windows.
  await page.evaluate(() => {
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (!this.download) return click.call(this);
      window.certificateDownload = { name: this.download, href: this.href };
    };
  });
  await award.getByText('Download PDF').click();
  await page.waitForFunction(() => !!window.certificateDownload);
  const pdf = await page.evaluate(async () => {
    const { name, href } = window.certificateDownload;
    const blob = await (await fetch(href)).blob();
    return { name, header: await blob.slice(0, 5).text() };
  });
  expect(pdf.name).toMatch(/\.pdf$/);
  expect(pdf.header).toBe('%PDF-');
  const verify = await request.get(await award.getByText('Verify').getAttribute('href'));
  expect(await verify.text()).toContain('Verified certificate');
  const review = await browser.newPage();
  await review.goto(new URL('/login',page.url()).href);
  await review.getByLabel('Email Address').fill(USERS.admin.email);
  await review.getByPlaceholder('Enter your password').fill(PASSWORD);
  await review.getByRole('button',{name:'Login to your space'}).click();
  await review.getByRole('link',{name:'Feedback',exact:true}).click();
  await review.getByLabel('Feedback event').selectOption(items[0]._id);
  await expect(review.locator('.ms-records article')).toContainText('Anonymous');
  await review.getByRole('button',{name:'Analyze event feedback'}).click();
  await expect(review.locator('.ms-analysis')).toContainText('1 positive');
  await review.screenshot({path:test.info().outputPath('feedback.png')});
  await review.getByLabel('Filter ratings').selectOption('1');
  await expect(review.getByText('No matching records.')).toBeVisible();
  await review.getByRole('link',{name:'Certificates',exact:true}).click();
  await review.getByLabel('Search certificates').fill(items[0].title);
  await review.getByLabel('Download status').selectOption('downloaded');
  const issued = review.locator('.ms-records article',{hasText:items[0].title});
  await expect(issued).toContainText('1 PDF request');
  await expect(issued.getByText('Verify')).toHaveAttribute('href',await award.getByText('Verify').getAttribute('href'));
  await review.setViewportSize({width:375,height:812});
  await expect.poll(() => review.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await review.screenshot({path:test.info().outputPath('register.png'),fullPage:true});
  await review.close();
});
