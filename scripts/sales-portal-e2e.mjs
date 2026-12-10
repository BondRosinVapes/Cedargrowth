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

async function skipToContent(page, label) {
  await page.evaluate(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  });
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  const focusInfo = await page.evaluate(() => {
    const el = document.activeElement;
    const link = document.querySelector('a[href="#content"]');
    return {
      tag: el?.tagName || '',
      id: el?.id || '',
      text: (el?.textContent || '').trim().slice(0, 60),
      linkTab: link?.tabIndex ?? null,
      linkInert: link?.hasAttribute('inert') || !!link?.closest('[inert]'),
    };
  });
  const onSkip = await skip.evaluate((el) => el === document.activeElement).catch(() => false);
  check(onSkip, `${label}: Tab lands on the skip link (focused ${focusInfo.tag}#${focusInfo.id} "${focusInfo.text}" tab=${focusInfo.linkTab} inert=${focusInfo.linkInert})`);
  const reachable = await page.evaluate(() => [...document.querySelectorAll('a[href="#content"]')].filter((el) => !el.hasAttribute('inert') && !el.closest('[inert]')).length);
  check(reachable === 1, `${label}: only one skip link is reachable`);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.id === 'content' || location.hash === '#content').catch(() => {});
  const landed = await page.evaluate(() => ({
    id: document.activeElement?.id || '',
    hash: location.hash,
  }));
  check(landed.id === 'content' || landed.hash === '#content', `${label}: Enter moves to the main content (${landed.id || landed.hash || 'nowhere'})`);
}

async function desktopNav(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`${BASE}/sales`);
  await page.getByRole('heading', { name: 'Sales', level: 1 }).waitFor();
  check(await page.getByRole('button', { name: 'Open menu' }).count() === 0, `no hamburger at ${width}px`);
  const link = page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Method' });
  await link.waitFor();
  const box = await link.boundingBox();
  check(!!box && box.width > 0 && box.height > 0, `Method is visible at ${width}px`);
  const hit = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return el?.closest('a')?.textContent?.trim() || el?.tagName || '';
  }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  check(hit === 'Method', `pointer hits Method at ${width}px (${hit})`);
  await page.evaluate(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  });
  const stops = [];
  let reached = false;
  for (let i = 0; i < 20; i += 1) {
    await page.keyboard.press('Tab');
    const text = await page.evaluate(() => (document.activeElement?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40));
    stops.push(text);
    if (text === 'Method') { reached = true; break; }
  }
  check(reached, `Tab reaches Method at ${width}px (${stops.join(' > ')})`);
  await link.click();
  await page.waitForURL('**/method');
  check(page.url().includes('/method'), `real click opens Method at ${width}px`);
}

async function scrollState(page) {
  return page.evaluate(() => {
    const doc = document.scrollingElement;
    const main = document.getElementById('content');
    const desk = document.querySelector('.crm-desk > div');
    const over = (el) => !!el && el.scrollHeight > el.clientHeight + 1;
    const wide = (el) => !!el && el.scrollWidth > el.clientWidth + 1;
    if (main) main.scrollTop = main.scrollHeight;
    return {
      doc: over(doc),
      desk: over(desk),
      main: over(main),
      docWide: wide(doc),
      deskWide: wide(desk),
      mainWide: wide(main),
      reached: !main || main.scrollTop + main.clientHeight >= main.scrollHeight - 2,
      docPair: doc ? `${doc.scrollHeight}/${doc.clientHeight}` : 'none',
      mainPair: main ? `${main.scrollHeight}/${main.clientHeight}` : 'none',
    };
  });
}

async function headerGap(page) {
  return page.evaluate(() => {
    const header = document.querySelector('body > header');
    const desk = document.querySelector('.crm-desk');
    if (!header || !desk) return null;
    return desk.getBoundingClientRect().top - header.getBoundingClientRect().bottom;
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
  const browser = await chromium.launch({ executablePath: CHROME, headless: false, args: ['--no-sandbox', '--disable-dev-shm-usage'] });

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

  await asRole('rep', async (page) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE}/sales`);
    await page.getByRole('heading', { name: 'Sales', level: 1 }).waitFor();
    await skipToContent(page, '390px');
    for (const width of [1024, 1440]) {
      await desktopNav(page, width);
      await page.goto(`${BASE}/sales`);
      await page.getByRole('heading', { name: 'Sales', level: 1 }).waitFor();
      await skipToContent(page, `${width}px`);
    }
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

  for (const [role, path, heading] of [['rep', '/sales', 'Sales'], ['purchasing', '/purchasing', 'Purchasing'], ['admin', '/admin', 'Admin'], ['marketing', '/marketing', 'Marketing']]) {
    await asRole(role, async (page) => {
      await page.context().addInitScript(() => {
        window.__cls = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (!entry.hadRecentInput) window.__cls += entry.value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
      });
      for (const width of [375, 800, 1024, 1440]) {
        await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
        const res = await page.goto(`${BASE}${path}`, { waitUntil: 'load' });
        check(res?.ok(), `${path} opens at ${width}px`);
        await page.getByRole('heading', { name: heading, level: 1 }).waitFor();
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(1200);
        const cls = await page.evaluate(() => window.__cls || 0);
        check(cls < 0.1, `${path} CLS at ${width}px is ${cls.toFixed(3)}`);
        const gap = await headerGap(page);
        check(gap !== null && Math.abs(gap) < 1, `${path} at ${width}px has no header gap or overlap (${gap})`);
        const state = await scrollState(page);
        const scrolling = Number(state.doc) + Number(state.desk) + Number(state.main);
        check(!state.doc && !state.desk && scrolling <= 1, `${path} at ${width}px scrolls only the main (${state.docPair} document, ${state.mainPair} main)`);
        check(!state.docWide && !state.deskWide && !state.mainWide && state.reached, `${path} at ${width}px reaches the last row with no horizontal overflow`);
      }
    });
  }

  await asRole('rep', async (page) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto(`${BASE}/sales`);
    await page.getByRole('heading', { name: 'Sales', level: 1 }).waitFor();
    await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
    const overlap = await headerGap(page);
    check(overlap !== null && Math.abs(overlap) < 1, `font-size 32px has no header overlap (${overlap})`);
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; document.documentElement.style.zoom = '2'; });
    const zoomed = await headerGap(page);
    check(zoomed !== null && Math.abs(zoomed) < 1, `zoom 2 has no header gap (${zoomed})`);
  });

  for (const width of [375, 1024]) {
    await asRole('rep', async (page) => {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      await page.goto(`${BASE}/sales#accounts`);
      await page.getByRole('button', { name: 'Field Store 01' }).waitFor();
      await page.evaluate(() => {
        const active = document.activeElement;
        if (active instanceof HTMLElement) active.blur();
      });
      await page.keyboard.press('Tab');
      const onSkip = await page.getByRole('link', { name: 'Skip to content' }).evaluate((el) => el === document.activeElement);
      check(onSkip, `${width}px Tab lands on the skip link before PageDown`);
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.activeElement?.id === 'content');
      const read = () => page.evaluate(() => {
        const el = document.getElementById('content');
        return { top: el.scrollTop, max: el.scrollHeight - el.clientHeight };
      });
      const settle = async () => {
        let last = -1;
        for (let i = 0; i < 30; i += 1) {
          const now = (await read()).top;
          if (now === last) return now;
          last = now;
          await page.waitForTimeout(40);
        }
        return last;
      };
      const before = await read();
      await page.keyboard.press('PageDown');
      const afterPage = await settle();
      check(afterPage > before.top, `${width}px PageDown scrolls the main (0 to ${afterPage})`);
      await page.keyboard.press('Space');
      const afterSpace = await settle();
      check(afterSpace > afterPage, `${width}px Space scrolls the main (${afterPage} to ${afterSpace})`);
      await page.keyboard.press('ArrowDown');
      const afterArrow = await settle();
      check(afterArrow > afterSpace, `${width}px ArrowDown scrolls the main (${afterSpace} to ${afterArrow})`);
      await page.keyboard.press('End');
      const atEnd = await settle();
      const max = (await read()).max;
      check(atEnd >= max - 2, `${width}px End reaches the bottom (${atEnd} of ${max})`);
      await page.keyboard.press('Home');
      const atHome = await settle();
      check(atHome === 0, `${width}px Home returns to the top (${atHome})`);
      await page.evaluate(() => {
        window.__keyGuards = [];
        document.addEventListener('keydown', (event) => {
          window.__keyGuards.push({ key: event.key, ctrl: event.ctrlKey, alt: event.altKey, meta: event.metaKey, prevented: event.defaultPrevented });
        });
      });
      await page.keyboard.press('Control+Space');
      await page.keyboard.press('Alt+PageDown');
      await page.keyboard.press('Meta+Space');
      await page.waitForTimeout(150);
      const guarded = await page.evaluate(() => ({ top: document.getElementById('content').scrollTop, keys: window.__keyGuards || [] }));
      const chord = (key, flag) => guarded.keys.find((item) => item.key === key && item[flag]);
      check(guarded.top === 0, `${width}px modifier chords do not scroll the main (${guarded.top})`);
      check(chord(' ', 'ctrl') && !chord(' ', 'ctrl').prevented, `${width}px Ctrl+Space is not prevented`);
      check(chord('PageDown', 'alt') && !chord('PageDown', 'alt').prevented, `${width}px Alt+PageDown is not prevented`);
      check(chord(' ', 'meta') && !chord(' ', 'meta').prevented, `${width}px Meta+Space is not prevented`);
    });
  }

  await asRole('rep', async (page) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto(`${BASE}/sales#route`);
    const box = page.getByRole('checkbox', { name: 'Return to start' });
    await box.waitFor();
    await box.focus();
    const before = await page.evaluate(() => document.getElementById('content').scrollTop);
    await page.keyboard.press('Space');
    const after = await page.evaluate(() => ({
      top: document.getElementById('content').scrollTop,
      checked: document.activeElement instanceof HTMLInputElement && document.activeElement.checked,
      type: document.activeElement instanceof HTMLInputElement ? document.activeElement.type : '',
    }));
    check(after.type === 'checkbox' && after.checked && after.top === before, `Space toggles the route checkbox and leaves the main at ${after.top}`);
  });

  for (const width of [375, 1024]) {
    await asRole('rep', async (page) => {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      await page.goto(`${BASE}/sales#accounts`);
      await page.getByRole('button', { name: 'Field Store 01' }).waitFor();
      const phone = page.getByTestId('cg-phone-00000000-0000-4000-8000-000000000001');
      const site = page.getByTestId('cg-site-00000000-0000-4000-8000-000000000001');
      await phone.waitFor();
      const rel = (await site.getAttribute('rel')) || '';
      check(await phone.getAttribute('href') === 'tel:7165550101', `${width}px phone is a tel link`);
      check(await site.getAttribute('href') === 'https://field-store-01.example' && await site.getAttribute('target') === '_blank' && rel.includes('noopener') && rel.includes('noreferrer'), `${width}px website opens in a new tab`);
      check(await page.locator('a[href^="tel:"]').count() === 1, `${width}px a blank phone stays hidden`);
      await page.getByRole('button', { name: 'Field Store 01' }).click();
      await page.getByTestId('cg-phone').waitFor();
      check(await page.getByTestId('cg-phone-panel').getAttribute('href') === 'tel:7165550101', `${width}px the store panel phone link calls the store`);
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
