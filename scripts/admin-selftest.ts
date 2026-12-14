// Admin bento dashboard and Employees roster.
// Run: node --experimental-strip-types --import ./scripts/crm-ts-loader.mjs scripts/admin-selftest.ts
// Synthetic rows only. No database, no network.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildOverview, handleAdminOverview, type OverviewInput } from '../src/lib/admin/overview.ts';
import { buildRoster, handleEmployees, type RosterSource } from '../src/lib/admin/employees.ts';
import { resolvePortalAccess, accountScopeFor, type PortalAccess } from '../src/lib/portals/access.ts';
import { ADMIN_EMAILS, DEFAULT_PORTAL_CONFIG, SALES_MANAGER_EMAILS } from '../src/lib/portals/model.ts';
import { adminPageStatus, ADMIN_PAGES } from '../src/lib/portals/adminOnly.ts';
import { MARKET_STATE_UNKNOWN } from '../src/lib/crm/marketState.ts';
import type { CrmStore } from '../src/lib/crm/store.ts';
import type { SalesStore } from '../src/lib/sales/store.ts';
import { AdminDashboard } from '../src/components/admin/AdminDashboard.tsx';

let failed = 0;
function check(cond: unknown, msg: string) {
  if (cond) console.log(`ok: ${msg}`);
  else {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  }
}
const src = (p: string) => readFileSync(join(import.meta.dirname, '..', p), 'utf8');
const TODAY = '2026-12-03';

const acct = (id: string, brand: string, status: string, rep: string | null, county: string | null) => ({ id, brand, status, assignedRep: rep, county, displayName: id, recordMarker: null });
const crm = {
  accounts: [
    acct('a1', 'cedargrowth', 'active', 'rep1@cedargrowthco.com', 'Erie'),
    acct('a2', 'cedargrowth', 'prospect', 'REP1@cedargrowthco.com', 'Erie'),
    acct('a3', 'cedargrowth', 'prospect', null, 'Kings'),
    acct('a4', 'cedargrowth', 'active', 'rep2@cedargrowthco.com', null),
    acct('b1', 'bond', 'active', 'rep1@cedargrowthco.com', 'Erie'),
  ],
  opportunities: [
    { id: 'o1', brand: 'cedargrowth', accountId: 'a1', stage: 'proposal', forecastCents: 250000, updatedAt: '2026-12-01T00:00:00Z' },
    { id: 'o2', brand: 'cedargrowth', accountId: 'a4', stage: 'won', forecastCents: 100000, updatedAt: '2026-11-20T00:00:00Z' },
    { id: 'o3', brand: 'cedargrowth', accountId: 'a4', stage: 'won', forecastCents: null, updatedAt: '2026-09-01T00:00:00Z' },
    { id: 'ob', brand: 'bond', accountId: 'b1', stage: 'proposal', forecastCents: 999999, updatedAt: '2026-12-01T00:00:00Z' },
  ],
  tasks: [
    { id: 't1', brand: 'cedargrowth', accountId: 'a1', status: 'open', dueOn: '2026-12-01' },
    { id: 't2', brand: 'cedargrowth', accountId: 'a2', status: 'open', dueOn: TODAY },
    { id: 't3', brand: 'cedargrowth', accountId: 'a4', status: 'open', dueOn: null },
    { id: 't4', brand: 'cedargrowth', accountId: 'a4', status: 'done', dueOn: '2026-11-01' },
    { id: 'tb', brand: 'bond', accountId: 'b1', status: 'open', dueOn: '2026-11-01' },
  ],
  activity: [
    { id: 'x1', brand: 'cedargrowth', createdAt: '2026-12-02T12:00:00Z' },
    { id: 'x2', brand: 'cedargrowth', createdAt: '2026-11-20T12:00:00Z' },
    { id: 'x3', brand: 'cedargrowth', createdAt: '2026-10-01T12:00:00Z' },
    { id: 'xb', brand: 'bond', createdAt: '2026-12-02T12:00:00Z' },
  ],
  truncated: false,
};
const portal = [
  { id: 'a1', accountStage: 'first_order', wave: 1, priority: 'A', lastTouchAt: '2026-12-02T10:00:00Z' },
  { id: 'a2', accountStage: 'pitched', wave: 1, priority: 'B', lastTouchAt: null },
  { id: 'a3', accountStage: null, wave: null, priority: null, lastTouchAt: null },
  { id: 'a4', accountStage: 'active_account', wave: 2, priority: 'verify_open', lastTouchAt: '2026-11-15T10:00:00Z' },
];
const input = { today: TODAY, crm, portal, alerts: [{ delivery: 'queued_email_not_configured' }, { delivery: 'acknowledged' }], seedRuns: [{ status: 'staged' }, { status: 'published' }], review: [{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }], market: { state: 'not_reviewed', publishedOn: null, stagedCount: 1 } } as unknown as OverviewInput;

// ---------------------------------------------------------------- overview
{
  const o = buildOverview(input);
  check(o.accounts.available && o.accounts.value.total === 4 && o.accounts.value.byStatus.active === 2 && o.accounts.value.byStatus.prospect === 2, 'accounts: CedarGrowth only (Bond dropped), by status');
  check(o.accounts.available && o.accounts.value.byStage.map((s) => `${s.label}:${s.count}`).join() === 'Pitched:1,First order:1,Active account:1' && o.accounts.value.noStage === 1, 'accounts: by account stage with the unstaged counted separately');
  check(o.prospects.available && o.prospects.value.total === 2 && o.prospects.value.neverTouched === 2 && o.prospects.value.byWave.map((w) => `${w.wave}:${w.count}`).join() === 'No wave:1,Wave 1:1', 'prospects: count, not contacted, by Wave');
  check(o.sales.available && o.sales.value.activityLast7 === 1 && o.sales.value.activityLast30 === 2 && o.sales.value.wonLast30 === 1, 'sales: activity in 7 and 30 days and deals won in 30 days, Bond excluded');
  const proposal = o.sales.available ? o.sales.value.deals.find((d) => d.stage === 'proposal') : null;
  check(proposal?.count === 1 && proposal.forecastCents === 250000, 'sales: deals by stage with forecast sums, Bond deal excluded');
  check(o.targets.available && o.targets.value.metric === null && o.targets.value.reps.every((r) => r.target === null), 'targets: scaffold only, no target values while the metric is undecided');
  const rep1 = o.targets.available ? o.targets.value.reps.find((r) => r.rep === 'rep1@cedargrowthco.com') : null;
  check(rep1 && rep1.accounts === 2 && rep1.active === 1 && rep1.prospects === 1 && rep1.openTasks === 2 && rep1.lastTouchAt === '2026-12-02T10:00:00Z', 'targets: per-rep accounts, prospects, open tasks and last touch (owner matched case-insensitively)');
  check(o.targets.available && o.targets.value.reps.at(-1)?.rep === 'Unassigned', 'targets: unassigned accounts are listed last');
  check(o.regions.available && o.regions.value.map((r) => `${r.region}:${r.accounts}`).join() === 'Western New York:2,New York City:1,Region unknown:1', 'regions: from county, unknown reported not guessed');
  check(o.tasks.available && o.tasks.value.open === 3 && o.tasks.value.overdue === 1 && o.tasks.value.dueToday === 1 && o.tasks.value.noDate === 1, 'tasks: open, overdue, due today, no date');
  check(o.alerts.available && o.alerts.value.queued === 1 && o.alerts.value.acknowledged === 1, 'alerts: queued and acknowledged');
  check(o.imports.available && o.imports.value.staged === 1 && o.imports.value.reviewOpen === 3, 'imports: staged files and open review rows');
  check(o.connections.hoodie.label === 'Hoodie file staged, not yet reviewed' && o.connections.canix.connected === false && o.connections.canix.label === 'Canix not connected', 'connections: Hoodie state label and Canix not connected');

  const empty = buildOverview({ today: TODAY, crm: null, portal: null, alerts: null, seedRuns: null, review: null, market: MARKET_STATE_UNKNOWN });
  check(!empty.accounts.available && !empty.sales.available && !empty.targets.available && !empty.alerts.available && !empty.imports.available, 'missing sources give an honest "could not be read" instead of zeros');
  check(!empty.accounts.available && /could not be read/.test(empty.accounts.reason), 'the missing reason is stated');
  const json = JSON.stringify(o);
  check(!/password|secret|token|service_role/i.test(json), 'the overview carries no secrets');
}

// ---------------------------------------------------------------- handler gating
{
  const admin = resolvePortalAccess({ email: 'gary@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
  const nick = resolvePortalAccess({ email: 'nick@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
  const rep = resolvePortalAccess({ email: 'rep1@cedargrowthco.com', emailConfirmed: true, userId: 'u1', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
  const fail = async () => ({ state: 'absent' as const });
  const ok = <T,>(value: T) => async () => ({ state: 'ok' as const, value });
  const crmStore = { exportBrand: ok(crm) } as unknown as CrmStore;
  const salesStore = { listAccounts: ok(portal), listAlerts: ok([]), listSeedRuns: fail, reviewOpen: fail } as unknown as SalesStore;
  const ctx = (access: PortalAccess, enabled = true) => ({ enabled, access, identity: { email: access.email, userId: access.userId }, request: new Request('https://cedargrowth.vercel.app/api/sales/overview'), store: salesStore, today: TODAY, crm: crmStore });
  check((await handleAdminOverview(ctx(rep))).status === 403 && (await handleAdminOverview(ctx(nick))).status === 403, 'the dashboard is forbidden for a rep or the sales manager');
  check((await handleAdminOverview(ctx(admin, false))).status === 404, 'flag off: not found');
  const res = await handleAdminOverview(ctx(admin));
  const ov = res.body.overview as ReturnType<typeof buildOverview>;
  check(res.status === 200 && ov.accounts.available && !ov.imports.available && ov.connections.hoodie.state === 'unknown', 'an admin gets the dashboard; an unreadable import table is shown as unavailable and Hoodie as unknown');
}

// ---------------------------------------------------------------- employees
{
  const users: Record<string, { email: string | null; name: string | null; lastSignInAt?: string | null }> = {
    'u-1': { email: 'Rep1@CedarGrowthCo.com', name: 'Rep One', lastSignInAt: '2026-12-01T15:00:00Z' },
    'u-4': { email: 'gone@cedargrowthco.com', name: 'Former Rep', lastSignInAt: '2026-10-01T15:00:00Z' },
    'u-2': { email: 'ops@cedargrowthco.com', name: null },
    'u-3': { email: null, name: null },
  };
  const source: RosterSource = {
    listMemberships: async () => [
      { authUserId: 'u-1', brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null },
      { authUserId: 'u-2', brand: 'cedargrowth', deskRole: 'administrator', revokedAt: null },
      { authUserId: 'u-3', brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null },
      { authUserId: 'u-4', brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: '2026-11-01T00:00:00Z' },
      { authUserId: 'u-5', brand: 'bond', deskRole: 'salesperson', revokedAt: null },
    ],
    userFor: async (id) => users[id] ?? { email: `${id}@bond.example`, name: 'Bond Person' },
  };
  const { employees, membershipsRead } = await buildRoster(source, new Map([['rep1@cedargrowthco.com', 3], ['gone@cedargrowthco.com', 1]]));
  const by = (email: string) => employees.find((e) => e.email === email);
  check(membershipsRead && employees.length === 11, 'roster: 4 admins, Nick, 1 purchasing, 2 marketing, 1 rep, 1 rep without a readable address, 1 revoked rep; Bond rows excluded');
  check(by('robyn@cedargrowthco.com')?.portals.map((p) => p.portal).join() === 'marketing' && by('torrie@cedargrowthco.com')?.portals.map((p) => p.portal).join() === 'marketing', 'roster: Robyn and Torrie have Marketing only');
  check(by('gone@cedargrowthco.com')?.status === 'revoked' && by('gone@cedargrowthco.com')?.portals.length === 0 && by('gone@cedargrowthco.com')?.roles.join() === 'Salesperson (revoked)', 'roster: a revoked member is listed as revoked with no portal access');
  check(by('rep1@cedargrowthco.com')?.status === 'active' && by('rep1@cedargrowthco.com')?.lastSignInAt === '2026-12-01T15:00:00Z' && by('rep1@cedargrowthco.com')?.accounts === 3, 'roster: status, last sign-in and assigned account count');
  check(by('gary@cedargrowthco.com')?.status === 'active' && by('gary@cedargrowthco.com')?.lastSignInAt === null && by('gary@cedargrowthco.com')?.accounts === 0, 'roster: allowlist-only staff show no sign-in time (not recorded)');
  check(!employees.some((e) => (e.email ?? '').includes('bond') || e.name === 'Bond Person'), 'roster: no Bond membership appears');
  check(by('gary@cedargrowthco.com')?.roles.join() === 'Admin' && by('gary@cedargrowthco.com')?.portals.map((p) => p.portal).join() === 'sales,purchasing,admin,marketing', 'roster: an admin can open every portal, Marketing included');
  check(by('nick@cedargrowthco.com')?.roles.join() === 'Sales manager' && by('nick@cedargrowthco.com')?.portals.map((p) => p.portal).join() === 'sales', 'roster: Nick is the sales manager with Sales access');
  check(by('thomas@cedargrowthco.com')?.roles.join() === 'Admin' && by('thomas@cedargrowthco.com')?.portals.map((p) => p.portal).join() === 'sales,purchasing,admin,marketing', 'roster: thomas is an admin and can open every portal');
  check(by('ben@cedargrowthco.com')?.roles.join() === 'Purchasing' && by('ben@cedargrowthco.com')?.portals.map((p) => p.portal).join() === 'purchasing', 'roster: ben has Purchasing only and no Sales portal');
  check(by('rep1@cedargrowthco.com')?.name === 'Rep One' && by('rep1@cedargrowthco.com')?.roles.join() === 'Salesperson', 'roster: a desk salesperson with name, lower-cased email and role');
  check(by('ops@cedargrowthco.com')?.source.join() === 'allowlist,membership' && by('ops@cedargrowthco.com')?.roles.includes('CRM administrator'), 'roster: an allowlisted admin who also has a membership appears once');
  check(employees.some((e) => e.email === null && e.roles.join() === 'Salesperson'), 'roster: a member whose address cannot be read is still listed, without inventing one');
  const keys = new Set(employees.flatMap((e) => Object.keys(e)));
  check([...keys].sort().join() === 'accounts,email,lastSignInAt,name,portals,roles,source,status', 'roster: only name, email, role, portal access, status, last sign-in, account count (and where it came from)');

  const unreadable = await buildRoster({ listMemberships: async () => null, userFor: async () => null });
  check(!unreadable.membershipsRead && unreadable.employees.length === 8 && unreadable.employees.every((e) => e.accounts === null), 'roster: when memberships cannot be read, allowlisted staff are still shown and the gap is flagged');

  const admin = resolvePortalAccess({ email: 'kevin@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
  const buyer = resolvePortalAccess({ email: 'ben@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
  const ctx = (access: PortalAccess) => ({ enabled: true, access, identity: { email: access.email, userId: access.userId }, request: new Request('https://cedargrowth.vercel.app/api/sales/employees'), store: { listAccounts: async () => ({ state: 'ok', value: [{ assignedRep: 'Rep1@cedargrowthco.com' }, { assignedRep: 'rep1@cedargrowthco.com' }, { assignedRep: null }] }) } as unknown as SalesStore, today: TODAY, roster: source });
  const repAccess = resolvePortalAccess({ email: 'rep1@cedargrowthco.com', emailConfirmed: true, userId: 'u1', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
  const nickAccess = resolvePortalAccess({ email: 'nick@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
  const marketingAccess = resolvePortalAccess({ email: 'marketing-e2e@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] }, { ...DEFAULT_PORTAL_CONFIG, marketingEmails: ['marketing-e2e@cedargrowthco.com'] });
  for (const who of [buyer, repAccess, nickAccess, marketingAccess]) {
    const denied = await handleEmployees(ctx(who));
    check(denied.status === 403 && !('employees' in denied.body), `Employees: 403 and no roster for ${who.email}`);
  }
  const res = await handleEmployees(ctx(admin));
  check(res.status === 200 && Array.isArray(res.body.employees) && !/password|token|secret|metadata/i.test(JSON.stringify(res.body)), 'Employees: admins get the roster with no secrets');
  const emailsOf = async (portal: string) => {
    const listed = await handleEmployees({ ...ctx(admin), request: new Request(`https://cedargrowth.vercel.app/api/sales/employees?portal=${portal}`) });
    return (listed.body.employees as { email: string | null }[]).map((row) => row.email);
  };
  const salesPeople = await emailsOf('sales');
  const purchasingPeople = await emailsOf('purchasing');
  const adminPeople = await emailsOf('admin');
  const marketingPeople = await emailsOf('marketing');
  check(salesPeople.includes('nick@cedargrowthco.com') && salesPeople.includes('rep1@cedargrowthco.com') && salesPeople.includes('gary@cedargrowthco.com') && salesPeople.includes('kevin@cedargrowthco.com') && salesPeople.includes('ops@cedargrowthco.com') && salesPeople.includes('thomas@cedargrowthco.com') && !salesPeople.includes('ben@cedargrowthco.com'), 'Employees: sales portal lists the sales manager, salespeople and admins, not ben');
  check(purchasingPeople.includes('thomas@cedargrowthco.com') && purchasingPeople.includes('ben@cedargrowthco.com') && purchasingPeople.includes('gary@cedargrowthco.com'), 'Employees: purchasing portal lists purchasing staff and admins');
  check(adminPeople.slice().sort().join() === 'gary@cedargrowthco.com,kevin@cedargrowthco.com,ops@cedargrowthco.com,thomas@cedargrowthco.com', 'Employees: admin portal lists the four admins');
  check(marketingPeople.includes('gary@cedargrowthco.com') && marketingPeople.includes('kevin@cedargrowthco.com') && marketingPeople.includes('ops@cedargrowthco.com') && marketingPeople.includes('thomas@cedargrowthco.com') && !marketingPeople.includes('nick@cedargrowthco.com') && !marketingPeople.includes('ben@cedargrowthco.com'), 'Employees: marketing portal lists the admins who can open it, not Nick or ben');
  check(ADMIN_EMAILS.slice().sort().join() === 'gary@cedargrowthco.com,kevin@cedargrowthco.com,ops@cedargrowthco.com,thomas@cedargrowthco.com' && SALES_MANAGER_EMAILS.join() === 'nick@cedargrowthco.com', 'allowlists: four admins, Nick is the sales manager');
  check(accountScopeFor(nickAccess) === 'all' && !nickAccess.isAdmin && accountScopeFor(repAccess) === 'own' && !repAccess.isAdmin, 'Nick sees every sales account and is not an admin; a salesperson sees only their own');
  for (const path of ADMIN_PAGES) {
    const denied = path === '/admin/aeo' || path.startsWith('/admin/aeo/') ? 404 : 403;
    check(adminPageStatus(true, repAccess, true, path) === denied && adminPageStatus(true, nickAccess, true, path) === denied && adminPageStatus(true, admin, true, path) === 200, `${path}: salesperson and Nick get ${denied}, an admin is allowed`);
  }
  check(res.body.accountsRead === true && (res.body.employees as { email: string | null; accounts: number | null }[]).find((e) => e.email === 'rep1@cedargrowthco.com')?.accounts === 2, 'Employees: account counts come from assigned CedarGrowth accounts');
  check(!/genom|training|kit|result/i.test(JSON.stringify((res.body.employees as unknown[]))), 'Employees: no genomics or training detail per person');
}

// ---------------------------------------------------------------- screen and source
{
  const html = renderToStaticMarkup(createElement(AdminDashboard, { purchasingBuilt: false }));
  check(html.includes('Dashboard') && html.includes('Employees') && html.includes('Current accounts') && html.includes('Target sales') && html.includes('Prospects') && html.includes('Sales reporting'), 'the bento renders its tabs and the four named panels');
  check(html.includes('Market data and priority ranking') && html.includes('Two reps on one account') && html.includes('Data imports and review queue'), 'the existing market data, alerts and import sections stay on the dashboard');
  check(html.includes('Purchasing: not built yet') && renderToStaticMarkup(createElement(AdminDashboard, { purchasingBuilt: true })).includes('href="/purchasing"'), 'the Purchasing link appears once the portal is built');
  const ui = src('src/components/admin/AdminDashboard.tsx');
  check(!/bond/i.test(ui) && !/#[0-9a-f]{6}\b|font-family/i.test(ui), 'CedarGrowth tokens only: no Bond, no hex colors, no fonts');
  check(src('src/app/admin/page.tsx').includes("requirePortal('admin')"), 'the Admin page is gated to admins');
  const libs = src('src/lib/admin/overview.ts') + src('src/lib/admin/employees.ts');
  check(!/\.insert\(|\.update\(|\.delete\(|\.upsert\(/.test(libs) && !/resend|sendEmail|nodemailer/i.test(libs), 'dashboard and roster only read; nothing is written or sent');
  check(!/listUsers|password|encrypted_password|raw_app_meta/.test(src('src/lib/admin/employees.ts').replace(/\/\/.*$/gm, '')), 'the roster reads one user at a time and never touches password fields');
}

if (failed > 0) {
  console.error(`${failed} admin self-test(s) failed.`);
  process.exit(1);
}
console.log('All admin self-tests passed.');
