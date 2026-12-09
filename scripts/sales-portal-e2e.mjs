// End-to-end clicks for the Sales portal. Local only: memory data, no hosted
// database, no secrets. Requires google-chrome and a free port.
//
//   SALES_E2E_TOKEN=cedargrowth-local-e2e-token-32 SALES_E2E_MEMORY=1 PORTALS_ENABLED=true node scripts/sales-portal-e2e.mjs

import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const axePath = require.resolve('axe-core');

const TOKEN = process.env.SALES_E2E_TOKEN || 'cedargrowth-local-e2e-token-32';
const PORT = process.env.PORT || '3456';
const BASE = `http://localhost:${PORT}`;
const CHROME = process.env.CHROME_PATH || '/usr/local/bin/google-chrome';

let failed = 0;
function check(cond, msg) {
  if (cond) console.log(`ok: ${msg}`);
  else { failed += 1; console.error(`FAIL: ${msg}`); }
}

async function waitForServer() {
  for (let i = 0; i < 90; i += 1) {
    try {
      const res = await fetch(`${BASE}/sales`);
      if (res.status === 404 || res.status === 200) return;
    } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('dev server did not start');
}

async function axeLandmarks(page) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => {
    const result = await window.axe.run(document, { runOnly: { type: 'rule', values: ['landmark-unique', 'landmark-no-duplicate-main'] } });
    return result.violations.map((item) => `${item.id}:${item.nodes.length}`);
  });
}

async function signIn(context, role) {
  const res = await context.request.post(`${BASE}/api/sales/e2e-session`, { data: { token: TOKEN, role } });
  check(res.ok(), `${role} session cookie`);
}

const child = spawn('npx', ['next', 'dev', '-p', PORT], {
  env: { ...process.env, PORTALS_ENABLED: 'true', SALES_E2E_MEMORY: '1', SALES_E2E_TOKEN: TOKEN, NODE_ENV: 'development' },
  stdio: 'pipe',
});
child.stdout.on('data', (buf) => process.stdout.write(buf));
child.stderr.on('data', (buf) => process.stderr.write(buf));

try {
  await waitForServer();
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });

  async function asRole(role, run) {
    const context = await browser.newContext();
    await signIn(context, role);
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    await run(page, context);
    await context.close();
  }

  const bare = await browser.newContext();
  const unsignedPortal = await bare.request.get(`${BASE}/api/sales/portal`);
  const unsignedBody = await unsignedPortal.text();
  check(unsignedPortal.status() === 401 && !unsignedBody.includes('Field Store'), 'unsigned portal read is 401 with no rows');
  const unsignedExport = await bare.request.get(`${BASE}/api/sales/portal/export`);
  const unsignedCsv = await unsignedExport.text();
  check(unsignedExport.status() === 401 && !unsignedCsv.includes('Field Store'), 'unsigned export is 401 with no rows');
  await bare.close();

  await asRole('rep', async (page) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE}/sales`);
    await page.getByTestId('cg-tab-today').waitFor();
    const nav = page.getByRole('navigation', { name: 'Sales portal' });
    const names = (await nav.getByRole('button').allTextContents()).map((item) => item.trim());
    check(names.join('|') === 'Today|Pipeline|Accounts|Contacts|Priority|Route|Samples|Vape data', 'mobile shows only the 8 mockup tabs in order');
    check(await page.getByRole('navigation', { name: 'Sales views' }).count() === 0, 'mobile does not mount the old desk nav');
    for (const label of ['My accounts', 'Tasks', 'Notes', 'Batches', 'Prospects', 'Already in contact', 'Market ranking', 'Targets', 'Alerts', 'Threshold sign-off']) {
      check(await page.getByRole('button', { name: label, exact: true }).count() === 0, `mobile has no ${label} tab`);
    }
    check(await page.getByRole('link', { name: 'Field app and Maps stops' }).count() === 0, 'mobile has no Field app link');
    check(await page.getByRole('heading', { name: 'Priority threshold sign-off' }).count() === 0, 'mobile has no threshold sign-off panel');
    check(await page.getByText('Dispensaries and wholesale').count() === 0, 'mobile has no old desk introduction');
    check(await page.getByTestId('cg-update').count() === 1 && await page.getByTestId('cg-add-contact').count() === 1, 'mobile shows Update and + Contact');
    const menu = page.getByRole('button', { name: 'Open menu' });
    const box = await menu.boundingBox();
    check(!!box && box.width >= 44 && box.height >= 44, 'open menu hit target is at least 44x44 at 390px');
    await menu.click();
    check(await menu.getAttribute('aria-expanded') === 'true', 'open menu is clickable on sales at 390px');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${BASE}/sales`);
    await page.getByTestId('cg-tab-today').waitFor();
    check(await page.getByRole('button', { name: 'Open menu' }).count() === 0, 'desktop width uses the section row, not the phone menu');
    await page.setViewportSize({ width: 800, height: 800 });
    await page.goto(`${BASE}/sales`);
    const wideMenu = page.getByRole('button', { name: 'Open menu' });
    const wideBox = await wideMenu.boundingBox();
    check(!!wideBox && wideBox.width >= 44 && wideBox.height >= 44, 'open menu hit target is at least 44x44 at 800px');
    await wideMenu.click();
    check(await wideMenu.getAttribute('aria-expanded') === 'true', 'open menu is clickable on sales at a wide width');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${BASE}/sales#today`);
    await page.getByTestId('cg-tab-today').waitFor();
    for (const tab of ['today', 'pipeline', 'accounts', 'contacts', 'priority', 'route', 'samples', 'data']) {
      await page.getByTestId(`cg-tab-${tab}`).click();
      await page.getByTestId(`cg-tab-${tab}`).waitFor();
      check(await page.getByTestId(`cg-tab-${tab}`).getAttribute('aria-pressed') === 'true', `rep opened #${tab}`);
    }
    await page.getByTestId('cg-update').click();
    await page.getByTestId('cg-update-search').fill('Field Store 01');
    await page.getByTestId('cg-update-pick').first().click();
    await page.getByTestId('cg-outcome-pitched').click();
    await page.getByTestId('cg-quick-save').click();
    await page.getByTestId('cg-save-status').filter({ hasText: 'Update saved' }).waitFor();
    await page.reload();
    await page.getByTestId('cg-tab-accounts').click();
    await page.getByRole('button', { name: 'Field Store 01' }).click();
    check(await page.getByTestId('cg-stage').inputValue() === 'pitched', 'stage persisted after reload');
    await page.getByTestId('cg-notes').fill('Card left with the buyer');
    await page.getByTestId('cg-panel-save').click();
    await page.getByTestId('cg-save-status').filter({ hasText: 'Account saved' }).waitFor();
    await page.reload();
    await page.getByTestId('cg-tab-accounts').click();
    await page.getByRole('button', { name: 'Field Store 01' }).click();
    check((await page.getByTestId('cg-notes').inputValue()).includes('Card left'), 'notes persisted after reload');
    await page.getByTestId('cg-priority').selectOption('A');
    await page.getByTestId('cg-panel-save').click();
    await page.getByTestId('cg-save-status').filter({ hasText: 'sales manager' }).waitFor();
    await page.getByTestId('cg-drop-open').click();
    await page.getByTestId('cg-sample-who').fill('Avery Cole');
    await page.getByTestId('cg-sample-vape-1g').fill('2');
    await page.getByTestId('cg-drop-save').click();
    await page.getByTestId('cg-save-status').filter({ hasText: 'Samples logged' }).waitFor();
    await page.getByTestId('cg-activity-open').click();
    await page.getByTestId('cg-activity-text').fill('Called and left a message');
    await page.getByTestId('cg-activity-save').click();
    await page.getByTestId('cg-save-status').filter({ hasText: 'Activity logged' }).waitFor();
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByTestId('cg-add-contact').click();
    await page.getByTestId('cg-contact-name').fill('Riley Stone');
    await page.getByTestId('cg-contact-save').click();
    await page.getByTestId('cg-save-status').filter({ hasText: 'Contact saved' }).waitFor();
    await page.reload();
    await page.getByTestId('cg-tab-contacts').click();
    check(await page.getByText('Riley Stone').count() > 0, 'contact still listed after reload');
    await page.getByTestId('cg-tab-accounts').click();
    await page.getByTestId('cg-add-store').click();
    await page.getByTestId('cg-store-name').fill('E2E New Store');
    await page.getByTestId('cg-add-store-save').click();
    await page.getByTestId('cg-save-status').filter({ hasText: 'Store added' }).waitFor();
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('cg-export').click();
    const download = await downloadPromise;
    check(download.suggestedFilename().includes('.csv'), 'export downloads a csv file');
    await page.getByTestId('cg-show-more').click();
    check(await page.getByRole('button', { name: 'Field Store 26' }).count() > 0, 'show more reveals the next page');
    await page.getByTestId('cg-tab-priority').click();
    await page.getByTestId('cg-tier-1').click();
    check(await page.getByTestId('cg-tier-1').getAttribute('aria-pressed') === 'true', 'tier tile filters');
    await page.getByTestId('cg-tab-route').click();
    await page.getByTestId('cg-route-week').click();
    await page.getByTestId('cg-route-month').click();
    await page.getByTestId('cg-route-day').click();
    await page.getByTestId('cg-plan').click();
    await page.getByTestId('cg-save-status').filter({ hasText: 'Route planned' }).waitFor();
    await page.getByTestId('cg-optimize').click();
    await page.getByTestId('cg-save-status').filter({ hasText: 'Order optimized' }).waitFor();
    await page.reload();
    await page.getByTestId('cg-tab-route').click();
    check(await page.getByTestId('cg-optimize').count() > 0, 'route still present after reload');
    await page.getByTestId('cg-tab-data').click();
    await page.getByTestId('cg-data-region').selectOption('Western New York');
    check(await page.getByText('matched stores').count() > 0, 'region select updates the vape summary');
    await page.getByTestId('cg-tab-today').click();
    await page.getByTestId('cg-not-routing').click();
    await page.getByRole('heading', { name: 'Office day' }).waitFor();
    await page.reload();
    await page.getByRole('heading', { name: 'Office day' }).waitFor();
    check(true, 'office day persisted');
    await page.getByTestId('cg-route-after').click();
    await page.getByTestId('cg-pitch').click();
    check(await page.getByText('prices are not on file').count() > 0, 'pitch sheet says prices are not on file');
  });

  await asRole('admin', async (page) => {
    await page.goto(`${BASE}/sales#accounts`);
    await page.getByRole('button', { name: 'Field Store 01' }).click();
    await page.getByTestId('cg-priority').selectOption('C');
    await page.getByTestId('cg-panel-save').click();
    await page.getByTestId('cg-save-status').filter({ hasText: 'Account saved' }).waitFor();
    await page.reload();
    await page.getByTestId('cg-tab-accounts').click();
    await page.getByRole('button', { name: 'Field Store 01' }).click();
    check(await page.getByTestId('cg-priority').inputValue() === 'C', 'admin priority change persisted');
    await page.getByRole('button', { name: 'Close' }).click();
    for (const tab of ['today', 'pipeline', 'accounts', 'contacts', 'priority', 'route', 'samples', 'data']) {
      await page.getByTestId(`cg-tab-${tab}`).click();
      check(await page.getByTestId(`cg-tab-${tab}`).getAttribute('aria-pressed') === 'true', `admin opened #${tab}`);
    }
  });

  await asRole('purchasing', async (page, context) => {
    const api = await context.request.get(`${BASE}/api/sales/portal`);
    const body = await api.text();
    check(api.status() === 403 && !body.includes('Field Store'), 'purchasing gets 403 and no sales rows');
    const res = await page.goto(`${BASE}/sales`);
    check(res?.status() === 404, 'purchasing does not open the Sales page');
  });

  await asRole('marketing', async (_page, context) => {
    const api = await context.request.get(`${BASE}/api/sales/today`);
    const body = await api.text();
    check(api.status() === 403 && !body.includes('Field Store'), 'marketing gets 403 and no sales rows');
    const employees = await context.request.get(`${BASE}/api/sales/employees`);
    check(employees.status() === 403 && !(await employees.text()).includes('gary@'), 'marketing gets 403 on the employee roster');
  });

  await asRole('manager', async (_page, context) => {
    const admin = await context.request.get(`${BASE}/api/sales/imports`);
    check(admin.status() === 403, 'Nick gets 403 on admin imports');
    const portal = await context.request.get(`${BASE}/api/sales/portal`);
    const json = await portal.json();
    check(portal.ok() && json.rows.length > 26, 'Nick sees accounts beyond one rep');
  });

  for (const [role, path, heading] of [['rep', '/sales', 'Sales'], ['purchasing', '/purchasing', 'Purchasing'], ['admin', '/admin', 'Admin'], ['marketing', '/marketing', 'Marketing']]) {
    await asRole(role, async (page) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      const res = await page.goto(`${BASE}${path}`);
      check(res?.ok(), `${path} opens for the axe check`);
      await page.getByRole('heading', { name: heading, level: 1 }).waitFor();
      const violations = await axeLandmarks(page);
      check(violations.length === 0, `${path} has 0 landmark-unique and landmark-no-duplicate-main violations`);
      check(await page.locator('main').count() === 1, `${path} has exactly one main`);
    });
  }

  await browser.close();
} catch (error) {
  failed += 1;
  console.error('FAIL: e2e crashed', error);
} finally {
  child.kill('SIGTERM');
}

if (failed > 0) {
  console.error(`${failed} sales portal e2e check(s) failed.`);
  process.exit(1);
}
console.log('Sales portal e2e passed.');
