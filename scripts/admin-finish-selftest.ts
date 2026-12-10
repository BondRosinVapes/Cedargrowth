// Self-test for the Admin finish: sales reporting inside Admin, the Accounts
// and Reports tabs, desk deep links, manager tools on the bento, portal nav
// for admins, and the desk Health / KELVIN prefetch fixes. Synthetic data
// only: no database, no network, no secrets. Run: npm run test:admin

import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { builtPortals, resolvePortalAccess, type PortalAccess } from '../src/lib/portals/access.ts';
import { handleAdminReports, type ReportsCtx } from '../src/lib/admin/reports.ts';
import type { Account, CrmStore, Opportunity, Task } from '../src/lib/crm/store.ts';
import type { SalesStore } from '../src/lib/sales/store.ts';
import { AdminDashboard } from '../src/components/admin/AdminDashboard.tsx';

let failed = 0;
function check(ok: boolean, message: string) {
  if (!ok) { failed += 1; console.error('FAIL:', message); } else console.log('ok:', message);
}
const src = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const code = (path: string) => src(path).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '');

const access = (email: string, memberships: { brand: string; deskRole: string; revokedAt: null }[] = []) => resolvePortalAccess({ email, emailConfirmed: true, userId: memberships.length ? 'u' : null, memberships });
const gary = access('gary@cedargrowthco.com');
const kevin = access('kevin@cedargrowthco.com');
const ops = access('ops@cedargrowthco.com');
const nick = access('nick@cedargrowthco.com', [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }]);
const rep = access('rep1@cedargrowthco.com', [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }]);
const buyer = access('ben@cedargrowthco.com');
const thomas = access('thomas@cedargrowthco.com');

// ---- nav: admins open every portal
for (const a of [gary, kevin, ops, thomas]) check(a.isAdmin && builtPortals(a).join() === 'sales,purchasing,admin,marketing', `${a.email}: Admin opens Sales, Purchasing, Admin and Marketing`);
check(builtPortals(nick).join() === 'sales' && builtPortals(buyer).join() === 'purchasing' && !builtPortals(rep).includes('admin'), 'non-admins do not get the Admin portal');
const frame = src('src/components/portals/PortalFrame.tsx');
check(frame.includes('builtPortals(access)') && frame.includes('portals.map') && frame.includes('PORTAL_PATH[item]'), 'the portal frame links every portal the person holds');

// ---- reports handler
const acct = (id: string, extra: Partial<Account> = {}): Account => ({ id, brand: 'cedargrowth', recordMarker: null, ...extra } as Account);
const opp = (id: string, accountId: string, stage: Opportunity['stage'], forecastCents: number | null, expectedCloseOn: string | null, brand = 'cedargrowth'): Opportunity => ({ id, accountId, stage, forecastCents, expectedCloseOn, brand } as Opportunity);
const task = (id: string, accountId: string | null, ownerActor: string | null, status: Task['status']): Task => ({ id, accountId, ownerActor, status, brand: 'cedargrowth' } as Task);
const exportOk = {
  state: 'ok' as const,
  value: {
    accounts: [acct('a1'), acct('a2'), acct('t1', { recordMarker: 'test' })],
    contacts: [],
    opportunities: [opp('o1', 'a1', 'lead', 100000, '2026-11-01'), opp('o2', 'a2', 'proposal', 250000, '2027-01-01'), opp('o3', 'a1', 'won', 400000, null), opp('o4', 't1', 'proposal', 999900, '2026-11-01')],
    tasks: [task('k1', 'a1', 'rep1@cedargrowthco.com', 'open'), task('k2', null, 'rep1@cedargrowthco.com', 'open'), task('k3', 'a2', 'nick@cedargrowthco.com', 'done'), task('k4', 't1', 'tester', 'open')],
    activity: [],
    truncated: false,
  },
};
let brandAsked = '';
const crm = (result: unknown) => ({ exportBrand: async (b: string) => { brandAsked = b; return result; } } as unknown as CrmStore);
const ctx = (a: PortalAccess, store: CrmStore, enabled = true): ReportsCtx => ({ enabled, access: a, identity: { email: a.email, userId: a.userId }, request: new Request('https://cedargrowth.vercel.app/api/sales/reports'), store: {} as SalesStore, today: '2026-12-15', env: {}, crm: store });
check((await handleAdminReports(ctx(nick, crm(exportOk)))).status === 403 && (await handleAdminReports(ctx(rep, crm(exportOk)))).status === 403 && (await handleAdminReports(ctx(buyer, crm(exportOk)))).status === 403, 'reports: forbidden for the sales manager, reps and purchasing');
check((await handleAdminReports(ctx(gary, crm(exportOk), false))).status === 404, 'reports: not found with the portals flag off');
const rep1 = await handleAdminReports(ctx(kevin, crm(exportOk)));
const funnel = rep1.body.funnel as { stage: string; count: number; forecastCents: number }[];
check(rep1.status === 200 && brandAsked === 'cedargrowth', 'reports: kevin@ (no desk grant) gets CedarGrowth reporting');
check(funnel.find((f) => f.stage === 'proposal')?.count === 1 && funnel.find((f) => f.stage === 'proposal')?.forecastCents === 250000 && rep1.body.accounts === 2, 'reports: TEST ONLY accounts and their deals are left out');
check(rep1.body.agedOpenOpportunities === 1, 'reports: one open deal past its expected close');
check(JSON.stringify(rep1.body.workload) === JSON.stringify([{ ownerActor: 'rep1@cedargrowthco.com', openTasks: 2 }]), 'reports: open tasks by owner; done and test tasks left out');
check(rep1.body.invoicedCents === null && rep1.body.paidCents === null && String(rep1.body.note).includes('not connected'), 'reports: invoiced and paid stay not connected, never zero');
check((await handleAdminReports(ctx(gary, crm({ state: 'absent' })))).status === 503 && (await handleAdminReports(ctx(gary, crm({ state: 'unavailable' })))).status === 503, 'reports: unreadable storage is a clear 503');
check(!/bond/i.test(code('src/lib/admin/reports.ts').replace(/Bond rows/g, '')), 'reports: no Bond read');

// ---- admin bento
const html = renderToStaticMarkup(createElement(AdminDashboard, { purchasingBuilt: true }));
for (const label of ['Dashboard', 'Targets', 'Sales reporting', 'Current accounts', 'Threshold sign-off', 'Employees']) check(html.includes(label), `Admin tab: ${label}`);
const dash = src('src/components/admin/AdminDashboard.tsx');
check(dash.includes("onOpen('alerts')") && dash.includes("onOpen('thresholds')") && dash.includes('Manager tools'), 'threshold sign-off and alerts are reachable from a bento card');
check(dash.includes("fetch('/api/sales/reports'") && dash.includes("fetch('/api/sales/today'"), 'Reports and Accounts tabs read the admin reports and the Sales accounts views');
check(['reports', 'accounts', 'pipeline', 'health'].every((w) => dash.includes(`wing: '${w}'`)) && dash.includes('href={`/admin/crm?wing=${v.wing}`} prefetch={false}'), 'desk deep links to reports, accounts, pipeline and health, never prefetched');
check(!/href="\/admin\/kelvin/.test(dash), 'the Admin bento never links KELVIN');

// ---- desk fixes
const consoleSrc = code('src/app/admin/crm/CrmConsole.tsx');
check(/kelvinOwner \? <Link href="\/admin\/kelvin" prefetch=\{false\}/.test(consoleSrc), 'desk: the KELVIN link shows only for the KELVIN session and is not prefetched (no background 404)');
check(src('src/app/admin/crm/page.tsx').includes("kelvinOwner={access.source === 'kelvin_owner'}"), 'desk: the page passes the KELVIN session flag');
check(consoleSrc.includes('controller.abort()') && consoleSrc.includes('CRM_FETCH_TIMEOUT_MS') && consoleSrc.includes('did not answer in time'), 'desk: every read times out into a message');
const baseLoad = consoleSrc.slice(consoleSrc.indexOf('async function load()'), consoleSrc.indexOf('load().catch'));
check(/async function loadWing\(\)/.test(consoleSrc) && baseLoad.includes('/api/admin/crm/intelligence') && !baseLoad.includes('health'), 'desk: Health loads on its own, not behind the four base reads');
check(consoleSrc.includes("setHealth({ ok: false, reason: 'Source health could not be read.' })"), 'desk: a failed Health read shows a reason instead of "Loading."');
check(consoleSrc.includes("params.get('wing')"), 'desk: ?wing= opens a wing directly');
check(!/catch\(\(\) => \(\{\}\)\)/.test(consoleSrc.slice(consoleSrc.indexOf('async function crmFetch'), consoleSrc.indexOf('async function crmFetch') + 1200)), 'desk: a non-JSON reply becomes a reason, not an empty object');
const mw = src('src/middleware.ts');
check(mw.includes("'/admin/kelvin', '/admin/kelvin/:path*'") && /if \(!kelvinEmail\) \{\s*return new NextResponse\('Not found'/.test(mw), 'middleware still hides KELVIN with a 404 (unchanged)');

if (failed > 0) { console.error(`\n${failed} admin-finish self-test(s) failed.`); process.exit(1); }
console.log('\nAll admin-finish self-tests passed.');
