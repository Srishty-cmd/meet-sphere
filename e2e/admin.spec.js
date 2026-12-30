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
  const booking = await request.post('/api/events/join/'+(await event.json())._id,{
    headers:{Authorization:'Bearer '+await login(USERS.attendee)},
  });
  expect(booking.ok()).toBeTruthy();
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
  await button('Close user profile').click();
  await search.fill('Design meetup');
  await page.locator('header').getByText('Design meetup').click();
  await expect(page.getByRole('dialog')).toContainText('Design meetup');
  await button('Close event details').click();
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

test('admin filters accounts, confirms changes and revokes a suspended session', async ({ page, request }) => {
  const person = { name:'Sam Directory', email:'directory@e2e.test', password:PASSWORD.replace('-', ''), role:'participant' };
  const signup = await request.post('/api/auth/register', { data:person });
  expect(signup.status()).toBe(201);
  const login = () => request.post('/api/auth/login', { data:{ email:person.email, password:person.password } });
  const previous = (await (await login()).json()).token;
  const oldSession = () => request.get('/api/auth/me', { headers:{ Authorization:'Bearer ' + previous } });
  expect((await oldSession()).status()).toBe(200);
  await page.goto('/login');
  await page.getByLabel('Email Address').fill(USERS.admin.email);
  await page.getByPlaceholder('Enter your password').fill(PASSWORD);
  await page.getByRole('button', { name:'Login to your space' }).click();
  await page.getByRole('navigation').getByText('Users', {exact:true}).click();
  const button = name => page.getByRole('button', { name, exact:true });
  const drawer = page.getByRole('dialog');
  await page.getByLabel('Rows per page').selectOption('5');
  await button('Next').click();
  await expect(page.getByText(/Page 2 of 2/)).toBeVisible();
  await page.getByLabel('Filter role').selectOption('participant');
  await page.getByLabel('Search directory').fill('sam directory');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText(person.email);
  await page.screenshot({path:test.info().outputPath('users.png')});
  // Inspect the actual file without triggering Edge's native download teardown on Windows.
  await page.evaluate(() => {
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (!this.download) return click.call(this);
      window.csvDownload = { name: this.download, href: this.href };
      HTMLAnchorElement.prototype.click = click;
    };
  });
  await button('Export CSV').click();
  await page.waitForFunction(() => !!window.csvDownload);
  const { name, csv } = await page.evaluate(async () => ({
    name: window.csvDownload.name,
    csv: await (await fetch(window.csvDownload.href)).text(),
  }));
  expect(name).toBe('meetsphere-users.csv');
  expect(csv).toContain(person.email);
  expect(csv).not.toContain(USERS.attendee.email);
  await page.getByText(person.name,{exact:false}).first().click();
  await expect(drawer).toContainText(person.email);
  await button('Suspend account').click();
  await button('Cancel').click();
  expect((await oldSession()).status()).toBe(200);
  await button('Suspend account').click();
  await button('Confirm change').click();
  await expect(button('Reactivate account')).toBeVisible();
  expect((await oldSession()).status()).toBe(401);
  expect((await login()).status()).toBe(403);
  await button('Reactivate account').click();
  await button('Confirm change').click();
  await expect(button('Suspend account')).toBeVisible();
  expect((await oldSession()).status()).toBe(401);
  const fresh = await login();
  expect(fresh.status()).toBe(200);
  expect((await request.get('/api/auth/me',{headers:{ Authorization:'Bearer ' + (await fresh.json()).token }})).status()).toBe(200);
  await page.getByLabel('Account role').selectOption('volunteer');
  await button('Change role').click();
  await button('Confirm change').click();
  await expect(drawer).toContainText('Changed Sam Directory from participant to volunteer');
  await page.setViewportSize({ width:375,height:812 });
  await button('Close user profile').click();
  await expect(page.getByText(/No matching accounts/)).toBeVisible();
  await page.getByLabel('Filter role').selectOption('volunteer');
  await expect(page.locator('tbody')).toContainText(person.email);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('admin edits, offers ownership, checks attendance, exports and closes an event', async ({page,request}) => {
  const auth = async user => {
    const result = await request.post('/api/auth/login',{data:{email:user.email,password:PASSWORD}});
    return { Authorization:'Bearer '+(await result.json()).token };
  };
  const headers = await auth(USERS.organizer);
  const guest = await auth(USERS.attendee);
  const core = await auth(USERS.collaborator);
  const created = await request.post('/api/events/create',{ headers,data:{
    title:'Robotics open day',date:'2041-06-10T08:00:00Z',location:'Workshop',category:'Engineering',description:'Lab tour',capacity:15,
  }});
  const id = (await created.json())._id;
  const path = '/api/events/'+id;
  expect((await request.post('/api/events/join/'+id,{headers:guest})).ok()).toBeTruthy();
  const ticket = await (await request.get(path+'/ticket',{headers:guest})).json();
  const apply = await request.post(path+'/requests',{headers:core,data:{reason:'Setup'}});
  const approval = await request.patch(path+'/requests/'+(await apply.json())._id+'/approve',{headers,data:{}});
  expect(approval.ok()).toBeTruthy();
  await page.goto('/login');
  await page.getByLabel('Email Address').fill(USERS.admin.email);
  await page.getByPlaceholder('Enter your password').fill(PASSWORD);
  await page.getByRole('button',{name:'Login to your space'}).click();
  await page.getByRole('navigation').getByText('Events',{exact:true}).click();
  await page.getByLabel('Event category',{exact:true}).selectOption('Engineering');
  await page.getByLabel('Search events',{exact:true}).fill('robotics');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.screenshot({path:test.info().outputPath('events.png')});
  await page.getByText('Robotics open day',{exact:false}).first().click();
  const drawer = page.getByRole('dialog',{name:'Event details'});
  const click = name => drawer.getByRole('button',{name,exact:true}).click();
  await click('Edit event');
  await drawer.getByLabel('Location').fill('South wing');
  await click('Save changes');
  await expect(drawer).toContainText('South wing');
  await click('Team');
  await drawer.getByRole('combobox',{name:'New owner'}).selectOption({label:USERS.collaborator.name},{timeout:5000});
  await page.screenshot({path:test.info().outputPath('team.png')});
  await click('Offer ownership');
  await click('Confirm change');
  await expect(drawer).toContainText('Awaiting acceptance');
  const board = await (await request.get(path+'/work',{headers:core})).json();
  expect((await request.post(path+'/work/accept',{headers:core,data:{version:board.version}})).ok()).toBeTruthy();
  await expect(drawer).toContainText(USERS.collaborator.name+' · Owner');
  await click('Attendance');
  await click('Check-in');
  await drawer.getByLabel('Ticket code').fill(ticket.token);
  await click('Check in');
  await expect(drawer.getByRole('heading',{name:'1 of 1 checked in'})).toBeVisible();
  await page.evaluate(() => {
    const original = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (!this.download) return original.call(this);
      window.reportLink = this.href;
      HTMLAnchorElement.prototype.click = original;
    };
  });
  await click('Report');
  await page.waitForFunction(() => !!window.reportLink);
  expect(await page.evaluate(async () => (await fetch(window.reportLink)).text())).toContain(USERS.attendee.email);
  await click('Details');
  await click('Cancel event');
  await click('Go back');
  await click('Cancel event');
  await drawer.getByLabel('Reason for cancellation').fill('Venue closed');
  await click('Confirm change');
  await expect(drawer).toContainText('Cancelled on');
  await click('Archive event');
  await click('Confirm change');
  await expect(drawer.locator('.ms-status')).toHaveText('Archived');
  await click('Close event details');
  await page.setViewportSize({width:375,height:812});
  await page.getByRole('button',{name:/Archived/}).click();
  await expect(page.locator('tbody')).toContainText('Robotics open day');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
