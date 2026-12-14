// F1: a rep's desk tabs and the field app load the rep's OWN accounts directly
// (by exact address, paged), not by filtering the 100 most recent accounts.
// Runs the real SupabaseCrmStore against a stand-in PostgREST client that has a
// server max-rows cap, so the paging is exercised for real.
// Run: node --experimental-strip-types --import ./scripts/crm-ts-loader.mjs scripts/sales-paging-selftest.ts
// Synthetic rows only. No database, no network.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { handleDeskRead, handleDeskWrite, type DeskCtx } from '../src/lib/sales/desk.ts';
import { resolvePortalAccess, type PortalAccess } from '../src/lib/portals/access.ts';
import { handleField, handleMedia, handleSample, handleVisit, type CrmContext } from '../src/lib/crm/handlers.ts';
import { SupabaseCrmStore, type CrmStore } from '../src/lib/crm/store.ts';
import type { SalesStore } from '../src/lib/sales/store.ts';
import { MAX_PAGES, chunk, exactRepMatch, pageAll, repPrefilterPattern } from '../src/lib/crm/paging.ts';
import { showingLabel } from '../src/lib/crm/limits.ts';
import { fakePostgrest } from './fake-postgrest.ts';

let failed = 0;
function check(cond: unknown, msg: string) {
  if (cond) console.log(`ok: ${msg}`);
  else {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  }
}
const src = (p: string) => readFileSync(join(import.meta.dirname, '..', p), 'utf8');
type Row = Record<string, unknown>;

// ---------------------------------------------------------------- pager (pure)
{
  const make = (total: number, serverCap: number, countReported = true) => {
    const calls: [number, number][] = [];
    const fetchPage = async (from: number, to: number) => {
      calls.push([from, to]);
      const n = Math.max(0, Math.min(to - from + 1, serverCap, total - from));
      return { rows: Array.from({ length: n }, (_, i) => from + i), count: countReported ? total : null, error: null };
    };
    return { calls, fetchPage };
  };
  const a = make(2500, 1000);
  const ra = await pageAll(a.fetchPage, 5000, 1000);
  check(ra.ok && ra.value.rows.length === 2500 && ra.value.total === 2500 && !ra.value.truncated && a.calls.length === 3, 'paging beyond 1000 rows: 2,500 rows come back over three requests');
  const b = make(2500, 137);
  const rb = await pageAll(b.fetchPage, 5000, 1000);
  check(rb.ok && rb.value.rows.length === 2500 && !rb.value.truncated && new Set(rb.value.rows).size === 2500, 'a server cap of 137 (lower than asked) is detected: the pager keeps going and loses nothing');
  check(b.calls.every(([from], i) => i === 0 || from === b.calls[i - 1][0] + 137), 'each next request starts where the rows it received ended');
  const c = make(2500, 137, false);
  const rc = await pageAll(c.fetchPage, 5000, 1000);
  check(rc.ok && rc.value.rows.length === 2500 && rc.value.total === 2500 && !rc.value.truncated, 'with no count from the server, an empty page is what ends the read');
  const d = make(5000, 1000);
  const rd = await pageAll(d.fetchPage, 1200, 1000);
  check(rd.ok && rd.value.rows.length === 1200 && rd.value.truncated && rd.value.total === 5000, 'a bound cuts at the bound and says "truncated" with the real total');
  let n = 0;
  const e = await pageAll(async () => { n += 1; return { rows: [n], count: null, error: null }; }, 1_000_000, 1000);
  check(e.ok && n === MAX_PAGES && e.value.truncated, 'a server that dribbles one row a request is stopped by the page budget and reported as cut');
  const f = await pageAll(async () => ({ rows: [], count: null, error: { code: 'X' } }), 100, 10);
  check(!f.ok, 'a read error is an error, not an empty list');
  check(chunk(Array.from({ length: 250 }, (_, i) => i)).map((x) => x.length).join() === '100,100,50', 'ids are chunked at 100');
  check(showingLabel({ shown: 2000, total: 3500, truncated: true }) === 'Showing 2,000 of 3,500' && showingLabel({ shown: 40, total: 40, truncated: false }) === null, '"Showing N of M" appears only when something was cut');
  check(exactRepMatch(' Rep1@CedarGrowthCo.com ', new Set(['rep1@cedargrowthco.com'])) && !exactRepMatch('xrep1@cedargrowthco.com', new Set(['rep1@cedargrowthco.com'])) && !exactRepMatch(null, new Set(['a'])), 'the exact owner match is whole-value, case and padding tolerant');
  check(!/[%,()"']/.test(repPrefilterPattern('a,b)(%"x@y.com')), 'the database prefilter neutralises characters that would change the filter');
}

// ---------------------------------------------------------------- data
const hex = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const REP1 = 'rep1@cedargrowthco.com';
const REP2 = 'rep2@cedargrowthco.com';
const REP3 = 'rep3@cedargrowthco.com';
const N_ACCOUNTS = 3500;
const accounts: Row[] = [];
const opportunities: Row[] = [];
const tasks: Row[] = [];
const contacts: Row[] = [];
const notes: Row[] = [];
const visits: Row[] = [];
const samples: Row[] = [];
const media: Row[] = [];
const own1: string[] = [];
const own2: string[] = [];
let own3 = '';
let seq = 0;
const acct = (id: string, brand: string, rep: string | null, recent: number, extra: Row = {}) => accounts.push({
  id, brand, public_id: `P${id.slice(-6)}`, display_name: `Store ${id.slice(-6)}`, status: 'prospect', city: 'Buffalo', assigned_rep: rep,
  created_at: '2026-01-01T00:00:00Z', updated_at: new Date(Date.UTC(2026, 0, 1) + recent * 60000).toISOString(), ...extra,
});
for (let i = 1; i <= N_ACCOUNTS; i += 1) {
  const id = hex('aaaaaaaa', i);
  // rep1's 40 accounts are the OLDEST by updated_at, so none is in the 100 most recent.
  // rep2 has 1,200 accounts (more than one 1,000-row page). Everyone else is unassigned.
  let rep: string | null = null;
  let recent = i + 1000;
  if (i <= 40) { rep = i % 2 ? REP1 : ` ${REP1.toUpperCase()} `; recent = i; own1.push(id); }
  else if (i <= 1240) { rep = REP2; own2.push(id); }
  else if (i === 1241) { rep = REP3; own3 = id; }
  acct(id, 'cedargrowth', rep, recent);
  seq += 1;
  const owner = rep === REP1 || (rep && rep.trim().toLowerCase() === REP1) ? 'u-rep1' : 'u-other';
  opportunities.push({ id: hex('dddddddd', seq), brand: 'cedargrowth', account_id: id, name: `Deal ${seq}`, stage: 'lead', updated_at: new Date(Date.UTC(2026, 1, 1) + seq * 1000).toISOString() });
  tasks.push({ id: hex('cccccccc', seq), brand: 'cedargrowth', account_id: id, title: `Call ${seq}`, due_on: '2026-12-10', status: 'open', owner_actor: owner });
  contacts.push({ id: hex('eeeeeeee', seq), brand: 'cedargrowth', account_id: id, name: `Buyer ${seq}`, preference: 'unspecified', created_at: '2026-01-01T00:00:00Z', updated_at: new Date(Date.UTC(2026, 1, 1) + seq * 1000).toISOString() });
  notes.push({ id: hex('ffffffff', seq), brand: 'cedargrowth', account_id: id, body: `Note ${seq}`, actor: 'u', created_at: new Date(Date.UTC(2026, 2, 1) + seq * 1000).toISOString() });
}
// Look-alike owners and a Bond account assigned to rep1: none may ever show to rep1.
for (let i = 0; i < 5; i += 1) {
  acct(hex('99999999', i + 1), 'cedargrowth', 'x' + REP1, 1);
  acct(hex('99999999', i + 11), 'cedargrowth', REP1 + '.evil', 1);
  acct(hex('99999999', i + 21), 'cedargrowth', 'rep1@cedargrowthco_com', 1);
}
acct(hex('bbbbbbbb', 1), 'bond', REP1, 1);
// rep3's one account carries 1,500 notes and 1,500 open tasks (child paging past 1,000).
for (let i = 0; i < 1500; i += 1) {
  notes.push({ id: hex('f0f0f0f0', i + 1), brand: 'cedargrowth', account_id: own3, body: `Big note ${i}`, actor: 'u', created_at: new Date(Date.UTC(2026, 3, 1) + i * 1000).toISOString() });
  tasks.push({ id: hex('c0c0c0c0', i + 1), brand: 'cedargrowth', account_id: own3, title: `Big task ${i}`, due_on: '2026-12-11', status: 'open', owner_actor: 'u-rep3' });
}
// A task with no account that rep1 owns, and field rows on rep1's and rep2's accounts.
tasks.push({ id: hex('c1c1c1c1', 1), brand: 'cedargrowth', account_id: null, title: 'Rep1 loose task', due_on: null, status: 'open', owner_actor: 'u-rep1' });
tasks.push({ id: hex('c1c1c1c1', 2), brand: 'cedargrowth', account_id: null, title: 'Rep2 loose task', due_on: null, status: 'open', owner_actor: 'u-rep2' });
const V1 = hex('12121212', 1);
const V2 = hex('12121212', 2);
visits.push({ id: V1, brand: 'cedargrowth', account_id: own1[0], rep_actor: 'u-rep1', checked_in_at: '2026-12-01T12:00:00Z', outcome: 'met_buyer', notes: '' });
visits.push({ id: V2, brand: 'cedargrowth', account_id: own2[0], rep_actor: 'u-rep2', checked_in_at: '2026-12-01T13:00:00Z', outcome: 'met_buyer', notes: '' });
samples.push({ id: hex('13131313', 1), brand: 'cedargrowth', account_id: own1[1], visit_id: null, product_line: 'vape', quantity_units: 1, left_on: '2026-12-01', follow_up_on: '2026-12-05', notes: '' });
samples.push({ id: hex('13131313', 2), brand: 'cedargrowth', account_id: own2[1], visit_id: null, product_line: 'vape', quantity_units: 1, left_on: '2026-12-01', follow_up_on: '2026-12-05', notes: '' });
const M1 = hex('14141414', 1);
const M2 = hex('14141414', 2);
media.push({ id: M1, brand: 'cedargrowth', account_id: own1[0], kind: 'shelf_photo', storage_path: 'cedargrowth/a/1.jpg', content_type: 'image/jpeg', byte_size: 10, created_by: 'u-rep1', created_at: '2026-12-01T12:00:00Z' });
media.push({ id: M2, brand: 'cedargrowth', account_id: own2[0], kind: 'shelf_photo', storage_path: 'cedargrowth/a/2.jpg', content_type: 'image/jpeg', byte_size: 10, created_by: 'u-rep2', created_at: '2026-12-01T12:00:00Z' });

const tables = { crm_accounts: accounts, crm_opportunities: opportunities, crm_tasks: tasks, crm_contacts: contacts, crm_notes: notes, crm_visits: visits, crm_samples: samples, crm_media: media };

// The 100 most recently updated accounts: the old read. None of rep1's are in it.
const recent100 = new Set(accounts.filter((r) => r.brand === 'cedargrowth').sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)) || String(a.id).localeCompare(String(b.id))).slice(0, 100).map((r) => r.id as string));
check(own1.length === 40 && own1.every((id) => !recent100.has(id)), 'setup: none of rep1\'s 40 accounts is among the 100 most recently updated');
const ownSet1 = new Set(own1);
const ownSet2 = new Set(own2);

// Real store over the fake API; writes are recorded, never sent.
function build(maxRows: number) {
  const fake = fakePostgrest(tables, { maxRows });
  const real = new SupabaseCrmStore(fake.client);
  const writes: Row[] = [];
  const stub: Record<string, (...a: never[]) => unknown> = {
    createNote: (_b: never, _a: never, input: never) => { writes.push({ op: 'note', ...(input as Row) }); return Promise.resolve({ state: 'ok', value: { id: 'new-note' } }); },
    createContact: (_b: never, _a: never, input: never) => { writes.push({ op: 'contact', ...(input as Row) }); return Promise.resolve({ state: 'ok', value: { id: 'new-contact' } }); },
    createTask: (_b: never, _a: never, input: never) => { writes.push({ op: 'task', ...(input as Row) }); return Promise.resolve({ state: 'ok', value: { id: 'new-task' } }); },
    updateTask: (_b: never, _a: never, id: never, patch: never) => { writes.push({ op: 'task-update', id, ...(patch as Row) }); return Promise.resolve({ state: 'ok', value: { id } }); },
    createOpportunity: (_b: never, _a: never, input: never) => { writes.push({ op: 'deal', ...(input as Row) }); return Promise.resolve({ state: 'ok', value: { id: 'new-deal' } }); },
    updateOpportunity: (_b: never, _a: never, id: never, patch: never) => { writes.push({ op: 'deal-update', id, ...(patch as Row) }); return Promise.resolve({ state: 'ok', value: { id } }); },
    checkIn: (_b: never, _a: never, input: never) => { writes.push({ op: 'visit', ...(input as Row) }); return Promise.resolve({ state: 'ok', value: { id: 'new-visit' } }); },
    readSalesStage: () => Promise.resolve({ state: 'ok', value: { accountStage: null } }),
    applyFieldTouch: () => Promise.resolve({ state: 'ok', value: true }),
    checkOut: (_b: never, id: never) => { writes.push({ op: 'checkout', id }); return Promise.resolve({ state: 'ok', value: { id } }); },
    createSample: (_b: never, _a: never, input: never) => { writes.push({ op: 'sample', ...(input as Row) }); return Promise.resolve({ state: 'ok', value: { sample: { id: 'new-sample' }, task: { id: 'new-sample-task' } } }); },
    createMedia: (_b: never, _a: never, input: never) => { writes.push({ op: 'media', ...(input as Row) }); return Promise.resolve({ state: 'ok', value: { id: 'new-media' } }); },
  };
  const crm = new Proxy(real, {
    get: (target, prop) => {
      if (typeof prop === 'string' && prop in stub) return stub[prop];
      const value = (target as unknown as Record<string | symbol, unknown>)[prop];
      return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
    },
  }) as unknown as CrmStore;
  return { crm, requests: fake.requests, writes };
}

const rep1 = resolvePortalAccess({ email: REP1, emailConfirmed: true, userId: 'u-rep1', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
const rep2 = resolvePortalAccess({ email: REP2, emailConfirmed: true, userId: 'u-rep2', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
const rep3 = resolvePortalAccess({ email: REP3, emailConfirmed: true, userId: 'u-rep3', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
const nick = resolvePortalAccess({ email: 'nick@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
const admin = resolvePortalAccess({ email: 'gary@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
const ORIGIN = 'https://cedargrowth.vercel.app';
const req = (method: string, path: string, body?: unknown) => new Request(`${ORIGIN}${path}`, { method, headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1', 'x-cedargrowth-crm': '1', origin: ORIGIN }, body: body === undefined ? undefined : JSON.stringify(body) });
const dctx = (access: PortalAccess, request: Request, crm: CrmStore): DeskCtx => ({ enabled: true, access, identity: { email: access.email, userId: access.userId }, request, store: {} as SalesStore, today: '2026-12-03', crm, env: {} } as DeskCtx);
const read = (access: PortalAccess, tab: string, crm: CrmStore) => handleDeskRead(dctx(access, req('GET', `/api/sales/desk?tab=${tab}`), crm), tab);
const write = (access: PortalAccess, crm: CrmStore, body: unknown) => handleDeskWrite(dctx(access, req('POST', '/api/sales/desk', body), crm));
const rowsOf = (r: { body: Record<string, unknown> }) => (r.body.rows ?? []) as Row[];
const limitsOf = (r: { body: Record<string, unknown> }) => (r.body.limits ?? {}) as Record<string, { shown: number; total: number | null; truncated: boolean }>;
const crmCtx = (actorId: string, email: string, role: 'salesperson' | 'administrator', request: Request, store: CrmStore): CrmContext => ({ actorId, actorEmail: email, grants: [{ brand: 'cedargrowth', role }], request, store });

for (const maxRows of [1000, 137]) {
  const label = `server cap ${maxRows}`;
  const { crm, requests, writes } = build(maxRows);

  // ---------- store level
  const mine = await crm.listAccountsPaged('cedargrowth', { reps: [REP1] }, 5000);
  check(mine.state === 'ok' && mine.value.rows.length === 40 && mine.value.rows.every((r) => ownSet1.has(r.id)) && !mine.value.truncated && mine.value.total === 40, `${label}: rep1's 40 own accounts load directly, none of them in the 100 most recent`);
  check(requests.filter((r) => r.table === 'crm_accounts').every((r) => r.filters.some((f) => f.startsWith('ilike.assigned_rep'))), `${label}: the account query is filtered by the rep address in the query, not read as a recent list`);
  check(mine.state === 'ok' && !mine.value.rows.some((r) => String(r.assignedRep).includes('evil') || String(r.assignedRep).startsWith('x') || String(r.assignedRep).includes('_') || r.brand !== 'cedargrowth'), `${label}: look-alike addresses, wildcard look-alikes and Bond accounts are dropped by the exact match`);
  requests.length = 0;
  const big = await crm.listAccountsPaged('cedargrowth', { reps: [REP2] }, 5000);
  check(big.state === 'ok' && big.value.rows.length === 1200 && new Set(big.value.rows.map((r) => r.id)).size === 1200 && big.value.rows.every((r) => ownSet2.has(r.id)) && !big.value.truncated, `${label}: rep2's 1,200 accounts (more than one 1,000 row page) all load, with no duplicates`);
  const acctReqs = requests.filter((r) => r.table === 'crm_accounts');
  check(acctReqs.length >= 2 && acctReqs.every((r) => r.returned <= maxRows) && acctReqs.reduce((n, r) => n + r.returned, 0) === 1200, `${label}: that took ${acctReqs.length} requests, each within the server cap`);
  const bigNotes = await crm.listScoped('cedargrowth', 'notes', { accountIds: [own3], cap: 5000 });
  check(bigNotes.state === 'ok' && bigNotes.value.rows.length === 1501 && !bigNotes.value.truncated && new Set(bigNotes.value.rows.map((r) => r.id)).size === 1501, `${label}: 1,501 notes on one account page past 1,000 rows without loss`);
  const manyIds = await crm.listScoped('cedargrowth', 'opportunities', { accountIds: own2, cap: 5000 });
  check(manyIds.state === 'ok' && manyIds.value.rows.length === 1200 && manyIds.value.rows.every((r) => ownSet2.has(r.accountId)), `${label}: 1,200 account ids are read in chunks of 100`);
  const capped = await crm.listScoped('cedargrowth', 'notes', { accountIds: null, cap: 1000 });
  check(capped.state === 'ok' && capped.value.rows.length === 1000 && capped.value.truncated && capped.value.total === notes.length, `${label}: a bounded read says it was cut and gives the real total`);
  check((await crm.readById('cedargrowth', 'tasks', hex('c0c0c0c0', 1500))).state === 'ok', `${label}: a task is read by id`);
  const noBond = await crm.readById('cedargrowth', 'media', M1);
  check(noBond.state === 'ok' && noBond.value?.id === M1, `${label}: media is read by id`);

  // ---------- desk tabs, rep1
  for (const tab of ['pipeline', 'tasks', 'contacts', 'notes'] as const) {
    const r = await read(rep1, tab, crm);
    const accIds = rowsOf(r).filter((x) => x.accountId).map((x) => x.accountId as string);
    const expected = tab === 'tasks' ? 41 : 40;
    check(r.status === 200 && rowsOf(r).length === expected && accIds.every((id) => ownSet1.has(id)), `${label}: Desk ${tab}: rep1 sees all ${expected} of their rows, though their accounts are outside the 100 most recent`);
    check(!limitsOf(r).accounts?.truncated, `${label}: Desk ${tab}: nothing is flagged as cut for rep1`);
  }
  const prospects = await read(rep1, 'prospects', crm);
  check(prospects.status === 200 && rowsOf(prospects).length === 40 && rowsOf(prospects).every((x) => ownSet1.has(x.id as string)), `${label}: Desk prospects: rep1 sees all 40 of their own`);
  const tasksRep1 = await read(rep1, 'tasks', crm);
  check(rowsOf(tasksRep1).some((x) => x.title === 'Rep1 loose task') && !rowsOf(tasksRep1).some((x) => x.title === 'Rep2 loose task'), `${label}: Desk tasks: rep1's own account-less task shows, rep2's does not`);

  // ---------- desk tabs, rep with more than a page
  const p2 = await read(rep2, 'prospects', crm);
  check(p2.status === 200 && rowsOf(p2).length === 1200 && rowsOf(p2).every((x) => ownSet2.has(x.id as string)) && !limitsOf(p2).accounts.truncated, `${label}: Desk prospects: rep2's 1,200 accounts are all there (paging past 1,000)`);
  const t3 = await read(rep3, 'tasks', crm);
  check(t3.status === 200 && rowsOf(t3).length === 1501, `${label}: Desk tasks: 1,501 tasks on one account come back whole for the rep`);
  const t3Ids = new Set(rowsOf(t3).map((x) => x.id));
  check(t3Ids.size === rowsOf(t3).length && rowsOf(t3).every((x) => x.accountId === own3), `${label}: Desk tasks: rep3 sees only their own account's tasks`);

  // ---------- manager and admin
  for (const [who, access] of [['manager', nick], ['admin', admin]] as const) {
    const pr = await read(access, 'prospects', crm);
    const lim = limitsOf(pr).accounts;
    const cedarTotal = accounts.filter((a) => a.brand === 'cedargrowth').length;
    check(pr.status === 200 && rowsOf(pr).length === 2000 && lim.truncated && lim.total === cedarTotal, `${label}: ${who}: the account view is bounded at 2,000 and reports the real total`);
    check(showingLabel(lim) === `Showing 2,000 of ${cedarTotal.toLocaleString('en-US')}`, `${label}: ${who}: the screen caption reads "${showingLabel(lim)}"`);
    const pipe = await read(access, 'pipeline', crm);
    check(pipe.status === 200 && rowsOf(pipe).length <= 1000 && limitsOf(pipe).rows.truncated && limitsOf(pipe).accounts.truncated, `${label}: ${who}: Pipeline is bounded and flagged as cut`);
    check(!rowsOf(pr).some((x) => x.id === hex('bbbbbbbb', 1)), `${label}: ${who}: Bond accounts never appear`);
  }
}

// ---------------------------------------------------------------- field app
for (const maxRows of [1000, 137]) {
  const label = `server cap ${maxRows}`;
  const { crm, writes } = build(maxRows);
  const asRep = (id: string, email: string, request: Request) => crmCtx(id, email, 'salesperson', request, crm);
  const f1 = await handleField(asRep('u-rep1', REP1, req('GET', '/api/admin/crm/field?brand=cedargrowth')));
  const b1 = f1.body as { accounts: { id: string }[]; visits: { id: string }[]; tasks: { id: string; title: string }[]; samples: { id: string }[]; media: { id: string }[]; limits: Record<string, { truncated: boolean }> };
  check(f1.status === 200 && b1.accounts.length === 40 && b1.accounts.every((a) => ownSet1.has(a.id)), `${label}: field app: rep1 gets all 40 own accounts though none is in the 100 most recent`);
  check(b1.visits.map((v) => v.id).join() === V1 && b1.media.map((m) => m.id).join() === M1 && b1.samples.length === 1 && b1.samples.every((s) => s.id === hex('13131313', 1)), `${label}: field app: visits, samples and media are rep1's only`);
  check(b1.tasks.length === 41 && !b1.tasks.some((t) => t.title === 'Rep2 loose task'), `${label}: field app: rep1's open tasks, including the account-less one, and none of another rep's`);
  check(Object.values(b1.limits).every((l) => !l.truncated), `${label}: field app: nothing is flagged as cut for rep1`);
  const f2 = await handleField(asRep('u-rep2', REP2, req('GET', '/api/admin/crm/field?brand=cedargrowth')));
  check((f2.body as { accounts: unknown[] }).accounts.length === 1200, `${label}: field app: rep2's 1,200 accounts all load (past 1,000)`);
  const fa = await handleField(crmCtx('u-adm', 'gary@cedargrowthco.com', 'administrator', req('GET', '/api/admin/crm/field?brand=cedargrowth'), crm));
  const ba = fa.body as { accounts: unknown[]; limits: { accounts: { truncated: boolean; total: number } } };
  check(fa.status === 200 && ba.accounts.length === 2000 && ba.limits.accounts.truncated && ba.limits.accounts.total === accounts.filter((a) => a.brand === 'cedargrowth').length, `${label}: field app: an administrator gets the bounded full book with "showing 2,000 of ${ba.limits.accounts.total}"`);

  // ---------- another rep's rows are still refused
  const refuse = async (r: Promise<{ status: number }>, msg: string) => check((await r).status === 404, `${label}: ${msg}`);
  await refuse(handleVisit(asRep('u-rep1', REP1, req('POST', '/api/admin/crm/visits', { brand: 'cedargrowth', accountId: own2[0], outcome: 'met_buyer' })), 'POST'), "a rep cannot check in at another rep's account");
  await refuse(handleVisit(asRep('u-rep1', REP1, req('PATCH', '/api/admin/crm/visits', { brand: 'cedargrowth', visitId: V2 })), 'PATCH'), "a rep cannot check out of another rep's visit");
  await refuse(handleSample(asRep('u-rep1', REP1, req('POST', '/api/admin/crm/samples', { brand: 'cedargrowth', accountId: own2[1], productLine: 'vape', quantityUnits: 1, leftOn: '2026-12-01', followUpOn: '2026-12-05' }))), "a rep cannot log samples on another rep's account");
  await refuse(handleMedia(asRep('u-rep1', REP1, req('GET', `/api/admin/crm/media?brand=cedargrowth&id=${M2}`)), 'GET'), "a rep cannot open another rep's media");
  await refuse(handleMedia(asRep('u-rep1', REP1, req('POST', '/api/admin/crm/media', { brand: 'cedargrowth', accountId: own2[0], kind: 'shelf_photo', contentType: 'image/jpeg', byteSize: 100 })), 'POST'), "a rep cannot add media to another rep's account");
  await refuse(handleVisit(asRep('u-rep1', REP1, req('POST', '/api/admin/crm/visits', { brand: 'cedargrowth', accountId: hex('bbbbbbbb', 1), outcome: 'met_buyer' })), 'POST'), 'a Bond account assigned to the rep is still refused');
  check(writes.length === 0, `${label}: none of the refused calls wrote anything`);
  // ---------- own rows work, on accounts outside the 100 most recent
  check((await handleVisit(asRep('u-rep1', REP1, req('POST', '/api/admin/crm/visits', { brand: 'cedargrowth', accountId: own1[5], outcome: 'met_buyer' })), 'POST')).status === 201, `${label}: a rep checks in at their own account`);
  check((await handleVisit(asRep('u-rep1', REP1, req('PATCH', '/api/admin/crm/visits', { brand: 'cedargrowth', visitId: V1 })), 'PATCH')).status === 200, `${label}: a rep checks out of their own visit`);
  check((await handleSample(asRep('u-rep1', REP1, req('POST', '/api/admin/crm/samples', { brand: 'cedargrowth', accountId: own1[2], productLine: 'vape', quantityUnits: 1, leftOn: '2026-12-01', followUpOn: '2026-12-05' })))).status === 201, `${label}: a rep logs samples on their own account`);
  const own = await handleMedia(asRep('u-rep1', REP1, req('GET', `/api/admin/crm/media?brand=cedargrowth&id=${M1}`)), 'GET');
  check(own.status !== 404 && own.status !== 403, `${label}: a rep's own media passes the ownership check (storage signing is not configured here)`);
  check((await handleVisit(asRep('u-rep1', REP1, req('POST', '/api/admin/crm/visits', { brand: 'cedargrowth', accountId: own1[5], outcome: 'met_buyer' })), 'POST')).status === 201 && writes.length === 4, `${label}: only the four own-account writes were made`);
}

// ---------------------------------------------------------------- desk writes
{
  const { crm, writes } = build(137);
  const T_OWN = hex('cccccccc', 5); // task on own1[4] (seq 5), owner u-rep1
  const T_OTHER = hex('cccccccc', 100); // task on a rep2 account
  const D_OWN = hex('dddddddd', 5);
  const D_OTHER = hex('dddddddd', 100);
  check((await write(rep1, crm, { action: 'add_note', accountId: own1[10], body: 'hi' })).status === 201, 'desk write: a rep adds a note to their own account, outside the 100 most recent');
  check((await write(rep1, crm, { action: 'add_note', accountId: own2[0], body: 'x' })).status === 404, "desk write: a rep cannot add a note to another rep's account");
  check((await write(rep1, crm, { action: 'add_contact', accountId: own2[0], name: 'X' })).status === 404, "desk write: a rep cannot add a contact to another rep's account");
  check((await write(rep1, crm, { action: 'add_task', accountId: own2[0], title: 'x' })).status === 404, "desk write: a rep cannot add a task on another rep's account");
  check((await write(rep1, crm, { action: 'add_deal', accountId: own2[0], name: 'x' })).status === 404, "desk write: a rep cannot add a deal on another rep's account");
  check((await write(rep1, crm, { action: 'add_note', accountId: hex('bbbbbbbb', 1), body: 'x' })).status === 404, 'desk write: a Bond account assigned to the rep is refused');
  check((await write(rep1, crm, { action: 'add_note', accountId: hex('99999999', 1), body: 'x' })).status === 404, 'desk write: a look-alike owner address does not own the account');
  check((await write(rep1, crm, { action: 'complete_task', taskId: T_OTHER })).status === 404, "desk write: a rep cannot close another rep's task");
  check((await write(rep1, crm, { action: 'complete_task', taskId: T_OWN })).status === 200, 'desk write: a rep closes their own task by id');
  check((await write(rep1, crm, { action: 'complete_task', taskId: hex('c1c1c1c1', 2) })).status === 404, "desk write: a rep cannot close another rep's account-less task");
  check((await write(rep1, crm, { action: 'complete_task', taskId: hex('c1c1c1c1', 1) })).status === 200, 'desk write: a rep closes their own account-less task');
  check((await write(rep1, crm, { action: 'move_deal', dealId: D_OTHER, stage: 'proposal' })).status === 404, "desk write: a rep cannot move another rep's deal");
  check((await write(rep1, crm, { action: 'move_deal', dealId: D_OWN, stage: 'proposal' })).status === 200, 'desk write: a rep moves their own deal by id');
  check((await write(nick, crm, { action: 'move_deal', dealId: D_OTHER, stage: 'proposal' })).status === 200 && (await write(admin, crm, { action: 'complete_task', taskId: T_OTHER })).status === 200, 'desk write: the manager and an admin keep full reach');
  check(writes.map((w) => w.op).join() === 'note,task-update,task-update,deal-update,deal-update,task-update', 'desk write: only the allowed calls wrote, nothing else');
}

// ---------------------------------------------------------------- source rules
{
  const handlers = src('src/lib/crm/handlers.ts');
  const desk = src('src/lib/sales/desk.ts');
  const field = handlers.slice(handlers.indexOf('export async function handleField'), handlers.indexOf('export async function handleHealth'));
  check(!desk.includes('listAccounts(') && !desk.includes('listTasks(') && !desk.includes('listOpportunities('), 'the desk reads never use the capped list calls');
  check(!field.includes('.listAccounts(') && !field.includes('.listVisits(') && !field.includes('.listMedia(') && !field.includes('.listSamples(') && !field.includes('.listTasks('), 'the field app and its writes never use the capped list calls');
  check(!handlers.includes('ownAccountIds'), 'no ownership check is built from a capped account list any more');
  check(desk.includes('filterAccountsForViewer') && src('src/lib/crm/ownScope.ts').includes('assignedRep'), 'the portal ownership filter is still the final authority');
  const store = src('src/lib/crm/store.ts');
  check(!/listAccountsPaged[\s\S]{0,2000}\.limit\(/.test(store.slice(store.indexOf('async listAccountsPaged'), store.indexOf('async readAccount('))), 'the paged reads use ranges, not a silent limit');
  check(!src('src/lib/sales/store.ts').includes('.limit(5000)'), 'the Sales portal account list no longer relies on a single 5,000 row limit');
}

if (failed > 0) {
  console.error(`${failed} paging check(s) failed.`);
  process.exit(1);
}
console.log('All paging self-tests passed.');
