const { test, expect } = require('@playwright/test');
const { PASSWORD, USERS } = require('./constants');

async function signIn(page, user) {
  await page.goto('/login');
  await page.getByLabel('Email Address').fill(user.email);
  await page.getByPlaceholder('Enter your password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Login to your space' }).click();
  await expect(page).toHaveURL(/\/home$/);
}

async function openChat(page, groupName) {
  await page.goto('/chatbox');
  const card = page.locator('.group-card', { hasText: groupName });
  await expect(card).toBeVisible();
  const joinGroup = card.getByRole('button', { name: 'Join Group' });
  // Joining a group opens its chat directly; existing members use the Join button.
  if (await joinGroup.count()) await joinGroup.click();
  else await card.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByRole('heading', { name: groupName })).toBeVisible();
}

test('organizer chats with an attendee, then removal cuts the attendee off', async ({ browser }) => {
  const organizerPage = await (await browser.newContext()).newPage();
  const attendeeContext = await browser.newContext();
  const attendeePage = await attendeeContext.newPage();
  const groupName = `E2E planning ${Date.now()}`;

  await signIn(organizerPage, USERS.organizer);
  await organizerPage.goto('/chatbox');
  await organizerPage.getByPlaceholder('Group Name').fill(groupName);
  await organizerPage.getByRole('button', { name: 'Create', exact: true }).click();
  await openChat(organizerPage, groupName);

  await signIn(attendeePage, USERS.attendee);
  await openChat(attendeePage, groupName);

  const send = async (page, text) => {
    await page.getByLabel('Message', { exact: true }).fill(text);
    await page.getByRole('button', { name: 'Send message' }).click();
  };

  await send(organizerPage, 'Welcome to the planning room');
  await expect(attendeePage.getByText('Welcome to the planning room')).toBeVisible();
  await send(attendeePage, 'Happy to help with check-in');
  await expect(organizerPage.getByText('Happy to help with check-in')).toBeVisible();

  // Reconnect: the attendee loses the network, a message arrives, and it is recovered.
  await attendeeContext.setOffline(true);
  await send(organizerPage, 'Sent while the attendee was offline');
  await attendeeContext.setOffline(false);
  await expect(attendeePage.getByText('Sent while the attendee was offline')).toBeVisible({ timeout: 30000 });

  // The member list is a snapshot taken when the chat opened, so reopen it to see the attendee.
  await openChat(organizerPage, groupName);

  // Removal: the organizer removes the attendee and later messages never reach them.
  organizerPage.once('dialog', dialog => dialog.accept());
  await organizerPage.getByText(/\d+ members/).click();
  await organizerPage.locator('li', { hasText: USERS.attendee.name }).getByRole('button', { name: 'Remove' }).click();
  await expect(organizerPage.locator('li', { hasText: USERS.attendee.name })).toHaveCount(0);
  await organizerPage.locator('.members-modal-overlay').getByRole('button', { name: '\u00d7' }).click();
  await send(organizerPage, 'Private note after removal');
  await expect(organizerPage.getByText('Private note after removal')).toBeVisible();
  await attendeePage.waitForTimeout(2000);
  await expect(attendeePage.getByText('Private note after removal')).toHaveCount(0);
});
