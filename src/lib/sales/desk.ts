// Own-scoped desk tabs for /sales: Pipeline, Tasks, Contacts, Notes, Batches
// and Prospects. A salesperson sees and edits only what hangs off their own
// accounts (assigned_rep is their address, exact match). Admins and the sales
// manager see every CedarGrowth account. Bond rows are always dropped: every
// read is brand 'cedargrowth' and passes the portal filter, which drops any
// non-CedarGrowth row. Uses the existing CRM store, no new tables.

import { accountScopeFor } from '@/lib/portals/access';
import { normalizeEmail } from '@/lib/portals/model';
import { filterAccountsForViewer } from '@/lib/portals/ownership';
import { OPPORTUNITY_STAGES, parseContactWrite, parseUuid, type OpportunityStage } from '@/lib/crm/engine';
import type { Account, CrmStore, StoreResult } from '@/lib/crm/store';
import { PRODUCTS } from '@/lib/products';
import type { SalesCtx, SalesResult } from './handlers';

export const DESK_TABS = ['pipeline', 'tasks', 'contacts', 'notes', 'batches', 'prospects'] as const;
export type DeskTab = (typeof DESK_TABS)[number];

export const STAGE_LABEL: Record<OpportunityStage, string> = {
  lead: 'Lead',
  qualification: 'Qualification',
  licensed_buyer_review: 'Licensed buyer review',
  proposal: 'Proposal',
  won: 'Won',
  lost: 'Lost',
};

const BRAND = 'cedargrowth' as const;
const NOT_FOUND: SalesResult = { status: 404, body: { ok: false, reason: 'Not found' } };

export type DeskCtx = SalesCtx & { crm: CrmStore };

function fail(state: StoreResult<unknown>['state']): SalesResult {
  if (state === 'absent') return { status: 503, body: { ok: false, configured: false, reason: 'CRM storage is not configured.', detail: 'schema_absent' } };
  return { status: 503, body: { ok: false, configured: false, reason: 'CRM storage could not be read.', detail: 'read_failed' } };
}

function gate(ctx: DeskCtx): SalesResult | null {
  if (!ctx.enabled) return NOT_FOUND;
  if (!ctx.access.portals.includes('sales')) return NOT_FOUND;
  if (accountScopeFor(ctx.access) === 'none') return NOT_FOUND;
  if (!normalizeEmail(ctx.access.email ?? ctx.identity.email)) return { status: 403, body: { ok: false, reason: 'Your sign-in has no confirmed address.' } };
  return null;
}

function me(ctx: DeskCtx): string {
  return normalizeEmail(ctx.access.email ?? ctx.identity.email) as string;
}

function actor(ctx: DeskCtx): string {
  return ctx.identity.userId ?? me(ctx);
}

export async function visibleAccounts(ctx: DeskCtx): Promise<Account[] | SalesResult> {
  const res = await ctx.crm.listAccounts(BRAND, { q: null, status: null });
  if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
  return filterAccountsForViewer(ctx.access, ctx.identity, res.value.filter((row) => row.brand === BRAND));
}

function isResult(value: unknown): value is SalesResult {
  return !!value && typeof value === 'object' && 'status' in value && 'body' in value && !Array.isArray(value);
}

export function isDeskTab(value: unknown): value is DeskTab {
  return typeof value === 'string' && (DESK_TABS as readonly string[]).includes(value);
}

export async function handleDeskRead(ctx: DeskCtx, tab: unknown): Promise<SalesResult> {
  const g = gate(ctx);
  if (g) return g;
  if (!isDeskTab(tab)) return { status: 400, body: { ok: false, reason: 'Unknown tab.' } };
  const accounts = await visibleAccounts(ctx);
  if (isResult(accounts)) return accounts;
  const ids = new Set(accounts.map((row) => row.id));
  const nameOf = new Map(accounts.map((row) => [row.id, row.displayName]));
  const scope = accountScopeFor(ctx.access);
  const accountList = accounts.map((row) => ({ id: row.id, displayName: row.displayName }));

  if (tab === 'pipeline') {
    const res = await ctx.crm.listOpportunities(BRAND);
    if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
    const rows = res.value
      .filter((row) => row.brand === BRAND && ids.has(row.accountId))
      .map((row) => ({
        id: row.id,
        accountId: row.accountId,
        accountName: nameOf.get(row.accountId) ?? '',
        name: row.name,
        stage: row.stage,
        stageLabel: STAGE_LABEL[row.stage] ?? row.stage,
        forecastCents: row.forecastCents,
        expectedCloseOn: row.expectedCloseOn,
        nextAction: row.nextAction,
        nextActionOn: row.nextActionOn,
      }));
    return { status: 200, body: { ok: true, tab, scope, rows, accounts: accountList, stages: OPPORTUNITY_STAGES, forecastNote: 'Forecast, not invoiced revenue. Nabis invoices.' } };
  }
  if (tab === 'tasks') {
    const res = await ctx.crm.listTasks(BRAND, 'open');
    if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
    const mine = new Set([actor(ctx).toLowerCase(), me(ctx)]);
    const rows = res.value
      .filter((row) => row.brand === BRAND && (row.accountId ? ids.has(row.accountId) : scope === 'all' || mine.has((row.ownerActor ?? '').toLowerCase())))
      .map((row) => ({ id: row.id, accountId: row.accountId, accountName: row.accountId ? nameOf.get(row.accountId) ?? '' : '', title: row.title, dueOn: row.dueOn, status: row.status }))
      .sort((a, b) => (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999'));
    return { status: 200, body: { ok: true, tab, scope, rows, accounts: accountList } };
  }
  if (tab === 'contacts') {
    const res = await ctx.crm.listContacts(BRAND, null);
    if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
    const rows = res.value
      .filter((row) => row.brand === BRAND && ids.has(row.accountId))
      .map((row) => ({ id: row.id, accountId: row.accountId, accountName: nameOf.get(row.accountId) ?? '', name: row.name, title: row.title, email: row.preference === 'do_not_contact' ? null : row.email, phone: row.preference === 'do_not_contact' ? null : row.phone, preference: row.preference }));
    return { status: 200, body: { ok: true, tab, scope, rows, accounts: accountList } };
  }
  if (tab === 'notes') {
    const res = await ctx.crm.listNotes(BRAND, null);
    if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
    const rows = res.value
      .filter((row) => row.brand === BRAND && ids.has(row.accountId))
      .map((row) => ({ id: row.id, accountId: row.accountId, accountName: nameOf.get(row.accountId) ?? '', body: row.body, createdAt: row.createdAt }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 200);
    return { status: 200, body: { ok: true, tab, scope, rows, accounts: accountList } };
  }
  if (tab === 'batches') {
    // Released batches only: what a rep can offer. No lab file paths.
    const res = await ctx.crm.listBatches(BRAND);
    if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
    const rows = res.value
      .filter((row) => row.brand === BRAND && row.released)
      .map((row) => ({ id: row.id, product: PRODUCTS.find((p) => p.slug === row.productId)?.name ?? row.productId, batchNumber: row.batchNumber, labName: row.labName, testedOn: row.testedOn, releasedAt: row.releasedAt }))
      .sort((a, b) => (b.releasedAt ?? '').localeCompare(a.releasedAt ?? ''));
    return { status: 200, body: { ok: true, tab, scope, rows } };
  }
  // prospects
  const rows = accounts
    .filter((row) => row.status === 'prospect')
    .map((row) => ({ id: row.id, displayName: row.displayName, city: row.city, county: row.county, assignedRep: scope === 'all' ? row.assignedRep : undefined, leadSource: row.leadSource }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
  return { status: 200, body: { ok: true, tab, scope, rows } };
}

function writeCheck(request: Request): SalesResult | null {
  if (request.headers.get('x-cedargrowth-portal') !== '1') return { status: 403, body: { ok: false, reason: 'Request was rejected.' } };
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return { status: 403, body: { ok: false, reason: 'Request was rejected.' } };
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return { status: 403, body: { ok: false, reason: 'Request was rejected.' } };
  return null;
}

async function readBody(request: Request): Promise<Record<string, unknown> | SalesResult> {
  const text = await request.text().catch(() => '');
  if (text.length > 20_000) return { status: 413, body: { ok: false, reason: 'Request was too large.' } };
  try {
    const v = JSON.parse(text);
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    // fall through
  }
  return { status: 400, body: { ok: false, reason: 'Request could not be read.' } };
}

function str(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  return v && v.length <= max ? v : null;
}

const NOT_YOURS: SalesResult = { status: 404, body: { ok: false, reason: 'That account is not one of yours.' } };

export async function handleDeskWrite(ctx: DeskCtx): Promise<SalesResult> {
  const g = gate(ctx);
  if (g) return g;
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readBody(ctx.request);
  if (isResult(body)) return body;
  const accounts = await visibleAccounts(ctx);
  if (isResult(accounts)) return accounts;
  const ids = new Set(accounts.map((row) => row.id));
  const scope = accountScopeFor(ctx.access);
  const action = body.action;

  if (action === 'add_prospect') {
    const displayName = str(body.displayName, 160);
    if (!displayName) return { status: 400, body: { ok: false, reason: 'Enter the store name.' } };
    const city = body.city === undefined || body.city === null || body.city === '' ? null : str(body.city, 120);
    if (body.city && !city) return { status: 400, body: { ok: false, reason: 'City is too long.' } };
    // A rep's prospect is assigned to them. A manager or admin may name the rep.
    const assignedRep = scope === 'own' ? me(ctx) : normalizeEmail(body.assignedRep) ?? me(ctx);
    const res = await ctx.crm.createAccount(BRAND, actor(ctx), { displayName, status: 'prospect', city, notes: '', assignedRep });
    if (res.state !== 'ok') return res.state === 'rejected' ? { status: 400, body: { ok: false, reason: 'The prospect could not be saved.' } } : fail(res.state === 'missing' ? 'unavailable' : res.state);
    return { status: 201, body: { ok: true, id: res.value.id } };
  }

  const accountId = parseUuid(body.accountId);
  if (action === 'add_note') {
    if (!accountId || !ids.has(accountId)) return NOT_YOURS;
    const text = str(body.body, 4000);
    if (!text) return { status: 400, body: { ok: false, reason: 'Write a note.' } };
    const res = await ctx.crm.createNote(BRAND, actor(ctx), { accountId, body: text });
    if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
    return { status: 201, body: { ok: true, id: res.value.id } };
  }
  if (action === 'add_contact') {
    if (!accountId || !ids.has(accountId)) return NOT_YOURS;
    const parsed = parseContactWrite({ ...body, accountId }, 'create');
    if (!parsed.ok) return { status: 400, body: { ok: false, reason: parsed.reason } };
    const res = await ctx.crm.createContact(BRAND, actor(ctx), { ...parsed.value, accountId, name: parsed.value.name as string });
    if (res.state !== 'ok') return res.state === 'rejected' ? { status: 400, body: { ok: false, reason: 'The contact could not be saved.' } } : fail(res.state === 'missing' ? 'unavailable' : res.state);
    return { status: 201, body: { ok: true, id: res.value.id } };
  }
  if (action === 'add_task') {
    if (!accountId || !ids.has(accountId)) return NOT_YOURS;
    const title = str(body.title, 160);
    if (!title) return { status: 400, body: { ok: false, reason: 'Enter what needs doing.' } };
    const dueOn = body.dueOn === undefined || body.dueOn === null || body.dueOn === '' ? null : typeof body.dueOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dueOn) ? body.dueOn : undefined;
    if (dueOn === undefined) return { status: 400, body: { ok: false, reason: 'The due date could not be read.' } };
    const res = await ctx.crm.createTask(BRAND, actor(ctx), { accountId, title, dueOn, status: 'open', ownerActor: actor(ctx) });
    if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
    return { status: 201, body: { ok: true, id: res.value.id } };
  }
  if (action === 'complete_task') {
    const taskId = parseUuid(body.taskId);
    if (!taskId) return { status: 400, body: { ok: false, reason: 'Task not found.' } };
    const tasks = await ctx.crm.listTasks(BRAND, 'open');
    if (tasks.state !== 'ok') return fail(tasks.state === 'rejected' || tasks.state === 'missing' ? 'unavailable' : tasks.state);
    const task = tasks.value.find((row) => row.id === taskId && row.brand === BRAND);
    const mine = new Set([actor(ctx).toLowerCase(), me(ctx)]);
    const allowed = task && (task.accountId ? ids.has(task.accountId) : scope === 'all' || mine.has((task.ownerActor ?? '').toLowerCase()));
    if (!task || !allowed) return { status: 404, body: { ok: false, reason: 'Task not found.' } };
    const res = await ctx.crm.updateTask(BRAND, actor(ctx), taskId, { status: 'done' });
    if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
    return { status: 200, body: { ok: true } };
  }
  if (action === 'add_deal') {
    if (!accountId || !ids.has(accountId)) return NOT_YOURS;
    const name = str(body.name, 160);
    if (!name) return { status: 400, body: { ok: false, reason: 'Name the deal.' } };
    const stage = (OPPORTUNITY_STAGES as readonly string[]).includes(String(body.stage)) ? (body.stage as OpportunityStage) : 'lead';
    if (stage === 'won' || stage === 'lost') return { status: 400, body: { ok: false, reason: 'A new deal starts open.' } };
    const res = await ctx.crm.createOpportunity(BRAND, actor(ctx), { accountId, name, stage });
    if (res.state !== 'ok') return res.state === 'rejected' ? { status: 400, body: { ok: false, reason: 'The deal could not be saved.' } } : fail(res.state === 'missing' ? 'unavailable' : res.state);
    return { status: 201, body: { ok: true, id: res.value.id } };
  }
  if (action === 'move_deal') {
    const dealId = parseUuid(body.dealId);
    if (!dealId) return { status: 400, body: { ok: false, reason: 'Deal not found.' } };
    if (!(OPPORTUNITY_STAGES as readonly string[]).includes(String(body.stage))) return { status: 400, body: { ok: false, reason: 'That stage is not recognized.' } };
    const deals = await ctx.crm.listOpportunities(BRAND);
    if (deals.state !== 'ok') return fail(deals.state === 'rejected' || deals.state === 'missing' ? 'unavailable' : deals.state);
    const deal = deals.value.find((row) => row.id === dealId && row.brand === BRAND);
    if (!deal || !ids.has(deal.accountId)) return { status: 404, body: { ok: false, reason: 'Deal not found.' } };
    const res = await ctx.crm.updateOpportunity(BRAND, actor(ctx), dealId, { stage: body.stage as OpportunityStage });
    if (res.state !== 'ok') return res.state === 'rejected' ? { status: 400, body: { ok: false, reason: 'The deal could not be moved.' } } : fail(res.state === 'missing' ? 'unavailable' : res.state);
    return { status: 200, body: { ok: true } };
  }
  return { status: 400, body: { ok: false, reason: 'Unknown action.' } };
}
