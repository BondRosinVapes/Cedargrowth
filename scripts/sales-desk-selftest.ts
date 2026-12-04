// Sales desk tabs (Pipeline, Tasks, Contacts, Notes, Batches, Prospects), the
// sales manager allowlist, and the state-aware Hoodie label.
// Run: node --experimental-strip-types --import ./scripts/crm-ts-loader.mjs scripts/sales-desk-selftest.ts
// Synthetic rows only. No database, no network.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DESK_TABS, handleDeskRead, handleDeskWrite, type DeskCtx } from '../src/lib/sales/desk.ts';
import { accountScopeFor, canSetTargets, resolvePortalAccess, type PortalAccess } from '../src/lib/portals/access.ts';
import { SALES_MANAGER_EMAILS } from '../src/lib/portals/model.ts';
import { combineMarketState, marketShareLabel, supabaseMarketStateReader, MARKET_STATE_UNKNOWN } from '../src/lib/crm/marketState.ts';
import { pagedMethods } from './crm-paged-fake.ts';
import { handleTerritory } from '../src/lib/crm/handlers.ts';
import type { CrmStore } from '../src/lib/crm/store.ts';
import type { SalesStore } from '../src/lib/sales/store.ts';
import { DeskTab } from '../src/components/sales/DeskTab.tsx';
import { SalesWorkspace } from '../src/components/sales/SalesWorkspace.tsx';

let failed = 0;
function check(cond: unknown, msg: string) {
  if (cond) console.log(`ok: ${msg}`);
  else {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  }
}
const src = (p: string) => readFileSync(join(import.meta.dirname, '..', p), 'utf8');

// ---------------------------------------------------------------- Nick
const nick = resolvePortalAccess({ email: 'Nick@CedarGrowthCo.com', emailConfirmed: true, userId: null, memberships: [] });
const nickUnconfirmed = resolvePortalAccess({ email: 'nick@cedargrowthco.com', emailConfirmed: false, userId: null, memberships: [] });
const nickRevoked = resolvePortalAccess({ email: 'nick@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [], grants: [{ portal: 'sales', role: 'sales_manager', revokedAt: '2026-12-01T00:00:00Z' }] } as never);
check(SALES_MANAGER_EMAILS.join() === 'nick@cedargrowthco.com', 'Nick is the one sales manager on the allowlist');
check(nick.portals.join() === 'sales' && nick.roles.includes('sales_manager') && !nick.roles.includes('admin'), 'Nick gets Sales and the sales manager role, not Admin');
check(canSetTargets(nick) && accountScopeFor(nick) === 'all', 'Nick can set targets and Wave/priority and sees every CedarGrowth account');
check(nickUnconfirmed.portals.length === 0, 'an unconfirmed Nick address gets nothing');
check(!nickRevoked.roles.includes('sales_manager'), 'a revoked grant row removes the manager role');

// ---------------------------------------------------------------- fixtures
const A1 = 'aaaaaaaa-0000-4000-8000-000000000001'; // rep1's
const A2 = 'aaaaaaaa-0000-4000-8000-000000000002'; // rep2's
const A3 = 'aaaaaaaa-0000-4000-8000-000000000003'; // rep1's prospect
const B1 = 'bbbbbbbb-0000-4000-8000-000000000001'; // Bond, assigned to rep1
const T1 = 'cccccccc-0000-4000-8000-000000000001';
const T2 = 'cccccccc-0000-4000-8000-000000000002';
const D1 = 'dddddddd-0000-4000-8000-000000000001';
const D2 = 'dddddddd-0000-4000-8000-000000000002';

type Row = Record<string, unknown>;
function memoryCrm() {
  const acct = (id: string, brand: string, name: string, rep: string | null, status = 'active'): Row => ({ id, brand, displayName: name, status, city: 'Buffalo', county: 'Erie', assignedRep: rep, leadSource: null });
  const state = {
    accounts: [acct(A1, 'cedargrowth', 'Store One', 'rep1@cedargrowthco.com'), acct(A2, 'cedargrowth', 'Store Two', 'rep2@cedargrowthco.com'), acct(A3, 'cedargrowth', 'Store Three', 'REP1@cedargrowthco.com', 'prospect'), acct(B1, 'bond', 'Bond Store', 'rep1@cedargrowthco.com')] as Row[],
    opps: [
      { id: D1, brand: 'cedargrowth', accountId: A1, name: 'Opening order', stage: 'proposal', forecastCents: 120000, expectedCloseOn: null, nextAction: 'Call buyer', nextActionOn: null },
      { id: D2, brand: 'cedargrowth', accountId: A2, name: 'Other rep deal', stage: 'lead', forecastCents: null, expectedCloseOn: null, nextAction: null, nextActionOn: null },
      { id: 'dddddddd-0000-4000-8000-000000000003', brand: 'bond', accountId: B1, name: 'Bond deal', stage: 'lead', forecastCents: null, expectedCloseOn: null, nextAction: null, nextActionOn: null },
    ] as Row[],
    tasks: [
      { id: T1, brand: 'cedargrowth', accountId: A1, opportunityId: null, title: 'Drop samples', dueOn: '2026-12-04', status: 'open', ownerActor: 'u-rep1' },
      { id: T2, brand: 'cedargrowth', accountId: A2, opportunityId: null, title: 'Rep2 task', dueOn: null, status: 'open', ownerActor: 'u-rep2' },
    ] as Row[],
    contacts: [
      { id: 'eeeeeeee-0000-4000-8000-000000000001', brand: 'cedargrowth', accountId: A1, name: 'Buyer One', title: 'Buyer', email: 'buyer1@example.test', phone: null, preference: 'email' },
      { id: 'eeeeeeee-0000-4000-8000-000000000002', brand: 'cedargrowth', accountId: A2, name: 'Buyer Two', title: null, email: 'buyer2@example.test', phone: null, preference: 'email' },
      { id: 'eeeeeeee-0000-4000-8000-000000000003', brand: 'cedargrowth', accountId: A1, name: 'Quiet One', title: null, email: 'quiet@example.test', phone: '555-0100', preference: 'do_not_contact' },
    ] as Row[],
    notes: [
      { id: 'ffffffff-0000-4000-8000-000000000001', brand: 'cedargrowth', accountId: A1, body: 'Likes the 1g', createdAt: '2026-12-01T15:00:00Z' },
      { id: 'ffffffff-0000-4000-8000-000000000002', brand: 'cedargrowth', accountId: A2, body: 'Rep2 note', createdAt: '2026-12-02T15:00:00Z' },
    ] as Row[],
    batches: [
      { id: '99999999-0000-4000-8000-000000000001', brand: 'cedargrowth', productId: 'vape-05g', batchNumber: 'CG-001', labName: 'Lab A', testedOn: '2026-11-01', released: true, releasedAt: '2026-11-03T00:00:00Z', coaStoragePath: 'private/coa.pdf' },
      { id: '99999999-0000-4000-8000-000000000002', brand: 'cedargrowth', productId: 'vape-05g', batchNumber: 'CG-002', labName: 'Lab A', testedOn: null, released: false, releasedAt: null },
    ] as Row[],
    writes: [] as Row[],
  };
  const ok = <T,>(value: T) => Promise.resolve({ state: 'ok' as const, value });
  const store = {
    ...pagedMethods(() => ({ accounts: state.accounts, opportunities: state.opps, tasks: state.tasks, contacts: state.contacts, notes: state.notes })),
    listAccounts: () => ok(state.accounts),
    listOpportunities: () => ok(state.opps),
    listTasks: () => ok(state.tasks.filter((t) => t.status === 'open')),
    listContacts: () => ok(state.contacts),
    listNotes: () => ok(state.notes),
    listBatches: () => ok(state.batches),
    createNote: (brand: string, actor: string, input: Row) => { state.writes.push({ op: 'note', brand, actor, ...input }); return ok({ id: 'new-note' }); },
    createContact: (brand: string, actor: string, input: Row) => { state.writes.push({ op: 'contact', brand, actor, ...input }); return ok({ id: 'new-contact' }); },
    createTask: (brand: string, actor: string, input: Row) => { state.writes.push({ op: 'task', brand, actor, ...input }); return ok({ id: 'new-task' }); },
    updateTask: (brand: string, actor: string, id: string, patch: Row) => { state.writes.push({ op: 'task-update', brand, actor, id, ...patch }); return ok({ id }); },
    createOpportunity: (brand: string, actor: string, input: Row) => { state.writes.push({ op: 'deal', brand, actor, ...input }); return ok({ id: 'new-deal' }); },
    updateOpportunity: (brand: string, actor: string, id: string, patch: Row) => { state.writes.push({ op: 'deal-update', brand, actor, id, ...patch }); return ok({ id }); },
    createAccount: (brand: string, actor: string, input: Row) => { state.writes.push({ op: 'account', brand, actor, ...input }); return ok({ id: 'new-account' }); },
  };
  return { state, store: store as unknown as CrmStore };
}

const rep1 = resolvePortalAccess({ email: 'rep1@cedargrowthco.com', emailConfirmed: true, userId: 'u-rep1', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
const admin = resolvePortalAccess({ email: 'gary@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
const buyer = resolvePortalAccess({ email: 'thomas@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
const ORIGIN = 'https://cedargrowth.vercel.app';
function req(method: string, path: string, body?: unknown, headers: Record<string, string> = { 'x-cedargrowth-portal': '1', origin: ORIGIN }): Request {
  return new Request(`${ORIGIN}${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
}
function dctx(access: PortalAccess, request: Request, crm: CrmStore, enabled = true): DeskCtx {
  return { enabled, access, identity: { email: access.email, userId: access.userId }, request, store: {} as SalesStore, today: '2026-12-03', crm, env: {} } as DeskCtx;
}
const read = async (access: PortalAccess, tab: string, crm: CrmStore, enabled = true) => handleDeskRead(dctx(access, req('GET', `/api/sales/desk?tab=${tab}`), crm, enabled), tab);
const rows = (r: { body: Record<string, unknown> }) => (r.body.rows ?? []) as Row[];

// ---------------------------------------------------------------- reads
{
  const { store } = memoryCrm();
  check(DESK_TABS.join() === 'pipeline,tasks,contacts,notes,batches,prospects', 'the six desk tabs exist');
  check((await read(rep1, 'pipeline', store, false)).status === 404, 'flag off: desk tabs are not found');
  check((await read(buyer, 'pipeline', store)).status === 404, 'a Purchasing-only user cannot open the Sales desk tabs');
  check((await read(rep1, 'nonsense', store)).status === 400, 'an unknown tab is refused');

  const pipe = await read(rep1, 'pipeline', store);
  check(pipe.status === 200 && rows(pipe).map((r) => r.id).join() === D1 && rows(pipe)[0].accountName === 'Store One', 'Pipeline: a rep sees only deals on their own accounts, never Bond');
  check(String(pipe.body.forecastNote).includes('not invoiced'), 'Pipeline labels forecast as forecast, not invoiced revenue');
  const pipeAll = await read(admin, 'pipeline', store);
  check(rows(pipeAll).length === 2 && !rows(pipeAll).some((r) => r.name === 'Bond deal'), 'Pipeline: an admin sees every CedarGrowth deal and no Bond deal');
  const pipeNick = await read(nick, 'pipeline', store);
  check(rows(pipeNick).length === 2, 'Pipeline: the sales manager sees every CedarGrowth deal');

  const tasks = await read(rep1, 'tasks', store);
  check(rows(tasks).map((r) => r.id).join() === T1, 'Tasks: a rep sees only tasks on their own accounts');
  const contacts = await read(rep1, 'contacts', store);
  check(rows(contacts).length === 2 && rows(contacts).every((r) => r.accountId === A1), 'Contacts: a rep sees only contacts on their own accounts');
  const quiet = rows(contacts).find((r) => r.preference === 'do_not_contact');
  check(quiet && quiet.email === null && quiet.phone === null, 'Contacts: a do-not-contact person shows no email or phone');
  const notes = await read(rep1, 'notes', store);
  check(rows(notes).map((r) => r.body).join() === 'Likes the 1g', 'Notes: a rep sees only notes on their own accounts');
  const batches = await read(rep1, 'batches', store);
  check(rows(batches).length === 1 && rows(batches)[0].batchNumber === 'CG-001' && rows(batches)[0].product === '0.5g Vape' && !('coaStoragePath' in rows(batches)[0]), 'Batches: released batches only, product named, no lab file path');
  const prospects = await read(rep1, 'prospects', store);
  check(rows(prospects).map((r) => r.id).join() === A3 && rows(prospects)[0].assignedRep === undefined, 'Prospects: a rep sees their own prospects (case-insensitive owner) without the rep column');
  const prospectsAll = await read(admin, 'prospects', store);
  check(rows(prospectsAll).length === 1 && rows(prospectsAll)[0].assignedRep === 'REP1@cedargrowthco.com', 'Prospects: an admin sees the assigned rep');
}

// ---------------------------------------------------------------- writes
{
  const { state, store } = memoryCrm();
  const write = (access: PortalAccess, body: unknown, headers?: Record<string, string>) => handleDeskWrite(dctx(access, req('POST', '/api/sales/desk', body, headers), store));
  check((await write(rep1, { action: 'add_note', accountId: A1, body: 'x' }, { origin: ORIGIN })).status === 403, 'a write without the portal header is refused');
  check((await write(rep1, { action: 'add_note', accountId: A1, body: 'x' }, { 'x-cedargrowth-portal': '1', origin: 'https://evil.example' })).status === 403, 'a cross-origin write is refused');
  check((await write(rep1, { action: 'add_note', accountId: A2, body: 'x' })).status === 404, "a rep cannot add a note to another rep's account");
  check((await write(rep1, { action: 'add_note', accountId: B1, body: 'x' })).status === 404, 'a rep cannot write to a Bond account even if assigned');
  const note = await write(rep1, { action: 'add_note', accountId: A1, body: 'Follow up Friday' });
  check(note.status === 201 && state.writes.at(-1)?.op === 'note' && state.writes.at(-1)?.brand === 'cedargrowth' && state.writes.at(-1)?.actor === 'u-rep1', 'a rep adds a note to their own account as themselves, brand CedarGrowth');
  check((await write(rep1, { action: 'add_contact', accountId: A1, name: 'New Buyer', email: 'new@example.test' })).status === 201 && state.writes.at(-1)?.op === 'contact', 'a rep adds a contact to their own account');
  check((await write(rep1, { action: 'add_contact', accountId: A2, name: 'X' })).status === 404, "a rep cannot add a contact to another rep's account");
  check((await write(rep1, { action: 'add_task', accountId: A1, title: 'Call', dueOn: '2026-12-10' })).status === 201 && state.writes.at(-1)?.ownerActor === 'u-rep1', 'a rep adds a task they own');
  check((await write(rep1, { action: 'add_task', accountId: A1, title: 'Call', dueOn: '12/10' })).status === 400, 'a bad due date is refused');
  check((await write(rep1, { action: 'complete_task', taskId: T2 })).status === 404, "a rep cannot close another rep's task");
  check((await write(rep1, { action: 'complete_task', taskId: T1 })).status === 200 && state.writes.at(-1)?.status === 'done', 'a rep closes their own task');
  check((await write(rep1, { action: 'move_deal', dealId: D2, stage: 'proposal' })).status === 404, "a rep cannot move another rep's deal");
  check((await write(rep1, { action: 'move_deal', dealId: D1, stage: 'nope' })).status === 400, 'an unknown stage is refused');
  check((await write(rep1, { action: 'move_deal', dealId: D1, stage: 'won' })).status === 200 && state.writes.at(-1)?.stage === 'won', 'a rep moves their own deal');
  check((await write(rep1, { action: 'add_deal', accountId: A1, name: 'Reorder', stage: 'won' })).status === 400, 'a new deal cannot start closed');
  check((await write(rep1, { action: 'add_deal', accountId: A1, name: 'Reorder' })).status === 201 && state.writes.at(-1)?.stage === 'lead', 'a rep adds a deal that starts as a lead');
  const prospect = await write(rep1, { action: 'add_prospect', displayName: 'New Shop', city: 'Depew', assignedRep: 'rep2@cedargrowthco.com' });
  check(prospect.status === 201 && state.writes.at(-1)?.status === 'prospect' && state.writes.at(-1)?.assignedRep === 'rep1@cedargrowthco.com', "a rep's new prospect is always assigned to that rep");
  await write(admin, { action: 'add_prospect', displayName: 'Admin Shop', assignedRep: 'Rep2@CedarGrowthCo.com' });
  check(state.writes.at(-1)?.assignedRep === 'rep2@cedargrowthco.com', 'an admin can assign a new prospect to a named rep');
  check((await write(rep1, { action: 'drop_table' })).status === 400, 'an unknown action is refused');
  check((await write(buyer, { action: 'add_prospect', displayName: 'X' })).status === 404, 'a Purchasing-only user cannot write to the Sales desk');
}

// ---------------------------------------------------------------- Hoodie label
{
  check(marketShareLabel(combineMarketState([{ publishedAt: null, stagedCount: 0 }])) === 'Needs Hoodie data', 'no file at all: Needs Hoodie data');
  check(marketShareLabel(combineMarketState([{ publishedAt: null, stagedCount: 1 }, null])) === 'Hoodie file staged, not yet reviewed', 'a staged file: not yet reviewed');
  check(marketShareLabel(combineMarketState([{ publishedAt: null, stagedCount: 2 }])) === '2 Hoodie files staged, not yet reviewed', 'two staged files are counted');
  const pub = marketShareLabel(combineMarketState([{ publishedAt: '2026-11-30T20:00:00Z', stagedCount: 0 }, { publishedAt: null, stagedCount: 1 }]));
  check(pub === 'Hoodie data published 2026-11-30; regional share not computed yet; a newer file is waiting for review', 'published: date shown, no invented share, newer file noted');
  check(marketShareLabel(combineMarketState([null, null])) === 'Hoodie data state could not be read' && marketShareLabel(MARKET_STATE_UNKNOWN).includes('could not be read'), 'unreadable state is said plainly, never guessed');
  check(!/\$|\d+(\.\d+)?%/.test(pub), 'the label carries no dollar figure or share');

  const okRpc = { rpc: async () => ({ data: { hoodie_published_at: null, hoodie_staged: 1, seed_published_at: null, seed_staged: 0 }, error: null }), from: () => { throw new Error('not used'); } };
  check((await supabaseMarketStateReader(okRpc as never)()).state === 'not_reviewed', 'the reader uses crm_market_data_state when 0151 is applied');
  const noRpc = { rpc: async () => ({ data: null, error: { message: 'missing' } }), from: () => ({ select: () => ({ eq: () => ({ eq: async () => ({ data: [{ status: 'published', approved_at: '2026-11-29T00:00:00Z' }], error: null }) }) }) }) };
  check((await supabaseMarketStateReader(noRpc as never)()).state === 'published', 'before 0151 the reader falls back to the 0150 seed runs');
  const noRpcEmpty = { rpc: async () => ({ data: null, error: { message: 'missing' } }), from: () => ({ select: () => ({ eq: () => ({ eq: async () => ({ data: [], error: null }) }) }) }) };
  check((await supabaseMarketStateReader(noRpcEmpty as never)()).state === 'unknown', 'before 0151 an empty seed table is unknown (the 0142 runs cannot be seen), not "needs data"');
  check((await supabaseMarketStateReader(null)()).state === 'unknown', 'no database: unknown');

  // The territory view uses the reader for CedarGrowth and leaves Bond alone.
  const terrStore = new Proxy({}, { get: (_t, prop) => (prop === 'then' ? undefined : prop === 'exportBrand' ? async () => ({ state: 'ok', value: { accounts: [], contacts: [], opportunities: [], tasks: [] } }) : async () => ({ state: 'ok', value: [] })) }) as unknown as CrmStore;
  const CRM_HEADERS = { origin: ORIGIN, 'x-cedargrowth-crm': '1', 'sec-fetch-site': 'same-origin' };
  const owner = [{ brand: 'cedargrowth', role: 'owner' }, { brand: 'bond', role: 'owner' }];
  const terr = await handleTerritory({ actorId: 'gary@cedargrowthco.com', grants: owner as never, request: new Request(`${ORIGIN}/api/admin/crm/territory?brand=cedargrowth`, { headers: CRM_HEADERS }), store: terrStore, marketState: async () => ({ state: 'not_reviewed', publishedOn: null, stagedCount: 1 }) });
  check(terr.status === 200 && terr.body.marketShare === 'Hoodie file staged, not yet reviewed' && terr.body.marketState === 'not_reviewed', 'territory shows the state-aware Hoodie label for CedarGrowth');
  const terrBond = await handleTerritory({ actorId: 'gary@cedargrowthco.com', grants: owner as never, request: new Request(`${ORIGIN}/api/admin/crm/territory?brand=bond`, { headers: CRM_HEADERS }), store: terrStore, marketState: async () => ({ state: 'published', publishedOn: '2026-11-30', stagedCount: 0 }) });
  check(terrBond.status === 200 && terrBond.body.marketShare === 'Needs Hoodie', 'Bond territory keeps its existing label (no Bond change)');
}

// ---------------------------------------------------------------- screens and source
{
  const html = renderToStaticMarkup(createElement(SalesWorkspace, { scope: 'own' }));
  check(html.includes('Loading your accounts'), 'the Sales workspace still renders');
  const desk = renderToStaticMarkup(createElement(DeskTab, { tab: 'pipeline', scope: 'own' }));
  check(desk.includes('Loading'), 'a desk tab renders its loading state');
  const ws = src('src/components/sales/SalesWorkspace.tsx');
  check(['Pipeline', 'Tasks', 'Contacts', 'Notes', 'Batches', 'Prospects'].every((label) => ws.includes(`'${label}'`)), 'the workspace lists the six new tabs');
  const ui = src('src/components/sales/DeskTab.tsx') + src('src/lib/sales/desk.ts');
  check(!/bond/i.test(src('src/components/sales/DeskTab.tsx')) && !/#[0-9a-f]{6}\b|font-family|Nick/i.test(src('src/components/sales/DeskTab.tsx')), 'desk tabs use CedarGrowth tokens only: no Bond, no hex colors, no fonts, no Nick branding');
  check(!/resend|sendEmail|nodemailer|gmail\.googleapis|calendar\.googleapis/i.test(ui), 'desk tabs send nothing');
  check(src('src/lib/sales/desk.ts').includes("const BRAND = 'cedargrowth' as const;"), 'desk reads are pinned to CedarGrowth');
  check(src('src/app/api/sales/desk/route.ts').includes('runSales('), 'the desk route goes through the Sales session gate');
}

if (failed > 0) {
  console.error(`${failed} sales desk self-test(s) failed.`);
  process.exit(1);
}
console.log('All sales desk self-tests passed.');
