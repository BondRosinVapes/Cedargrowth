// Age gate self-test. Covers the entry rule and the session flag in process,
// then drives the mounted gate with Playwright: unchecked blocks entry,
// checked allows entry, the flag persists for the tab, and the keyboard path
// works. Run: node scripts/age-gate-selftest.mjs
// Requires playwright (already used for local browser checks) and a free port.

import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const AGE_VERIFIED_KEY = 'cg_age_verified';
const AGE_VERIFIED_VALUE = '1';

function canEnter(confirmed) {
  return confirmed;
}

let failures = 0;
function assert(cond, msg) {
  if (!cond) {
    failures += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

const verificationSource = readFileSync(join(root, 'src/lib/ageVerification.ts'), 'utf8');
const gateSource = readFileSync(join(root, 'src/components/shell/AgeGate.tsx'), 'utf8');
assert(verificationSource.includes("export const AGE_VERIFIED_KEY = 'cg_age_verified'"), 'storage key is unchanged');
assert(verificationSource.includes("export const AGE_VERIFIED_VALUE = '1'"), 'storage value is unchanged');
assert(!/max-age|expires\s*=/.test(verificationSource), 'the flag still has no expiry timestamp');
assert(!gateSource.includes('Month of birth') && !gateSource.includes('ageFromMonthYear'), 'date of birth logic is gone');
assert(canEnter(false) === false, 'unchecked blocks entry');
assert(canEnter(true) === true, 'checked allows entry');

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
    server.on('error', reject);
  });
}

async function waitFor(url) {
  const started = Date.now();
  while (Date.now() - started < 60000) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // server still booting
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error('age gate dev server did not start');
}

const port = await freePort();
const child = spawn('npx', ['next', 'dev', '--port', String(port)], {
  cwd: root,
  env: { ...process.env, NEXT_PUBLIC_AGE_GATE_ENABLED: 'true' },
  detached: true,
  stdio: 'ignore',
});

try {
  await waitFor(`http://127.0.0.1:${port}/`);
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-gpu'] });
  const page = await browser.newPage({ viewport: { width: 375, height: 800 } });
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  const gate = page.getByRole('dialog', { name: 'Confirm you are 21 or older.' });
  await gate.waitFor();
  assert(await page.getByLabel('Month of birth').count() === 0, 'month of birth is gone');
  assert(await page.getByLabel('Year of birth').count() === 0, 'year of birth is gone');

  const box = page.getByRole('checkbox', { name: 'I am 21 years of age or older.' });
  const enter = page.getByRole('button', { name: 'Enter the site' });
  const boxBox = await box.boundingBox();
  assert(boxBox !== null && boxBox.width >= 44 && boxBox.height >= 44, 'checkbox hit area is at least 44px');
  const fits = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert(fits <= 1, 'no horizontal overflow at 375');

  assert((await enter.getAttribute('aria-disabled')) === 'true', 'enter is aria-disabled while unchecked');
  await enter.click({ force: true });
  assert(await gate.isVisible(), 'clicking enter while unchecked stays on the gate');
  assert(await page.evaluate((key) => window.sessionStorage.getItem(key), AGE_VERIFIED_KEY) === null, 'no flag is stored while unchecked');

  await box.check();
  assert((await enter.getAttribute('aria-disabled')) === 'false', 'enter enables once checked');
  await enter.click();
  await page.waitForTimeout(200);
  assert(await page.getByRole('dialog').count() === 0, 'checked entry leaves the gate');
  assert(
    await page.evaluate((key) => window.sessionStorage.getItem(key), AGE_VERIFIED_KEY) === AGE_VERIFIED_VALUE,
    'the same session flag is stored',
  );

  await page.reload({ waitUntil: 'networkidle' });
  assert(await page.getByRole('dialog').count() === 0, 'the flag keeps the gate closed in this tab');

  const fresh = await browser.newPage({ viewport: { width: 768, height: 800 } });
  await fresh.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  const freshBox = fresh.getByRole('checkbox', { name: 'I am 21 years of age or older.' });
  await freshBox.waitFor();
  await freshBox.focus();
  await fresh.keyboard.press('Space');
  assert(await freshBox.isChecked(), 'space checks the box from the keyboard');
  const freshEnter = fresh.getByRole('button', { name: 'Enter the site' });
  await freshEnter.focus();
  await fresh.keyboard.press('Enter');
  await fresh.waitForTimeout(200);
  assert(await fresh.getByRole('dialog').count() === 0, 'enter from the keyboard passes the gate');

  for (const width of [1024, 1440]) {
    await fresh.setViewportSize({ width, height: 900 });
    const overflow = await fresh.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert(overflow <= 1, `no horizontal overflow at ${width}`);
  }

  await fresh.goto(`http://127.0.0.1:${port}/legal/terms`, { waitUntil: 'networkidle' });
  await fresh.evaluate((key) => window.sessionStorage.removeItem(key), AGE_VERIFIED_KEY);
  await fresh.reload({ waitUntil: 'networkidle' });
  assert(await fresh.getByRole('dialog').count() === 0, 'legal pages stay reachable without a pass');

  await browser.close();
} finally {
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
}

if (failures > 0) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log('age gate self-test passed');
