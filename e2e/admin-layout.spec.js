const {test,expect} = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const {USERS,PASSWORD} = require('./constants');

async function login(page) {
  await page.goto('/login');
  await page.getByLabel('Email Address').fill(USERS.admin.email);
  await page.getByPlaceholder('Enter your password').fill(PASSWORD);
  await page.getByRole('button',{name:'Login to your space'}).click();
  await expect(page.locator('.ms-stats strong').first()).toBeVisible();
}

test('admin sections fit small screens and pass accessibility checks in both themes',async ({page}) => {
  test.setTimeout(120000);
  await login(page);
  const errors = [];
  page.on('pageerror',err => errors.push(err.message));
  for (const view of ['overview','users','events','teams','analytics','feedback','certificates','activity','settings']) {
    await page.setViewportSize({width:1280,height:800});
    await page.locator('nav a[href="/dashboard'+(view==='overview'?'':'?view='+view)+'"]').click();
    await expect(page.locator('main h1').first()).toBeVisible();
    await expect(page.getByText(/^Loading/).first()).toBeHidden();
    for (const width of [1280,320]) {
      if (width===320) await page.getByRole('button',{name:'Dark mode'}).click();
      await page.setViewportSize({width,height:800});
      const overlap = await page.locator('.ms-directory .ms-filters label svg + input').evaluateAll(inputs => inputs.some(input => parseFloat(getComputedStyle(input).paddingLeft) < 32));
      if (overlap) errors.push([view,width,'search icon overlaps text']);
      const result = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
      for (const v of result.violations.filter(v=>['critical','serious'].includes(v.impact))) {
        errors.push([view,width,v.id,v.nodes[0].target,v.nodes[0].failureSummary]);
      }
      const overflow = await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
      if (overflow) errors.push([view,width,overflow]);
      if (width===320) {
        await page.screenshot({path:test.info().outputPath(view+'-small.png')});
        await page.getByRole('button',{name:'Light mode'}).click();
      }
    }
  }
  expect(errors).toEqual([]);
});

test('keyboard focus, reduced motion and recovery from an overview error',async ({page}) => {
  await page.emulateMedia({reducedMotion:'reduce'});
  await login(page);
  const button = name => page.getByRole('button',{name,exact:true});
  await button('Skip to content').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
  await button('Account menu').click();
  await page.locator('header a').first().focus();
  await page.keyboard.press('Escape');
  await expect(button('Account menu')).toBeFocused();
  await page.setViewportSize({width:375,height:812});
  await button('Open menu').click();
  await expect(button('Close menu')).toBeFocused();
  await expect(page.locator('.ms-body')).toHaveAttribute('inert','');
  await page.keyboard.press('Escape');
  await expect(button('Open menu')).toBeFocused();
  let release;
  const paused = new Promise(resolve => { release = resolve; });
  await page.route('**/api/admin/overview?*',async route => {
    await paused;
    await route.fulfill({status:503});
  },{times:1});
  await page.reload();
  try {
    await expect(page.locator('.ms-loading .ms-stats>div').first()).toHaveCSS('animation-name','none');
  } finally { release(); }
  await expect(page.getByRole('alert')).toContainText('Could not refresh');
  await button('Retry').click();
  await expect(page.locator('.ms-stats strong')).toHaveCount(6);
  await expect(page.getByRole('alert')).toHaveCount(0);
});
