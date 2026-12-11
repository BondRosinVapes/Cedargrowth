// Marketing portal, slice M1: access matrix, target search and home over
// existing CRM data, the two writes (a store contact and a marketing note),
// no-dollar-figure and forbidden-signal checks.
// Run: node --experimental-strip-types --import ./scripts/crm-ts-loader.mjs scripts/marketing-selftest.ts
// Synthetic rows only. No database, no network, no secrets.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { builtPortals, canOpenPortal, canUseMarketing, accountScopeFor, canSetTargets, landingFor, postSignInPath, resolvePortalAccess, type PortalAccess, type PortalIdentity } from '../src/lib/portals/access.ts';
import { ADMIN_EMAILS, DEFAULT_PORTAL_CONFIG, MARKETING_COORDINATOR_EMAILS, PURCHASING_EMAILS, SALES_MANAGER_EMAILS, isPortalPath } from '../src/lib/portals/model.ts';
import { handleAccount, handleHome, handleNotes, handleTargets, handleWrite, type MarketingCtx } from '../src/lib/marketing/handlers.ts';
import { DEFAULT_TARGET_QUERY, MAX_RESULTS, bannedWording, buildFacets, buildHome, buildTargetRows, filterTargets, parseTargetQuery, type TargetAccount } from '../src/lib/marketing/model.ts';
import { mapTarget, type MarketingNote, type MarketingStore } from '../src/lib/marketing/store.ts';
import { CHECKLISTS } from '../src/lib/marketing/checklists.ts';
import type { CrmStore } from '../src/lib/crm/store.ts';
import type { SalesStore } from '../src/lib/sales/store.ts';
import type { StoreMetrics } from '../src/lib/sales/market.ts';
import { PortalFrame } from '../src/components/portals/PortalFrame.tsx';
import { MarketingWorkspace } from '../src/components/marketing/MarketingWorkspace.tsx';

let failed = 0;
function check(cond: unknown, msg: string) {
  if (cond) console.log(`ok: ${msg}`);
  else {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  }
}
const src = (p: string) => readFileSync(join(import.meta.dirname, '..', p), 'utf8');
const code = (p: string) => src(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '');

// ---------------------------------------------------------------- access
const ID = (email: string | null, extra: Partial<PortalIdentity> = {}): PortalIdentity => ({ email, emailConfirmed: true, userId: null, memberships: [], ...extra });
const COORD = 'coordinator@cedargrowthco.com';
// Tests inject a fixture address; the shipped list is checked separately.
const withCoordinator = { ...DEFAULT_PORTAL_CONFIG, marketingEmails: [COORD] };
const REP_MEMBER = { brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null };

check(MARKETING_COORDINATOR_EMAILS.slice().sort().join() === 'robyn@cedargrowthco.com,torrie@cedargrowthco.com', 'Marketing allowlist is Robyn and Torrie (Gary, Dec 10 2026)');
check(DEFAULT_PORTAL_CONFIG.marketingEmails === MARKETING_COORDINATOR_EMAILS, 'the default config reads the one coordinator list (adding her is a one-line change)');
check(!resolvePortalAccess(ID(COORD)).portals.includes('marketing'), 'with the shipped list, the fixture coordinator address gets nothing');
for (const email of ['robyn@cedargrowthco.com', 'Torrie@CedarGrowthCo.com']) {
  const a = resolvePortalAccess(ID(email));
  check(a.portals.join() === 'marketing' && !a.isAdmin && !canOpenPortal(a, 'sales') && landingFor(a) === '/marketing', `${email.toLowerCase()} opens Marketing only and lands there`);
}
check(!resolvePortalAccess(ID('torrie@dedargrowthco.com')).portals.length, 'the misspelled dedargrowthco.com address gets nothing');

const admins = ADMIN_EMAILS.map((e) => resolvePortalAccess(ID(e)));
for (const a of admins) {
  check(canUseMarketing(a) && builtPortals(a).includes('marketing') && a.isAdmin, `${a.email}: an admin opens Marketing`);
  check(landingFor(a) === '/admin', `${a.email}: admins still land on /admin`);
}
const coordinator = resolvePortalAccess(ID(COORD), withCoordinator);
check(coordinator.portals.join() === 'marketing' && coordinator.roles.join() === 'marketing' && !coordinator.isAdmin, 'a named coordinator holds Marketing only, not Admin');
check(!canOpenPortal(coordinator, 'sales') && !canOpenPortal(coordinator, 'admin') && !canOpenPortal(coordinator, 'purchasing'), 'the coordinator cannot open Sales, Admin or Purchasing');
check(landingFor(coordinator) === '/marketing' && postSignInPath(coordinator, '/admin/crm', '/admin/crm') === '/marketing', 'the coordinator lands on /marketing after sign-in');
check(accountScopeFor(coordinator) === 'none' && !canSetTargets(coordinator), 'the coordinator has no Sales scope and cannot set targets, wave or priority');
check(!resolvePortalAccess({ ...ID(COORD), emailConfirmed: false }, withCoordinator).portals.length, 'an unconfirmed coordinator address gets nothing');
for (const bad of ['coordinator+x@cedargrowthco.com', 'coordinator@cedargrowthco.com.evil.example', 'xcoordinator@cedargrowthco.com', 'coordinator@bondrosinvapes.com']) {
  check(!resolvePortalAccess(ID(bad), withCoordinator).portals.includes('marketing'), `lookalike ${bad} gets no Marketing`);
}
const nick = resolvePortalAccess(ID('nick@cedargrowthco.com'));
const rep = resolvePortalAccess(ID('rep1@cedargrowthco.com', { userId: 'u-rep1', memberships: [REP_MEMBER] }));
const buyers = PURCHASING_EMAILS.map((e) => resolvePortalAccess(ID(e)));
const crmAdmin = resolvePortalAccess(ID('crm@cedargrowthco.com', { userId: 'u-c', memberships: [{ brand: 'cedargrowth', deskRole: 'administrator', revokedAt: null }] }));
const nobody = resolvePortalAccess(ID('someone@example.test'));
check(SALES_MANAGER_EMAILS.includes('nick@cedargrowthco.com') && !canUseMarketing(nick) && !builtPortals(nick).includes('marketing'), 'Nick (sales manager) gets no Marketing page or link');
check(!canUseMarketing(rep) && !builtPortals(rep).includes('marketing'), 'a salesperson gets no Marketing page or link');
check(buyers.every((b) => !canUseMarketing(b) && !builtPortals(b).includes('marketing')), 'Purchasing users get no Marketing page or link');
check(!canUseMarketing(crmAdmin) && !canUseMarketing(nobody), 'a CRM administrator membership or an unknown address does not open Marketing');
check(isPortalPath('/marketing') && !isPortalPath('/marketing/x'), '/marketing is a portal path (cache headers only); no sub-paths');

// ---------------------------------------------------------------- fixtures
const A = (n: number) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const NOTE_M = 'ffffffff-0000-4000-8000-000000000001';
const LICENSE_1 = 'OCM-AUP-23-000001';
const accounts: TargetAccount[] = [
  { id: A(1), displayName: 'Albany Leaf', city: 'Albany', county: 'Albany', status: 'prospect', licenseRef: LICENSE_1, assignedRep: 'rep1@cedargrowthco.com', accountStage: 'target', wave: 1, priority: 'A', lastTouchAt: null },
  { id: A(2), displayName: 'Buffalo Green', city: 'Buffalo', county: 'Erie', status: 'active', licenseRef: 'OCM-AUP-23-000002', assignedRep: 'rep2@cedargrowthco.com', accountStage: 'active_account', wave: 1, priority: 'B', lastTouchAt: '2026-12-01T10:00:00Z' },
  { id: A(3), displayName: 'Albany Corner Shop', city: 'Albany', county: 'Albany', status: 'prospect', licenseRef: null, assignedRep: null, accountStage: null, wave: 2, priority: 'C', lastTouchAt: null },
  { id: A(4), displayName: 'Rochester Roots', city: 'Rochester', county: 'Monroe', status: 'paused', licenseRef: 'OCM-AUP-23-000004', assignedRep: 'rep1@cedargrowthco.com', accountStage: 'pitched', wave: null, priority: null, lastTouchAt: '2026-09-01T10:00:00Z' },
  { id: A(5), displayName: 'Syracuse Supply', city: 'Syracuse', county: 'Onondaga', status: 'prospect', licenseRef: 'OCM-AUP-23-000005', assignedRep: null, accountStage: 'target', wave: 1, priority: 'A', lastTouchAt: null },
];
const metric = (license: string, name: string, extra: Partial<StoreMetrics> = {}): StoreMetrics => ({
  license, storeName: name, periodEndMonth: '2026-10', lookbackMonths: 12, storesInState: 400, totalLookbackK: 76543, totalRank: 3,
  vapeLookbackK: 87654, vapeRank: 5, vapeLastMonthK: 4321, vapeLast3K: 12345, vapePrior3K: 11111, vapeSharePct: 65.4321,
  rosinLookbackK: 98765, rosinRank: 7, rosinLastMonthK: 8123, rosinLast3K: 24680, rosinPrior3K: 13579, ...extra,
});
const metrics: StoreMetrics[] = [metric(LICENSE_1, 'Albany Leaf'), metric('OCM-AUP-23-000005', 'Syracuse Supply', { rosinLookbackK: 45678, rosinRank: 22 })];
const FIGURES = ['98765', '87654', '76543', '65.4321', '4321', '12345', '11111', '8123', '24680', '13579', '45678'];

type Call = { method: string; args: unknown[] };
const NOTE_MARKETING = { id: NOTE_M, brand: 'cedargrowth', accountId: A(1), body: 'Marketing: Host a store visit in January', actor: 'gary@cedargrowthco.com', createdAt: '2026-12-02T15:00:00Z' };
const NOTE_SALES = { id: 'ffffffff-0000-4000-8000-000000000002', brand: 'cedargrowth', accountId: A(1), body: 'Buyer wants net 30, price is a sticking point', actor: 'rep1@cedargrowthco.com', createdAt: '2026-12-01T15:00:00Z' };
function fakes() {
  const crmCalls: Call[] = [];
  const ALLOWED = new Set(['listContacts', 'listNotes', 'createContact', 'createNote']);
  const ok = <T,>(value: T) => Promise.resolve({ state: 'ok' as const, value });
  const impl: Record<string, (...args: unknown[]) => unknown> = {
    listContacts: (_b, id) => ok([
      { id: 'c1', brand: 'cedargrowth', accountId: id, name: 'Buyer One', title: 'Buyer', email: 'buyer1@example.test', phone: '555-0101', preference: 'unspecified' },
      { id: 'c2', brand: 'cedargrowth', accountId: id, name: 'Quiet One', title: null, email: 'quiet@example.test', phone: '555-0102', preference: 'do_not_contact' },
      { id: 'c3', brand: 'bond', accountId: id, name: 'Bond Person', title: null, email: null, phone: null, preference: 'unspecified' },
    ]),
    listNotes: (_b, id) => ok([NOTE_MARKETING, NOTE_SALES].filter((n) => n.accountId === id)),
    createContact: () => ok({ id: 'new-contact' }),
    createNote: () => ok({ id: 'new-note' }),
  };
  const crm = new Proxy({}, {
    get: (_t, prop: string) => (...args: unknown[]) => {
      crmCalls.push({ method: prop, args });
      if (!ALLOWED.has(prop)) throw new Error(`Marketing called the forbidden CRM method ${prop}`);
      return impl[prop](...args);
    },
  }) as unknown as CrmStore;
  const salesCalls: string[] = [];
  const sales = new Proxy({}, {
    get: (_t, prop: string) => async () => {
      salesCalls.push(prop);
      if (prop === 'latestMetrics') return { state: 'ok', value: metrics };
      if (prop === 'listAlerts') return { state: 'ok', value: [{ id: 'al1', accountId: A(2), accountLabel: 'Buffalo Green', workingRep: 'rep2@cedargrowthco.com', otherRep: 'rep1@cedargrowthco.com', reason: 'recent_touch_by_other', recipients: [], delivery: 'queued_email_not_configured', detectedOn: '2026-12-02', createdAt: '2026-12-02T10:00:00Z' }] };
      throw new Error(`Marketing called the forbidden Sales method ${prop}`);
    },
  }) as unknown as SalesStore;
  const notes: MarketingNote[] = [{ id: NOTE_M, accountId: A(1), body: NOTE_MARKETING.body, actor: NOTE_MARKETING.actor, createdAt: NOTE_MARKETING.createdAt }, { id: 'orphan', accountId: 'bbbbbbbb-0000-4000-8000-000000000001', body: 'Marketing: Bond store note', actor: 'x@cedargrowthco.com', createdAt: '2026-12-02T15:00:00Z' }];
  const mkt: MarketingStore = {
    listTargets: () => Promise.resolve({ state: 'ok', value: accounts }),
    listMarketingNotes: () => Promise.resolve({ state: 'ok', value: notes }),
  };
  return { crm, crmCalls, sales, salesCalls, mkt };
}

const ORIGIN = 'https://cedargrowth.vercel.app';
function req(method: string, path: string, body?: unknown, headers: Record<string, string> = { 'x-cedargrowth-portal': '1', origin: ORIGIN }): Request {
  return new Request(`${ORIGIN}${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
}
function ctx(access: PortalAccess, request: Request, f = fakes(), enabled = true): MarketingCtx & { f: ReturnType<typeof fakes> } {
  return { enabled, access, identity: { email: access.email, userId: access.userId }, request, store: f.sales, crm: f.crm, mkt: f.mkt, today: '2026-12-03', env: {}, f } as MarketingCtx & { f: ReturnType<typeof fakes> };
}
const get = (access: PortalAccess, path: string, enabled = true) => ctx(access, req('GET', path), fakes(), enabled);
const rowsOf = (r: { body: Record<string, unknown> }) => (r.body.rows ?? []) as Record<string, unknown>[];

// ------------------------------------------------- access through the API
const READS: [string, (c: MarketingCtx) => Promise<{ status: number; body: Record<string, unknown> }>, string][] = [
  ['home', handleHome, '/api/marketing/home'],
  ['targets', handleTargets, '/api/marketing/targets'],
  ['account', handleAccount, `/api/marketing/account?id=${A(1)}`],
  ['notes', handleNotes, '/api/marketing/notes'],
];
for (const [name, handler, path] of READS) {
  for (const a of [...admins, coordinator]) check((await handler(get(a, path))).status === 200, `${name}: ${a.email} reads`);
  check((await handler(get(admins[0], path, false))).status === 404, `${name}: flag off is 404`);
  for (const [who, a] of [['Nick', nick], ['a rep', rep], ['Purchasing', buyers[0]], ['a CRM administrator', crmAdmin], ['an unknown user', nobody]] as const) {
    const res = await handler(get(a, path));
    check(res.status === 404 && JSON.stringify(res.body) === '{"ok":false,"reason":"Not found"}', `${name}: ${who} gets 404 and learns nothing`);
  }
}
{
  const c = ctx(admins[0], req('POST', '/api/marketing/account', { action: 'add_note', accountId: A(1), text: 'Hello' }));
  for (const [who, a] of [['Nick', nick], ['a rep', rep], ['Purchasing', buyers[0]]] as const) {
    const w = ctx(a, req('POST', '/api/marketing/account', { action: 'add_note', accountId: A(1), text: 'Hello' }));
    check((await handleWrite(w)).status === 404 && w.f.crmCalls.length === 0, `write: ${who} gets 404 and nothing is written`);
  }
  check(c.enabled === true, 'fixture sanity');
}

// ------------------------------------------------------------ target search
{
  const res = await handleTargets(get(coordinator, '/api/marketing/targets'));
  const rows = rowsOf(res);
  check(res.status === 200 && res.body.total === 5 && rows.length === 5, 'search: every CedarGrowth account is searchable by the coordinator');
  const fields = ['displayName', 'city', 'license', 'wave', 'priority', 'statusLabel', 'assignedRep', 'tier', 'rosinRank', 'why', 'stageLabel'];
  check(fields.every((f) => f in rows[0]), 'search: rows carry name, town, license, wave, priority, status, stage, assigned rep and rank');
  check(rows[0].displayName === 'Albany Leaf' && rows[1].displayName === 'Syracuse Supply', 'search: priority A first, then market tier, then name');
  check(rows[0].rosinRank === 7 && rows[0].tier === 1 && typeof rows[0].why === 'string', 'search: rank, tier and the short reason come from the published market data');
  check(rows.find((r) => r.id === A(3))?.rosinRank === null && rows.find((r) => r.id === A(3))?.why === 'No reviewed market data yet.', 'search: a store with no market data says so, never invents a rank');

  // No Hoodie dollar figures anywhere in any read.
  for (const [name, handler, path] of READS) {
    const json = JSON.stringify((await handler(get(coordinator, path))).body);
    check(FIGURES.every((f) => !json.includes(f)), `no dollar figures: ${name} response carries none of the market figures`);
    check(!/\$|lookback|rosinK|vapeK|Last3|Prior3|SharePct|forecast|revenue|price|score|totalRank/i.test(json), `no dollar figures: ${name} response has no figure-like keys or dollar signs`);
  }
  const adminJson = JSON.stringify((await handleTargets(get(admins[0], '/api/marketing/targets'))).body);
  check(FIGURES.every((f) => !adminJson.includes(f)), 'no dollar figures: an admin sees none on this screen either');

  const by = async (qs: string) => rowsOf(await handleTargets(get(coordinator, `/api/marketing/targets?${qs}`))).map((r) => r.displayName);
  check((await by('city=albany')).join() === 'Albany Leaf,Albany Corner Shop', 'filter: town is case-insensitive and exact');
  check((await by('county=Erie')).join() === 'Buffalo Green', 'filter: county');
  check((await by('wave=1')).join() === 'Albany Leaf,Syracuse Supply,Buffalo Green', 'filter: wave 1');
  check((await by('wave=none')).join() === 'Rochester Roots', 'filter: no wave');
  check((await by('priority=A')).join() === 'Albany Leaf,Syracuse Supply', 'filter: priority A');
  check((await by('priority=none')).join() === 'Rochester Roots', 'filter: priority not set');
  check((await by('status=paused')).join() === 'Rochester Roots', 'filter: status');
  check((await by('stage=target')).join() === 'Albany Leaf,Syracuse Supply', 'filter: account stage');
  check((await by('stage=none')).join() === 'Albany Corner Shop', 'filter: account stage not set');
  check((await by('rep=rep1@cedargrowthco.com')).join() === 'Albany Leaf,Rochester Roots', 'filter: assigned rep');
  check((await by('rep=unassigned')).join() === 'Syracuse Supply,Albany Corner Shop', 'filter: no rep assigned');
  check((await by('q=albany')).join() === 'Albany Leaf,Albany Corner Shop', 'search: by name');
  check((await by('q=ocm-aup-23-000004')).join() === 'Rochester Roots', 'search: an exact license number is a direct match, any case');
  check((await by('q=OCM-AUP-23-0000')).length === 0, 'search: a partial license never matches (license first, exact only)');
  check((await by('wave=1&priority=A&city=Albany')).join() === 'Albany Leaf', 'filter: filters combine');
  check((await by("q=%27%20or%201=1--")).length === 0, 'search: odd characters are plain text, no matches');
  const lim = await handleTargets(get(coordinator, '/api/marketing/targets?limit=2'));
  check(lim.body.shown === 2 && lim.body.matched === 5 && rowsOf(lim).length === 2, 'search: the limit is honoured and the match count is still honest');
  check(parseTargetQuery(new URL(`${ORIGIN}/x?limit=99999`).searchParams).limit === MAX_RESULTS, 'search: the limit is capped');
  const q = parseTargetQuery(new URL(`${ORIGIN}/x?wave=9&priority=Z&status=weird&stage=nope&rep=not-an-email&q=${'a'.repeat(300)}`).searchParams);
  check(q.wave === 'all' && q.priority === 'all' && q.status === 'all' && q.stage === 'all' && q.rep === 'all' && q.q.length === 80, 'search: unknown filter values fall back to "any"; free text is cut to 80');
  check(JSON.stringify(parseTargetQuery(new URLSearchParams())) === JSON.stringify(DEFAULT_TARGET_QUERY), 'search: no parameters means no filters');

  const facets = buildFacets(buildTargetRows(accounts, metrics, new Set(), '2026-12-03'));
  check(facets.cities.join() === 'Albany,Buffalo,Rochester,Syracuse' && facets.reps.join() === 'rep1@cedargrowthco.com,rep2@cedargrowthco.com', 'facets: distinct towns and reps for the pickers');

  // Already in contact
  const inContact = Object.fromEntries(rows.map((r) => [r.displayName, r.inContact]));
  check(inContact['Buffalo Green'] === 'two_reps' && inContact['Albany Leaf'] === null && inContact['Rochester Roots'] === null, 'already in contact: an open two-rep alert is flagged; an old touch (September) is not');
  const recent = buildTargetRows([{ ...accounts[2], lastTouchAt: '2026-11-20T00:00:00Z' }], [], new Set(), '2026-12-03')[0];
  check(recent.inContact === 'recent_touch', 'already in contact: a rep touch in the last 30 days is flagged');
  check(!JSON.stringify(rows).includes('otherRep') && !JSON.stringify(rows).includes('workingRep'), 'already in contact: the alert pair is not exposed, only a flag');

  // Bond rows never exist here
  check(mapTarget({ id: A(1), brand: 'bond', status: 'active', display_name: 'Bond Store' }) === null, 'Bond: a Bond row is dropped by the account reader');
  check(mapTarget({ id: A(1), brand: 'cedargrowth', status: 'weird', display_name: 'X' }) === null, 'accounts with an unknown status are dropped, not shown wrong');
}

// ------------------------------------------------------------------- home
{
  const res = await handleHome(get(coordinator, '/api/marketing/home'));
  const home = res.body.home as ReturnType<typeof buildHome>;
  check(res.status === 200 && home.total === 5 && home.withLicense === 4 && home.unassigned === 2, 'home: totals, licenses on file and unassigned stores');
  check(home.byWave.w1 === 3 && home.byWave.w2 === 1 && home.byWave.none === 1 && home.byPriority.A === 2 && home.byPriority.none === 1, 'home: counts by wave and priority');
  check(home.byStatus.prospect === 3 && home.byStatus.active === 1 && home.byStatus.paused === 1, 'home: counts by status');
  check(home.possibleTargets.total === 2 && home.possibleTargets.top.map((t) => t.displayName).join() === 'Albany Leaf,Syracuse Supply' && home.possibleTargets.towns.map((t) => t.city).join() === 'Albany,Syracuse', 'home: possible targets are Wave 1 or priority A stores nobody has started on, grouped by town');
  check((res.body.schedule as { configured: boolean }).configured === false && /next slice/i.test(String((res.body.schedule as { reason: string }).reason)), 'home: the schedule says plainly that events arrive in a later slice');
  check(res.body.marketReviewed === true, 'home: reports whether market ranking is published');
  const none = buildTargetRows(accounts, [], new Set(), '2026-12-03');
  check(none.every((r) => r.tier === null && r.rosinRank === null && r.trend === null), 'no published market data: no tier, rank or trend is invented');
  check(buildHome([]).total === 0 && buildHome([]).possibleTargets.top.length === 0, 'home: an empty book is an honest zero');
}

// ---------------------------------------------------------- account detail
{
  const res = await handleAccount(get(coordinator, `/api/marketing/account?id=${A(1)}`));
  const contacts = res.body.contacts as Record<string, unknown>[];
  const notes = res.body.notes as Record<string, unknown>[];
  check(res.status === 200 && contacts.length === 2 && contacts.every((c) => c.name !== 'Bond Person'), 'account: contacts, no Bond contact');
  check(contacts.find((c) => c.name === 'Quiet One')?.email === null && contacts.find((c) => c.name === 'Quiet One')?.phone === null, 'account: a do-not-contact person shows no email or phone');
  check(notes.length === 1 && notes[0].body === 'Host a store visit in January', 'account: only marketing notes show, with the marker removed');
  check(!JSON.stringify(res.body).includes('net 30'), 'account: Sales notes (deal talk) are never shown to Marketing');
  check((await handleAccount(get(coordinator, '/api/marketing/account?id=not-a-uuid'))).status === 404 && (await handleAccount(get(coordinator, `/api/marketing/account?id=${A(9)}`))).status === 404, 'account: a bad or unknown id is 404');
  const n = await handleNotes(get(coordinator, '/api/marketing/notes'));
  check(n.status === 200 && rowsOf(n).length === 1 && rowsOf(n)[0].accountName === 'Albany Leaf', 'notes: recent marketing notes with the store name; a note on an unknown store is left out');
}

// ----------------------------------------------------------------- writes
{
  const w = (body: unknown, headers?: Record<string, string>, access = coordinator) => ctx(access, req('POST', '/api/marketing/account', body, headers));
  const note = w({ action: 'add_note', accountId: A(1), text: 'Plan a store visit for January' });
  const r1 = await handleWrite(note);
  const created = note.f.crmCalls.find((c) => c.method === 'createNote');
  check(r1.status === 201 && created && created.args[0] === 'cedargrowth' && (created.args[2] as { body: string }).body === 'Marketing: Plan a store visit for January' && (created.args[2] as { accountId: string }).accountId === A(1), 'add note: written through the existing note function, CedarGrowth, with the Marketing marker');
  check(note.f.crmCalls.every((c) => ['listContacts', 'listNotes', 'createContact', 'createNote'].includes(c.method)), 'add note: no other CRM function was touched');

  const contact = w({ action: 'add_contact', accountId: A(1), name: 'New Buyer', title: 'Manager', email: 'New@Example.test', phone: '555-0199', assignedRep: 'me@cedargrowthco.com', wave: 3, priority: 'A', stage: 'first_order', preference: 'store_only', notes: 'x' });
  const r2 = await handleWrite(contact);
  const made = contact.f.crmCalls.find((c) => c.method === 'createContact');
  const input = made?.args[2] as Record<string, unknown>;
  check(r2.status === 201 && input.name === 'New Buyer' && input.email === 'new@example.test' && input.accountId === A(1), 'add contact: saved through the existing contact function');
  check(!('assignedRep' in input) && !('wave' in input) && !('priority' in input) && !('stage' in input) && !('preference' in input) && !('notes' in input), 'add contact: assigned rep, wave, priority, stage, preference and notes in the request are ignored');
  check(contact.f.crmCalls.every((c) => ['listContacts', 'listNotes', 'createContact', 'createNote'].includes(c.method)) && contact.f.salesCalls.every((m) => ['latestMetrics', 'listAlerts'].includes(m)), 'add contact: no account, deal, task or priority function was touched');

  for (const action of ['set_priority', 'set_wave', 'assign_rep', 'update_account', 'move_deal', 'add_deal', 'add_task', 'complete_task', 'add_prospect', 'add_sample', 'log_samples', 'update']) {
    const c = w({ action, accountId: A(1), assignedRep: 'x@cedargrowthco.com', wave: 1, priority: 'A' });
    const r = await handleWrite(c);
    check(r.status === 400 && c.f.crmCalls.length === 0 && c.f.salesCalls.length === 0, `write: action "${action}" is refused and nothing is touched`);
  }
  const bondish = w({ action: 'add_note', accountId: 'bbbbbbbb-0000-4000-8000-000000000001', text: 'Hi' });
  check((await handleWrite(bondish)).status === 404 && bondish.f.crmCalls.length === 0, 'write: an account that is not a CedarGrowth account (a Bond id) is refused and nothing is written');
  check((await handleWrite(w({ action: 'add_note', accountId: 'nope', text: 'Hi' }))).status === 400, 'write: a bad account id is refused');
  check((await handleWrite(w({ action: 'add_note', accountId: A(1), text: '   ' }))).status === 400, 'write: an empty note is refused');
  check((await handleWrite(w({ action: 'add_contact', accountId: A(1), name: '' }))).status === 400 && (await handleWrite(w({ action: 'add_contact', accountId: A(1), name: 'X', email: 'not-an-email' }))).status === 400, 'write: a contact needs a name and a usable email');
  for (const text of ['Free samples for the staff', 'Offer a discount', 'Hand out coupons', 'a giveaway at the booth', 'use the promo code', 'samples at the visit']) {
    const c = w({ action: 'add_note', accountId: A(1), text });
    const r = await handleWrite(c);
    check(r.status === 400 && !c.f.crmCalls.some((x) => x.method === 'createNote'), `write: wording is refused and nothing is stored: "${text}"`);
  }
  check(bannedWording('Plan a showcase in Albany') === null && bannedWording('Call back Tuesday') === null, 'wording guard: ordinary planning notes pass');
  check((await handleWrite(w({ action: 'add_note', accountId: A(1), text: 'Hi' }, { 'x-cedargrowth-portal': '1', origin: 'https://evil.example' }))).status === 403, 'write: a cross-origin request is refused');
  check((await handleWrite(w({ action: 'add_note', accountId: A(1), text: 'Hi' }, { origin: ORIGIN }))).status === 403, 'write: a request without the portal header is refused');
  check((await handleWrite(w({ action: 'add_note', accountId: A(1), text: 'Hi' }, { 'x-cedargrowth-portal': '1', origin: ORIGIN, 'sec-fetch-site': 'cross-site' }))).status === 403, 'write: a cross-site request is refused');
  const big = await handleWrite(ctx(coordinator, new Request(`${ORIGIN}/api/marketing/account`, { method: 'POST', headers: { 'x-cedargrowth-portal': '1', origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'add_note', accountId: A(1), text: 'x'.repeat(30000) }) })));
  check(big.status === 413, 'write: an oversized request is refused');
  const admin = w({ action: 'add_note', accountId: A(1), text: 'Admin note' }, undefined, admins[0]);
  check((await handleWrite(admin)).status === 201, 'write: an admin can add a note too');
}

// ------------------------------------------------------------ source guards
const MARKETING_FILES = ['src/lib/marketing/handlers.ts', 'src/lib/marketing/model.ts', 'src/lib/marketing/store.ts', 'src/lib/marketing/shared.ts', 'src/lib/marketing/checklists.ts', 'src/components/marketing/MarketingWorkspace.tsx', 'src/app/marketing/page.tsx', 'src/app/api/marketing/home/route.ts', 'src/app/api/marketing/targets/route.ts', 'src/app/api/marketing/account/route.ts', 'src/app/api/marketing/notes/route.ts'];
const all = MARKETING_FILES.map((f) => code(f)).join('\n');
check(!/\b(createAccount|updateAccount|createOpportunity|updateOpportunity|setPriority|salesUpdate|createTask|updateTask|recordContactAttempt|publishSeed|confirmProvenance|stageSeed|resolveReview|ackAlert|updateContact)\b/.test(all), 'no write path to accounts, deals, tasks, priority, wave, imports or alerts exists in Marketing code');
check(!/\.(insert|update|upsert|delete)\(|\.rpc\(|assigned_rep\s*[:=]/.test(all), 'Marketing code has no direct database write and never sets assigned_rep');
check((all.match(/ctx\.crm\.create\w+/g) ?? []).sort().join() === 'ctx.crm.createContact,ctx.crm.createNote', 'the only writes are createContact and createNote');
check(!/\bbond\b|ziruzhhkkndgmdouithb/i.test(all.replaceAll('/marketing/bond-social', '').replaceAll('BOND Social Admin', '')), 'no Bond branding, rows or project reference in Marketing code');
check(!/#[0-9a-fA-F]{6}\b|font-family|\bNick\b/.test(all), 'CedarGrowth tokens only: no hex colors, no fonts, no Nick styling');
check(!/\b(sku|msrp|wholesale_price|pitch_?script|talk_?track)\b/i.test(all), 'no product SKUs, prices or talk tracks');
const copy = [...MARKETING_FILES.filter((f) => !f.endsWith('model.ts')).map((f) => code(f)), JSON.stringify(CHECKLISTS), renderToStaticMarkup(createElement(MarketingWorkspace))].join('\n');
check(!/\b(discount|discounts|coupon|coupons|giveaway|giveaways|free|samples?|promo(tion)? codes?)\b/i.test(copy), 'no discount, coupon, giveaway, free or sample wording in screens, checklists or messages');
check(!/\b(gmail|googleapis|resend|canix|nodemailer|sendgrid)\b|google.?calendar|hoodie.?mcp/i.test(all), 'no email, Gmail, Google Calendar, Canix or Hoodie MCP code');
check(!/process\.env/.test(all.replace(/process\.env\.\w+/g, '')) && !/fetch\(\s*['"`]https?:/.test(all), 'no outbound network call from Marketing code');
check(CHECKLISTS.length === 4 && CHECKLISTS.every((c) => c.items.length >= 4), 'four planning checklists, read only');

const migrations = readdirSync(join(import.meta.dirname, '..', 'supabase/migrations'));
// Marketing still adds no migration, and 0155 stays out of the repo. Later
// numbers (0156 Google, 0157 and 0158 Sales) are allowed. The check is that
// prefixes are unique and sort in numeric order, not that 0154 is the newest.
const migrationNumbers = migrations.flatMap((file) => {
  const match = file.match(/^(\d{4})_/);
  return match ? [match[1]] : [];
});
const sortedNumbers = [...migrationNumbers].sort();
check(
  !migrations.some((f) => /^0155|marketing|_mkt_/i.test(f))
  && migrations.includes('0154_crm_sales_targets.sql')
  && migrationNumbers.length === new Set(migrationNumbers).size
  && migrationNumbers.length === sortedNumbers.length
  && sortedNumbers.every((num, index) => index === 0 || sortedNumbers[index - 1] < num),
  'no Marketing migration was added: 0155 is not in the repo, numbers are unique and ordered, and 0154 is still present',
);
check(!existsSync(join(import.meta.dirname, 'crm-apply-0155.sql')), 'no apply script for a marketing migration');
check(!/crm_mkt_/.test(src('src/lib/marketing/store.ts') + src('src/lib/marketing/handlers.ts')), 'Marketing code does not reference the draft 0155 tables or functions');

// ----------------------------------------------------------------- screens
const frameFor = (a: PortalAccess) => renderToStaticMarkup(createElement(PortalFrame, { portal: 'marketing', access: a, title: 'Marketing' }, createElement('p', null, 'body')));
check(frameFor(admins[0]).includes('href="/marketing"') && frameFor(admins[0]).includes('href="/admin"') && frameFor(admins[0]).includes('href="/sales"'), 'an admin sees the Marketing link beside the other portals');
const cf = frameFor(coordinator);
check(cf.includes('CedarGrowth Marketing') && cf.includes('href="/marketing"') && !cf.includes('href="/sales"') && !cf.includes('href="/admin"') && !cf.includes('href="/purchasing"'), 'the coordinator sees only the Marketing link');
const rf = renderToStaticMarkup(createElement(PortalFrame, { portal: 'sales', access: rep, title: 'Sales' }, createElement('p', null, 'x')));
const nf = renderToStaticMarkup(createElement(PortalFrame, { portal: 'sales', access: nick, title: 'Sales' }, createElement('p', null, 'x')));
const pf = renderToStaticMarkup(createElement(PortalFrame, { portal: 'purchasing', access: buyers[0], title: 'Purchasing' }, createElement('p', null, 'x')));
check(!rf.includes('/marketing') && !nf.includes('/marketing') && !pf.includes('/marketing'), 'no Marketing link for a rep, Nick or Purchasing');
const ws = renderToStaticMarkup(createElement(MarketingWorkspace));
check(['Home', 'Target search', 'Notes', 'Checklists'].every((t) => ws.includes(t)), 'the workspace renders its four tabs');
const page = src('src/app/marketing/page.tsx');
check(page.includes("requirePortal('marketing')") && page.includes('force-dynamic') && page.includes('index: false'), '/marketing calls the portal gate, is dynamic and is not indexed');
const adminUi = src('src/components/admin/AdminDashboard.tsx');
check(adminUi.includes('href="/marketing"'), 'the Admin portals card links to Marketing');
const ui = src('src/components/marketing/MarketingWorkspace.tsx');
check(!ui.includes('rosinLookbackK') && !/lookback|forecast|revenue/i.test(ui), 'the screen never reads a market dollar field');

if (failed > 0) {
  console.error(`${failed} marketing self-test(s) failed.`);
  process.exit(1);
}
console.log('All marketing self-tests passed.');
