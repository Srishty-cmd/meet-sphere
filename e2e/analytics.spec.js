const { test, expect } = require('@playwright/test');
const { USERS, PASSWORD } = require('./constants');

test('admin filters analytics and downloads the selected report', async ({ page, request }) => {
  const login = await request.post('/api/auth/login',{data:{email:USERS.organizer.email,password:PASSWORD}});
  const response = await request.post('/api/events/create',{headers:{Authorization:'Bearer '+(await login.json()).token},
    data:{title:'Reporting fixture',description:'Admin reports',category:'Workshop',date:'2038-06-01T10:00:00Z',location:'Hall'}});
  expect(response.status()).toBe(201);
  await page.goto('/login');
  await page.getByLabel('Email Address').fill(USERS.admin.email);
  await page.getByPlaceholder('Enter your password').fill(PASSWORD);
  await page.getByRole('button',{name:'Login to your space'}).click();
  await page.getByRole('link',{name:'Analytics'}).click();
  await page.getByLabel('Growth metric').selectOption('users');
  await expect(page.locator('.ms-chart svg').first()).toBeVisible();
  await page.screenshot({path:test.info().outputPath('analytics.png')});
  await page.getByLabel('Report period').selectOption('custom');
  await page.getByLabel('From',{exact:true}).fill('2038-06-01');
  await expect(page.getByText(/ordered range/)).toBeVisible();
  await page.getByLabel('To',{exact:true}).fill('2038-06-01');
  await page.getByLabel('Report event').selectOption({label:'Reporting fixture · 2038-06-01'});
  await expect(page.locator('.ms-ring strong')).toHaveText('1');
  await expect(page.locator('.ms-stats h3')).toHaveCount(3);
  await page.evaluate(() => {
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function() {
      if (!this.download) return click.call(this);
      fetch(this.href).then(r => r.text()).then(text => { window.reportText = text.slice(0,200); });
    };
  });
  await page.getByRole('button',{name:'Export CSV'}).click();
  await expect.poll(() => page.evaluate(() => window.reportText)).toContain('Reporting fixture');
  await page.getByRole('button',{name:'PDF summary'}).click();
  await expect.poll(() => page.evaluate(() => window.reportText)).toContain('%PDF-');
  await page.setViewportSize({width:375,height:812});
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
