const { test, expect } = require('@playwright/test');
const { USERS, PASSWORD } = require('./constants');

test('admin saves personal preferences, changes reminder window and finds the audit entry', async ({page}) => {
  await page.goto('/login');
  await page.getByLabel('Email Address').fill(USERS.admin.email);
  await page.getByPlaceholder('Enter your password').fill(PASSWORD);
  await page.getByRole('button',{name:'Login to your space'}).click();
  const nav = name => page.getByRole('link',{name,exact:true}).click();
  const click = name => page.getByRole('button',{name,exact:true}).click();
  await nav('Settings');
  await page.getByLabel('Default registration range').selectOption('90');
  await page.getByLabel('Overview auto-refresh').selectOption('0');
  await page.getByLabel('Show unread count').uncheck();
  await page.getByLabel('Show only unread').check();
  await click('Save preferences');
  await expect(page.getByText('Preferences saved.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Show only unread')).toBeChecked();
  await page.getByLabel('Send reminders before event start').selectOption('6');
  await click('Update platform reminders');
  await expect(page.getByText('Platform reminders updated.')).toBeVisible();
  await page.screenshot({path:test.info().outputPath('settings.png'),fullPage:true});
  await nav('Overview');
  await expect(page.getByLabel('Registration range')).toHaveValue('90');
  await nav('Activity log');
  await page.getByRole('combobox',{name:'Category'}).selectOption('settings');
  await page.getByLabel('Title or action').fill('24h to 6h');
  await click('Apply filters');
  await expect(page.getByRole('heading',{name:'1 matching record',exact:true})).toBeVisible();
  await expect(page.locator('.ms-workspace article')).toContainText('24h to 6h');
  await page.evaluate(() => {
    HTMLAnchorElement.prototype.click = function() {
      fetch(this.href).then(r => r.json()).then(rows => {window.exportRows = rows;});
    };
  });
  await click('Export page');
  await expect.poll(() => page.evaluate(() => window.exportRows?.length)).toBe(1);
  await page.setViewportSize({width:375,height:812});
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.screenshot({path:test.info().outputPath('activity-mobile.png'),fullPage:true});
});
