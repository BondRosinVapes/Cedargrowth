// Self-test for the portal role model, own-accounts helpers, target scaffolding
// and the Sales portal shell. Synthetic fixtures only: no database, no network,
// no secrets, no real sign-in. Run: npm run test:portals

import { existsSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { isPortalsEnabled } from '../src/lib/flags.ts';
import {
  ADMIN_EMAILS,
  BUILT_PORTALS,
  DEFAULT_PORTAL_CONFIG,
  PORTALS,
  PURCHASING_EMAILS,
  isPortalPath,
  normalizeEmail,
} from '../src/lib/portals/model.ts';
import {
  NO_ACCESS,
  accountScopeFor,
  builtPortals,
  canOpenPortal,
  canSetTargets,
  canViewPurchasingCosts,
  landingFor,
  mergeAccess,
  postSignInPath,
  resolvePortalAccess,
  type PortalIdentity,
} from '../src/lib/portals/access.ts';
import { canOpenAccount, filterAccountsForViewer, filterTasksForViewer, ownsAccount, ownsTask } from '../src/lib/portals/ownership.ts';
import { TARGET_METRICS, attainment, pacedTarget, periodEnd, periodStartIsValid, validateTarget } from '../src/lib/portals/targets.ts';
import { PortalFrame } from '../src/components/portals/PortalFrame.tsx';

let failed = 0;
function check(ok: boolean, message: string) {
  if (!ok) {
    failed += 1;
    console.error('FAIL:', message);
  } else {
    console.log('ok:', message);
  }
}
const src = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const code = (path: string) => src(path).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const ID = (email: string | null, extra: Partial<PortalIdentity> = {}): PortalIdentity => ({
  email,
  emailConfirmed: true,
  userId: extra.userId ?? null,
  memberships: [],
  ...extra,
});
const CEDAR_SALES = { brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null };

// ---- feature flag: ON by default only on the production deployment of the dev host
const PROD = { VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: 'cedargrowth.vercel.app' };
check(isPortalsEnabled({}) === false, 'flag is OFF when unset and not on the production deployment');
check(isPortalsEnabled(PROD) === true, 'flag is ON on the production deployment of cedargrowth.vercel.app');
check(isPortalsEnabled({ VERCEL_PROJECT_PRODUCTION_URL: 'cedargrowth.vercel.app' }) === false, 'the production host alone does not turn the flag on');
check(isPortalsEnabled({ VERCEL_PROJECT_PRODUCTION_URL: 'cedargrowth.vercel.app', VERCEL_ENV: 'preview' }) === false, 'a preview deploy stays OFF even when the production host is set');
check(isPortalsEnabled({ VERCEL_PROJECT_PRODUCTION_URL: 'cedargrowth.vercel.app', VERCEL_ENV: 'development' }) === false, 'VERCEL_ENV development stays OFF without PORTALS_ENABLED');
check(isPortalsEnabled({ VERCEL_ENV: 'production' }) === false, 'production on any other host stays OFF');
check(isPortalsEnabled({ VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: 'cedargrowthco.com' }) === false, 'flag stays OFF by default on any other host');
check(isPortalsEnabled({ VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: 'cedargrowth.vercel.app.evil.test' }) === false, 'host match is exact');
check(isPortalsEnabled({ PORTALS_ENABLED: 'true', VERCEL_ENV: 'preview', VERCEL_PROJECT_PRODUCTION_URL: 'cedargrowth.vercel.app' }) === true, 'PORTALS_ENABLED true still turns it on for local dev and preview');
for (const kill of ['0', 'false']) {
  check(isPortalsEnabled({ PORTALS_ENABLED: kill, ...PROD }) === false, `kill switch ${JSON.stringify(kill)} turns it off on the production deployment`);
}
for (const bad of ['', 'TRUE', 'yes', ' true', 'on', 'enabled']) {
  check(isPortalsEnabled({ PORTALS_ENABLED: bad }) === false, `flag stays OFF for ${JSON.stringify(bad)} off the development site`);
}
for (const good of ['true', '1']) {
  check(isPortalsEnabled({ PORTALS_ENABLED: good }) === true, `flag is ON for ${JSON.stringify(good)}`);
}
check(/PORTALS_ENABLED=\s*$/m.test(src('.env.example')), '.env.example documents PORTALS_ENABLED with no value');
check(!src('src/lib/flags.ts').includes('NEXT_PUBLIC_PORTALS'), 'flag is server-side, not a NEXT_PUBLIC_ var');

// ---- allowlists
check(ADMIN_EMAILS.join() === 'gary@cedargrowthco.com,kevin@cedargrowthco.com,ops@cedargrowthco.com,thomas@cedargrowthco.com', 'admin allowlist is exactly gary@, kevin@, ops@, thomas@cedargrowthco.com');
check(PURCHASING_EMAILS.join() === 'ben@cedargrowthco.com', 'purchasing allowlist is exactly ben@cedargrowthco.com');
check(ADMIN_EMAILS.every((e) => !PURCHASING_EMAILS.includes(e)), 'allowlists do not overlap');
check([...ADMIN_EMAILS, ...PURCHASING_EMAILS].every((e) => e === e.toLowerCase() && e.endsWith('@cedargrowthco.com')), 'allowlist entries are lowercase cedargrowthco.com addresses');
check(normalizeEmail('  Gary@CedarGrowthCo.com ') === 'gary@cedargrowthco.com' && normalizeEmail('nope') === null && normalizeEmail(null) === null && normalizeEmail('a b@c.d') === null, 'normalizeEmail trims, lowercases and rejects junk');
check(PORTALS.join() === 'sales,purchasing,admin,marketing' && BUILT_PORTALS.join() === 'sales,purchasing,admin,marketing', 'four portals in the model, all built (Purchasing a shell, Marketing slice M1)');

// ---- admin access: every portal
for (const email of ADMIN_EMAILS) {
  const a = resolvePortalAccess(ID(email));
  check(a.isAdmin && PORTALS.every((p) => a.portals.includes(p)) && a.roles.includes('admin'), `${email} holds every portal`);
  check(landingFor(a) === '/admin', `${email} lands on /admin`);
  check(builtPortals(a).join() === 'sales,purchasing,admin,marketing', `${email} can open Sales, Purchasing, Admin and Marketing`);
}
check(resolvePortalAccess(ID('  GARY@CedarGrowthCo.com ')).isAdmin, 'admin match ignores case and surrounding spaces');
check(!resolvePortalAccess({ ...ID('gary@cedargrowthco.com'), emailConfirmed: false }).isAdmin, 'an unconfirmed address never gains admin (no sign-up as gary@)');
for (const bad of ['gary+x@cedargrowthco.com', 'gary@cedargrowthco.com.evil.example', 'gary@cedargrowth.co', 'gar@cedargrowthco.com', 'xgary@cedargrowthco.com', 'gary@bondrosinvapes.com', 'kevin@forge.example']) {
  const a = resolvePortalAccess(ID(bad));
  check(a.portals.length === 0 && !a.isAdmin, `lookalike ${bad} gets no portal`);
}
check(resolvePortalAccess(ID(null)).portals.length === 0, 'no email, no portal');

// ---- purchasing users
for (const email of PURCHASING_EMAILS) {
  const a = resolvePortalAccess(ID(email));
  check(a.portals.join() === 'purchasing' && !a.isAdmin, `${email} holds Purchasing only`);
  check(!canOpenPortal(a, 'sales') && !canOpenPortal(a, 'admin'), `${email} cannot open Sales or Admin`);
  check(landingFor(a) === '/purchasing' && builtPortals(a).join() === 'purchasing', `${email} lands on /purchasing`);
  check(canViewPurchasingCosts(a), `${email} sees purchasing costs`);
}

// ---- salespeople
const rep = resolvePortalAccess(ID('rep@example.test', { userId: 'u-1', memberships: [CEDAR_SALES] }));
check(rep.portals.join() === 'sales' && rep.roles.join() === 'salesperson' && !rep.isAdmin, 'a CedarGrowth salesperson holds Sales only');
check(landingFor(rep) === '/sales', 'a salesperson lands on /sales');
check(accountScopeFor(rep) === 'own', 'a salesperson sees own accounts only');
const crmAdmin = resolvePortalAccess(ID('crmadmin@example.test', { userId: 'u-2', memberships: [{ brand: 'cedargrowth', deskRole: 'administrator', revokedAt: null }] }));
check(crmAdmin.portals.join() === 'sales' && !crmAdmin.isAdmin, 'a CRM administrator membership opens Sales but is not the Admin portal');
check(resolvePortalAccess(ID('b@example.test', { userId: 'u-3', memberships: [{ brand: 'bond', deskRole: 'salesperson', revokedAt: null }] })).portals.length === 0, 'a Bond membership gives no portal');
check(resolvePortalAccess(ID('r@example.test', { userId: 'u-4', memberships: [{ ...CEDAR_SALES, revokedAt: '2026-12-01T00:00:00Z' }] })).portals.length === 0, 'a revoked membership gives no portal');
check(resolvePortalAccess(ID('r@example.test', { userId: null, memberships: [CEDAR_SALES] })).portals.length === 0, 'a membership without a signed-in user gives no portal');
check(resolvePortalAccess(ID('r@example.test', { userId: 'u-5', memberships: [{ brand: 'cedargrowth', deskRole: 'owner', revokedAt: null }] })).portals.length === 0, 'an unknown desk role gives no portal');

// ---- grants (future table): the allowlist is the ceiling
check(resolvePortalAccess(ID('stranger@example.test', { userId: 'u-6', grants: [{ portal: 'admin', revokedAt: null }] })).portals.length === 0, 'an admin grant row for a non-allowlisted address is ignored');
check(resolvePortalAccess(ID('gary@cedargrowthco.com', { grants: [] })).portals.length === 0, 'with grants supplied, an allowlisted admin also needs an active grant');
check(resolvePortalAccess(ID('gary@cedargrowthco.com', { grants: [{ portal: 'admin', revokedAt: null }] })).isAdmin, 'allowlisted plus active grant is admin');
check(!resolvePortalAccess(ID('gary@cedargrowthco.com', { grants: [{ portal: 'admin', revokedAt: '2026-12-02T00:00:00Z' }] })).isAdmin, 'a revoked grant removes admin');
const mgr = resolvePortalAccess(ID('mgr@example.test', { userId: 'u-7', memberships: [CEDAR_SALES], grants: [{ portal: 'sales', role: 'sales_manager', revokedAt: null }] }));
check(mgr.roles.includes('sales_manager') && accountScopeFor(mgr) === 'all' && canSetTargets(mgr), 'sales_manager (from a grant) sees all accounts and can set targets');
check(!resolvePortalAccess(ID('x@example.test', { userId: 'u-8', grants: [{ portal: 'sales', role: 'sales_manager', revokedAt: null }] })).roles.includes('sales_manager'), 'sales_manager grant alone does not create access');
check(canSetTargets(resolvePortalAccess(ID('gary@cedargrowthco.com'))) && !canSetTargets(rep) && !canSetTargets(NO_ACCESS), 'only admin or sales manager can set targets');

// ---- custom config and merge
const cfg = { adminEmails: ['a@x.test'], purchasingEmails: ['p@x.test'] };
check(resolvePortalAccess(ID('a@x.test'), cfg).isAdmin && !resolvePortalAccess(ID('gary@cedargrowthco.com'), cfg).isAdmin, 'resolver honours an injected config');
const merged = mergeAccess(resolvePortalAccess(ID('gary@cedargrowthco.com')), rep);
check(merged.portals.length === 4 && merged.isAdmin && merged.roles.includes('salesperson'), 'mergeAccess unions portals and roles');
check(DEFAULT_PORTAL_CONFIG.adminEmails === ADMIN_EMAILS, 'default config uses the reviewed allowlists');

// ---- costs, scope, landing, post sign-in path
check(canViewPurchasingCosts(rep) && canViewPurchasingCosts(merged) && !canViewPurchasingCosts(NO_ACCESS), 'purchasing costs are visible to every portal user and to nobody without one');
check(accountScopeFor(resolvePortalAccess(ID('ben@cedargrowthco.com'))) === 'none' && accountScopeFor(NO_ACCESS) === 'none', 'purchasing-only and no-access users see no accounts');
check(accountScopeFor(resolvePortalAccess(ID('thomas@cedargrowthco.com'))) === 'all' && resolvePortalAccess(ID('thomas@cedargrowthco.com')).isAdmin, 'thomas is an admin and sees every account');
check(accountScopeFor(resolvePortalAccess(ID('ops@cedargrowthco.com'))) === 'all', 'admin sees all accounts');
check(landingFor(NO_ACCESS) === null, 'no portal, no landing');
check(postSignInPath(rep, '/admin/crm', '/admin/crm') === '/sales', 'default sign-in destination becomes /sales for a salesperson');
check(postSignInPath(rep, '/admin/crm/failed-sends', '/admin/crm') === '/admin/crm/failed-sends', 'an explicit CRM path is kept for a salesperson');
check(postSignInPath(resolvePortalAccess(ID('gary@cedargrowthco.com')), '/admin/crm', '/admin/crm') === '/admin', 'default sign-in destination becomes /admin for an admin');
check(postSignInPath(resolvePortalAccess(ID('ben@cedargrowthco.com')), '/admin/crm/x', '/admin/crm') === '/purchasing', 'a purchasing-only user asking for a CRM path is sent to /purchasing');
check(!resolvePortalAccess(ID('ben@cedargrowthco.com')).portals.includes('sales'), 'ben has no Sales portal');
check(postSignInPath(NO_ACCESS, '/admin/crm/x', '/admin/crm') === '/admin/crm/x', 'with no landing the requested path is returned (the sign-in route refuses this user first)');

// ---- middleware path helper
check(isPortalPath('/sales') && isPortalPath('/admin') && isPortalPath('/admin/aeo') && isPortalPath('/admin/aeo/seo') && isPortalPath('/purchasing') && isPortalPath('/marketing') && !isPortalPath('/marketing/x') && !isPortalPath('/sales/signin') && !isPortalPath('/sales/field') && !isPortalPath('/admin/crm') && !isPortalPath('/admin/employees') && !isPortalPath('/purchasing/x') && !isPortalPath('/manufacturing') && !isPortalPath('/admin/aeoextra'), 'portal paths include /sales, /admin, /admin/aeo, /purchasing and /marketing; signin, field and CRM are untouched');

// ---- own-accounts helpers
const acct = (id: string, assignedRep: string | null, brand = 'cedargrowth', assignedEmployeeId: string | null = null) => ({ id, brand, assignedRep, assignedEmployeeId });
const repId = { email: 'rep@example.test', userId: 'U-1' };
const accounts = [
  acct('a1', 'rep@example.test'),
  acct('a2', 'REP@Example.Test '),
  acct('a3', 'other@example.test'),
  acct('a4', null),
  acct('a5', ''),
  acct('a6', 'rep@example.test', 'bond'),
  acct('a7', 'rep'),
  acct('a8', 'rep@example.test.evil'),
  acct('a9', null, 'cedargrowth', 'u-1'),
];
check(ownsAccount(repId, accounts[0]) && ownsAccount(repId, accounts[1]), 'ownership matches the rep email exactly, ignoring case and spaces');
check(!ownsAccount(repId, accounts[2]) && !ownsAccount(repId, accounts[3]) && !ownsAccount(repId, accounts[4]), 'another rep, null and empty assignments are not owned');
check(!ownsAccount(repId, accounts[5]), 'a Bond account is never owned, even with a matching rep');
check(!ownsAccount(repId, accounts[6]) && !ownsAccount(repId, accounts[7]), 'no prefix or substring matching');
check(ownsAccount(repId, accounts[8]), 'a future assigned_employee_id match is honoured');
check(ownsAccount({ email: null, userId: null, repLabel: 'Sam Rep' }, acct('l1', ' sam rep ')), 'a rep label matches exactly');
check(!ownsAccount({ email: null, userId: null }, acct('l2', null)), 'an identity with nothing matches nothing');
check(filterAccountsForViewer(rep, repId, accounts).map((a) => a.id).join() === 'a1,a2,a9', 'a salesperson list is own accounts only');
const adminAccess = resolvePortalAccess(ID('gary@cedargrowthco.com'));
check(filterAccountsForViewer(adminAccess, repId, accounts).length === 8 && filterAccountsForViewer(adminAccess, repId, accounts).every((a) => a.brand === 'cedargrowth'), 'admin sees all CedarGrowth accounts and never Bond');
check(filterAccountsForViewer(mgr, repId, accounts).length === 8, 'sales manager sees all CedarGrowth accounts');
check(filterAccountsForViewer(resolvePortalAccess(ID('ben@cedargrowthco.com')), repId, accounts).length === 0 && filterAccountsForViewer(NO_ACCESS, repId, accounts).length === 0, 'purchasing and no-access viewers get no accounts');
check(canOpenAccount(rep, repId, accounts[0]) && !canOpenAccount(rep, repId, accounts[2]) && !canOpenAccount(rep, repId, accounts[5]) && canOpenAccount(adminAccess, repId, accounts[2]) && !canOpenAccount(adminAccess, repId, accounts[5]), 'canOpenAccount guards a read by id');
const tasks = [
  { brand: 'cedargrowth', ownerActor: 'U-1', accountId: 'a3' },
  { brand: 'cedargrowth', ownerActor: 'rep@example.test', accountId: null },
  { brand: 'cedargrowth', ownerActor: 'someone-else', accountId: 'a1' },
  { brand: 'cedargrowth', ownerActor: 'someone-else', accountId: 'a3' },
  { brand: 'cedargrowth', ownerActor: null, accountId: null },
  { brand: 'bond', ownerActor: 'U-1', accountId: null },
];
const ownedIds = new Set(['a1', 'a2', 'a9']);
check(filterTasksForViewer(rep, repId, tasks, ownedIds).length === 3, 'a salesperson sees tasks they own or that sit on their accounts, never Bond or others');
check(ownsTask(repId, tasks[0]) && !ownsTask(repId, tasks[3], ownedIds) && !ownsTask(repId, tasks[5]), 'ownsTask is exact and brand scoped');
check(filterTasksForViewer(adminAccess, repId, tasks, ownedIds).length === 5, 'admin sees all CedarGrowth tasks');

// ---- target scaffolding
check(TARGET_METRICS.length === 0, 'no metric is invented: the registry ships empty until the wish list arrives');
const metrics = [{ id: 'new-accounts', label: 'New accounts', unit: 'count' as const }];
const goodTarget = { employeeEmail: 'Rep@Example.test', metricId: 'new-accounts', period: 'month' as const, periodStart: '2026-12-01', targetValue: 4 };
check(validateTarget(adminAccess, goodTarget, metrics).ok === true, 'admin can set a per-rep target');
check(validateTarget(mgr, goodTarget, metrics).ok === true, 'sales manager can set a per-rep target');
check(validateTarget(rep, goodTarget, metrics).ok === false, 'a salesperson cannot set a target');
check(validateTarget(adminAccess, goodTarget).ok === false, 'with the empty shipped registry no target validates');
check(validateTarget(adminAccess, { ...goodTarget, employeeEmail: undefined }, metrics).ok === false, 'a target needs one rep, not the company');
check(validateTarget(adminAccess, { ...goodTarget, periodStart: '2026-12-02' }, metrics).ok === false, 'period start must be the first day');
check(validateTarget(adminAccess, { ...goodTarget, targetValue: -1 }, metrics).ok === false && validateTarget(adminAccess, { ...goodTarget, targetValue: 1.5 }, metrics).ok === false, 'target must be a whole number, zero or more');
check(validateTarget(adminAccess, { ...goodTarget, metricId: 'nope' }, metrics).ok === false, 'unknown metric is rejected');
const okTarget = validateTarget(adminAccess, goodTarget, metrics);
check(okTarget.ok && okTarget.target.employeeEmail === 'rep@example.test' && okTarget.target.setBy === 'gary@cedargrowthco.com', 'a valid target is normalized and records who set it');
check(periodStartIsValid('week', '2026-11-30') && !periodStartIsValid('week', '2026-12-01') && periodStartIsValid('quarter', '2026-10-01') && !periodStartIsValid('quarter', '2026-11-01') && periodStartIsValid('year', '2027-01-01') && !periodStartIsValid('month', '2026-02-30'), 'period starts are validated per period');
check(periodEnd('month', '2026-12-01') === '2027-01-01' && periodEnd('quarter', '2026-10-01') === '2027-01-01' && periodEnd('week', '2026-11-30') === '2026-12-07' && periodEnd('month', '2026-12-05') === null, 'period end is exclusive and invalid starts give null');
check(attainment(10, null).state === 'unknown' && attainment(null, 5).state === 'unknown', 'a missing actual or target is unknown, never zero');
const att = attainment(10, 5);
check(att.state === 'ok' && att.percent === 50 && attainment(0, 5).state === 'ok' && (attainment(0, 5) as { percent: number | null }).percent === null, 'attainment computes a percent and avoids divide by zero');
check(pacedTarget('month', '2026-12-01', 31, '2026-12-10') === 10 && pacedTarget('month', '2026-12-01', 31, '2027-01-01') === null && pacedTarget('month', '2026-12-02', 31, '2026-12-10') === null, 'pacing is even across the period and null outside it');

// ---- Sales portal shell renders honestly
check(!existsSync(new URL('../src/lib/portals/sections.ts', import.meta.url)) && !existsSync(new URL('../src/components/portals/PortalHome.tsx', import.meta.url)), 'the unused SALES_SECTIONS placeholder list and PortalHome are removed (the Sales portal is the live workspace)');
const frame = renderToStaticMarkup(createElement(PortalFrame, { portal: 'sales', access: merged, title: 'Sales' }, createElement('p', null, 'body')));
check(frame.includes('CedarGrowth Sales') && frame.includes('href="/sales"') && frame.includes('href="/admin"'), 'the frame links to the built portals the person holds');
const repFrame = renderToStaticMarkup(createElement(PortalFrame, { portal: 'sales', access: rep, title: 'Sales' }, createElement('p', null, 'body')));
check(repFrame.includes('href="/sales"') && !repFrame.includes('href="/purchasing"') && !repFrame.includes('href="/admin"'), 'a rep sees only the Sales link, never Purchasing or Admin');
check(!/bond/i.test(frame), 'no Bond branding or text in the portal frame');
const shell = src('src/components/portals/shell.ts');
check(shell.includes('xl:max-w-none') && shell.includes('xl:px-portal-margin') && shell.includes('max-w-editorial'), 'the portal shell keeps the 720px column below xl and uses the full page from 1280px');
check(frame.includes('xl:max-w-none') && frame.includes('xl:px-portal-margin'), 'the live frame uses the shared full-width shell');
const frameSrc = src('src/components/portals/PortalFrame.tsx');
check(frameSrc.includes('PORTAL_HEADER_SHELL') && frameSrc.includes('PORTAL_MAIN_SHELL') && !/className=.*max-w-editorial/.test(frameSrc), 'PortalFrame no longer hard-caps the page at the editorial width');
check(!frame.includes('<main') && src('src/components/shell/Shell.tsx').includes('<main id="content"'), 'the portal frame is not a second main; the skip link still targets the shell main');


// ---- source guards (cheap structural checks that the gates cannot be dropped)
const page = src('src/app/sales/page.tsx');
check(page.includes("requirePortal('sales')") && page.includes('force-dynamic'), '/sales page calls the portal gate and is dynamic');
const gate = src('src/lib/portals/gate.ts');
check(gate.includes('isPortalsEnabled()') && gate.includes('notFound()') && gate.includes('isBuiltPortal'), 'the gate 404s when the flag is off or the portal is not built');
const signin = src('src/app/api/sales/signin/route.ts');
check(/isPortalsEnabled\(\)\s*\?/.test(signin) && signin.includes('builtPortals(portalAccess)'), 'sign-in only changes behavior when the flag is on, and only for built portals');
const mw = src('src/middleware.ts');
check(mw.includes("matcher: ['/sales', '/admin', '/purchasing', '/marketing', '/admin/kelvin'") && mw.includes("pathname === '/admin/crm'") && !mw.includes("'/purchasing/:path*'") && !mw.includes("'/marketing/:path*'") && !mw.includes("'/admin/:path*'"), 'middleware matcher adds /sales, /admin, /purchasing and /marketing exactly and keeps the CRM and KELVIN gates');
check(!/supabase|createClient|\.from\('|\.insert\(|\.upsert\(|\.rpc\(/i.test(['access', 'ownership', 'targets', 'model'].map((f) => code(`src/lib/portals/${f}.ts`)).join('\n')), 'pure portal modules contain no database calls');
check(!/fetch\(|gmail|calendar|googleapis|resend/i.test(['access', 'ownership', 'targets', 'model', 'session', 'gate', 'signinRate'].map((f) => code(`src/lib/portals/${f}.ts`)).join('\n')), 'no Gmail, Calendar, email or network code in the portal modules');

if (failed > 0) {
  console.error(`${failed} portal self-test(s) failed.`);
  process.exit(1);
}
console.log('All portal self-tests passed.');
