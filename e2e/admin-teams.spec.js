const { test, expect } = require('@playwright/test');
const { USERS, PASSWORD } = require('./constants');

test('Core requests admin review and the admin handles membership and decision history', async ({browser,request}) => {
  const login = await request.post('/api/auth/login',{data:{email:USERS.organizer.email,password:PASSWORD}});
  const headers = { Authorization:'Bearer '+(await login.json()).token };
  const title = 'Teams review '+Date.now();
  const created = await request.post('/api/events/create',{headers,data:{
    title,description:'Volunteer and core setup',category:'Community',location:'Park',date:'2045-06-03',
  }});
  expect(created.status()).toBe(201);
  const admin = await browser.newPage();
  const core = await browser.newPage();
  async function signIn(page,user) {
    await page.goto('/login');
    await page.getByLabel('Email Address').fill(user.email);
    await page.getByPlaceholder('Enter your password').fill(PASSWORD);
    await page.getByRole('button',{name:'Login to your space'}).click();
    await expect(page).toHaveURL(user.role==='admin' ? /dashboard$/ : /home$/);
  }
  try {
    await Promise.all([signIn(admin,USERS.admin),signIn(core,USERS.collaborator)]);
    await core.goto('/dashboard');
    await core.getByRole('button',{name:/Explore Events/}).click();
    const card = core.locator('.dashboard-event-card',{hasText:title});
    await card.getByText('Request to join',{exact:true}).click();
    await card.getByLabel(/Why would/).fill('Help set up');
    await card.getByText('Send request',{exact:true}).click();
    await expect(card.getByText('Cancel request')).toBeVisible();
    await admin.getByRole('link',{name:'Teams & approvals'}).click();
    const tab = name => admin.locator('.ms-team-tabs').getByText(name,{exact:false}).first().click();
    await tab('Pending');
    const row = admin.locator('button.ms-team-line',{hasText:title});
    await row.click();
    const drawer = admin.getByRole('dialog',{name:'Team details'});
    const click = name => drawer.getByRole('button',{name,exact:true}).click();
    await expect(drawer).toContainText('Awaiting organizer review');
    await expect(drawer.getByText('Approve request')).toHaveCount(0);
    await click('Close team details');
    await tab('Escalated');
    await card.getByText('Ask an admin for help').click();
    await card.getByLabel('Why do you need admin review?').fill('Owner is away');
    await card.getByText('Request admin review',{exact:true}).click();
    await expect(card.getByText('Awaiting admin review')).toBeVisible();
    await expect(row).toBeVisible();
    await admin.screenshot({path:test.info().outputPath('teams.png')});
    await row.click();
    await expect(drawer).toContainText('Owner is away');
    await click('Approve request');
    await drawer.getByLabel('Reason for the admin record').fill('Organizer unavailable');
    await click('Confirm change');
    await expect(drawer).toContainText('Request approved.');
    await expect(card.getByText('Approved',{exact:true})).toBeVisible();
    await click('Members');
    await click('Remove member');
    await drawer.getByLabel('Reason for the admin record').fill('Team requested removal');
    await click('Confirm change');
    await expect(drawer).toContainText('Member removed.');
    await expect(card.getByText('Removed',{exact:true})).toBeVisible();
    await click('Close team details');
    await admin.setViewportSize({width:375,height:812});
    await tab('Decisions');
    await admin.getByLabel('Decision status').selectOption('removed');
    await admin.getByLabel('Search team records').fill(title);
    await expect(row).toHaveCount(1);
    expect(await admin.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await row.click();
    await expect(drawer).toContainText('Team requested removal');
    await expect(drawer).toContainText('Organizer unavailable');
  } finally { await Promise.all([admin.close(),core.close()]); }
});
