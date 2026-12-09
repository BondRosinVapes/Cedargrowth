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
import { ALL_ACCOUNT_CAP, ALL_ROW_CAP, OWN_ACCOUNT_CAP, OWN_ROW_CAP, shownOf, type Shown } from '@/lib/crm/limits';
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
  if (!ctx.access.portals.includes('sales')) {
    if (ctx.access.portals.length > 0 || ctx.access.roles.length > 0) return { status: 403, body: { ok: false, reason: 'Not allowed' } };
    return NOT_FOUND;
  }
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

// Everything this viewer may see, loaded directly. A rep's own accounts are
// read by their address (paged in full up to OWN_ACCOUNT_CAP), never picked out
// of a capped recent list. Managers and admins read the brand up to
// ALL_ACCOUNT_CAP. The portal filter is applied last and is the authority: the
// query is only a narrowing step. `limit` says when a bound cut anything.
export async function visibleAccounts(ctx: DeskCtx): Promise<{ accounts: Account[]; limit: Shown } | SalesResult> {
  const scope = accountScopeFor(ctx.access);
  const keys = new Set<string>();
  for (const value of [me(ctx), ctx.identity.email, ctx.identity.repLabel]) {
    const k = typeof value === 'string' ? value.trim().toLowerCase() : '';
    if (k) keys.add(k);
  }
  const res = await ctx.crm.listAccountsPaged(BRAND, { reps: scope === 'all' ? null : Array.from(keys) }, scope === 'all' ? ALL_ACCOUNT_CAP : OWN_ACCOUNT_CAP);
  if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
  const accounts = filterAccountsForViewer(ctx.access, ctx.identity, res.value.rows.filter((row) => row.brand === BRAND));
  return { accounts, limit: shownOf(res.value, accounts.length) };
}

// One account by id, for the write paths. Independent of every list bound.
// true: this viewer may use it. false: not theirs or not there. A result: the
// store failed.
async function mayUseAccount(ctx: DeskCtx, accountId: string | null): Promise<boolean | SalesResult> {
  if (!accountId) return false;
  const res = await ctx.crm.readAccount(BRAND, accountId);
  if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
  return !!res.value && res.value.brand === BRAND && filterAccountsForViewer(ctx.access, ctx.identity, [res.value]).length === 1;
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
  const seen = await visibleAccounts(ctx);
  if (isResult(seen)) return seen;
  const { accounts, limit: accountLimit } = seen;
  const ids = new Set(accounts.map((row) => row.id));
  const nameOf = new Map(accounts.map((row) => [row.id, row.displayName]));
  const scope = accountScopeFor(ctx.access);
  const accountList = accounts.map((row) => ({ id: row.id, displayName: row.displayName }));
  // Child rows are read for exactly this viewer's accounts (a rep) or the whole
  // brand with a bound (manager, admin). Never from a global recent-100 list.
  const rowCap = scope === 'all' ? ALL_ROW_CAP : OWN_ROW_CAP;
  const scopeIds = scope === 'all' ? null : Array.from(ids);
  const limits = (list: Shown | null): Record<string, Shown> => ({ ...(list ? { rows: list } : {}), accounts: accountLimit });

  if (tab === 'pipeline') {
    const res = await ctx.crm.listScoped(BRAND, 'opportunities', { accountIds: scopeIds, cap: rowCap });
    if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
    const rows = res.value.rows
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
    return { status: 200, body: { ok: true, tab, scope, rows, accounts: accountList, stages: OPPORTUNITY_STAGES, forecastNote: 'Forecast, not invoiced revenue. Nabis invoices.', limits: limits(shownOf(res.value, rows.length)) } };
  }
  if (tab === 'tasks') {
    const mine = new Set([actor(ctx).toLowerCase(), me(ctx)]);
    const res = await ctx.crm.listScoped(BRAND, 'tasks', { accountIds: scopeIds, status: 'open', ownerActors: Array.from(new Set([actor(ctx), actor(ctx).toLowerCase(), me(ctx)])), cap: rowCap });
    if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
    const rows = res.value.rows
      .filter((row) => row.brand === BRAND && (row.accountId ? ids.has(row.accountId) : scope === 'all' || mine.has((row.ownerActor ?? '').toLowerCase())))
      .map((row) => ({ id: row.id, accountId: row.accountId, accountName: row.accountId ? nameOf.get(row.accountId) ?? '' : '', title: row.title, dueOn: row.dueOn, status: row.status }))
      .sort((a, b) => (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999'));
    return { status: 200, body: { ok: true, tab, scope, rows, accounts: accountList, limits: limits(shownOf(res.value, rows.length)) } };
  }
  if (tab === 'contacts') {
    const res = await ctx.crm.listScoped(BRAND, 'contacts', { accountIds: scopeIds, cap: rowCap });
    if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
    const rows = res.value.rows
      .filter((row) => row.brand === BRAND && ids.has(row.accountId))
      .map((row) => ({ id: row.id, accountId: row.accountId, accountName: nameOf.get(row.accountId) ?? '', name: row.name, title: row.title, email: row.preference === 'do_not_contact' ? null : row.email, phone: row.preference === 'do_not_contact' ? null : row.phone, preference: row.preference }));
    return { status: 200, body: { ok: true, tab, scope, rows, accounts: accountList, limits: limits(shownOf(res.value, rows.length)) } };
  }
  if (tab === 'notes') {
    const res = await ctx.crm.listScoped(BRAND, 'notes', { accountIds: scopeIds, cap: rowCap });
    if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
    const rows = res.value.rows
      .filter((row) => row.brand === BRAND && ids.has(row.accountId))
      .map((row) => ({ id: row.id, accountId: row.accountId, accountName: nameOf.get(row.accountId) ?? '', body: row.body, createdAt: row.createdAt }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 200);
    return { status: 200, body: { ok: true, tab, scope, rows, accounts: accountList, limits: limits({ shown: rows.length, total: res.value.total ?? rows.length, truncated: res.value.truncated || (res.value.rows.length > rows.length) }) } };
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
  return { status: 200, body: { ok: true, tab, scope, rows, limits: { accounts: accountLimit } } };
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
    const mayUse = await mayUseAccount(ctx, accountId);
    if (isResult(mayUse)) return mayUse;
    if (!mayUse || !accountId) return NOT_YOURS;
    const text = str(body.body, 4000);
    if (!text) return { status: 400, body: { ok: false, reason: 'Write a note.' } };
    const res = await ctx.crm.createNote(BRAND, actor(ctx), { accountId, body: text });
    if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
    return { status: 201, body: { ok: true, id: res.value.id } };
  }
  if (action === 'add_contact') {
    const mayUse = await mayUseAccount(ctx, accountId);
    if (isResult(mayUse)) return mayUse;
    if (!mayUse || !accountId) return NOT_YOURS;
    const parsed = parseContactWrite({ ...body, accountId }, 'create');
    if (!parsed.ok) return { status: 400, body: { ok: false, reason: parsed.reason } };
    const res = await ctx.crm.createContact(BRAND, actor(ctx), { ...parsed.value, accountId, name: parsed.value.name as string });
    if (res.state !== 'ok') return res.state === 'rejected' ? { status: 400, body: { ok: false, reason: 'The contact could not be saved.' } } : fail(res.state === 'missing' ? 'unavailable' : res.state);
    return { status: 201, body: { ok: true, id: res.value.id } };
  }
  if (action === 'add_task') {
    const mayUse = await mayUseAccount(ctx, accountId);
    if (isResult(mayUse)) return mayUse;
    if (!mayUse || !accountId) return NOT_YOURS;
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
    const found = await ctx.crm.readById(BRAND, 'tasks', taskId);
    if (found.state !== 'ok') return fail(found.state === 'rejected' || found.state === 'missing' ? 'unavailable' : found.state);
    const task = found.value && found.value.brand === BRAND && found.value.status === 'open' ? found.value : null;
    const mine = new Set([actor(ctx).toLowerCase(), me(ctx)]);
    let allowed: boolean | SalesResult = false;
    if (task) allowed = task.accountId ? await mayUseAccount(ctx, task.accountId) : scope === 'all' || mine.has((task.ownerActor ?? '').toLowerCase());
    if (isResult(allowed)) return allowed;
    if (!task || !allowed) return { status: 404, body: { ok: false, reason: 'Task not found.' } };
    const res = await ctx.crm.updateTask(BRAND, actor(ctx), taskId, { status: 'done' });
    if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
    return { status: 200, body: { ok: true } };
  }
  if (action === 'add_deal') {
    const mayUse = await mayUseAccount(ctx, accountId);
    if (isResult(mayUse)) return mayUse;
    if (!mayUse || !accountId) return NOT_YOURS;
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
    const found = await ctx.crm.readById(BRAND, 'opportunities', dealId);
    if (found.state !== 'ok') return fail(found.state === 'rejected' || found.state === 'missing' ? 'unavailable' : found.state);
    const deal = found.value && found.value.brand === BRAND ? found.value : null;
    const mayMove = deal ? await mayUseAccount(ctx, deal.accountId) : false;
    if (isResult(mayMove)) return mayMove;
    if (!deal || !mayMove) return { status: 404, body: { ok: false, reason: 'Deal not found.' } };
    const res = await ctx.crm.updateOpportunity(BRAND, actor(ctx), dealId, { stage: body.stage as OpportunityStage });
    if (res.state !== 'ok') return res.state === 'rejected' ? { status: 400, body: { ok: false, reason: 'The deal could not be moved.' } } : fail(res.state === 'missing' ? 'unavailable' : res.state);
    return { status: 200, body: { ok: true } };
  }
  return { status: 400, body: { ok: false, reason: 'Unknown action.' } };
}
