// Request handlers for /api/sales/*. Pure apart from the injected store, so the
// selftest drives them with fixtures. Every handler:
// - returns 404 when the portals flag is off or there is no portal session;
// - checks the portal and role before reading anything;
// - filters to the viewer's own accounts when their scope is 'own';
// - requires a same-origin marker header on writes.

import { createHash } from 'node:crypto';
import { accountScopeFor, canOpenPortal, canSetTargets, type PortalAccess } from '@/lib/portals/access';
import { denyUnlessAdmin } from '@/lib/portals/adminOnly';
import { normalizeEmail } from '@/lib/portals/model';
import { filterAccountsForViewer, type RepIdentity } from '@/lib/portals/ownership';
import type { StoreResult } from '@/lib/crm/store';
import { ACCOUNT_STAGE_LABEL, nextActionFor, planUpdate, type AccountStage } from './stages';
import { buildToday, type PortalAccount } from './today';
import { findOpportunities, rankStores, tierFor, whyLine, momentum, type StoreMetrics } from './market';
import { AUTO_APPROVAL_ENABLED, suggestPriority } from './thresholds';
import { activeCuts } from './cuts';
import type { SignoffStore } from './signoffStore';
import { crossoverRecipients, inContactFor, ownerConflict } from './crossover';
import { isSeedKind, normalizeLicense, parseSeedFile } from './seedParsers';
import type { SalesStore } from './store';

export type SalesResult = { status: number; body: Record<string, unknown> };

export type SalesCtx = {
  enabled: boolean;
  access: PortalAccess;
  identity: RepIdentity;
  request: Request;
  store: SalesStore;
  today: string;
  env?: Record<string, string | undefined>;
  signedIn?: boolean;
};

export const PORTAL_WRITE_HEADER = 'x-cedargrowth-portal';
const MAX_IMPORT_BYTES = 3_000_000;
const NOT_FOUND: SalesResult = { status: 404, body: { ok: false, reason: 'Not found' } };

export function storeFail(state: StoreResult<unknown>['state']): SalesResult {
  if (state === 'absent') return { status: 503, body: { ok: false, configured: false, reason: 'Sales data is not set up yet (migration 0150 is not applied).', detail: 'schema_absent' } };
  return { status: 503, body: { ok: false, configured: false, reason: 'Sales data could not be read.', detail: 'read_failed' } };
}

export function salesGate(ctx: SalesCtx): SalesResult | null {
  if (!ctx.enabled) return NOT_FOUND;
  if (!canOpenPortal(ctx.access, 'sales') && !ctx.access.isAdmin) {
    if (ctx.access.portals.length > 0 || ctx.access.roles.length > 0) return { status: 403, body: { ok: false, reason: 'Not allowed' } };
    return NOT_FOUND;
  }
  if (!normalizeEmail(ctx.access.email ?? ctx.identity.email)) return { status: 403, body: { ok: false, reason: 'Your sign-in has no confirmed address.' } };
  return null;
}

// Portal list and export only. No session is 401. A signed-in caller who
// cannot open Sales still gets 403 from salesGate. Other sales routes stay
// 404 when there is no session.
export function portalAuthGate(ctx: SalesCtx): SalesResult | null {
  if (!ctx.enabled) return NOT_FOUND;
  const identified = ctx.signedIn === true
    || !!normalizeEmail(ctx.access.email ?? ctx.identity.email)
    || ctx.access.portals.length > 0
    || ctx.access.roles.length > 0
    || ctx.access.isAdmin;
  if (!identified) return { status: 401, body: { ok: false, reason: 'Sign in required.' } };
  return salesGate(ctx);
}

// Anyone signed in to a portal may use the chat and its request tabs. Unknown or anonymous: 401; a signed-in
// person with no portal: 403. Flag off: 404.
export function chatGate(ctx: SalesCtx): SalesResult | null {
  if (!ctx.enabled) return { status: 404, body: { ok: false, reason: 'Not found' } };
  const email = (ctx.access.email ?? ctx.identity.email ?? '').trim();
  const identified = ctx.signedIn === true || !!email || ctx.access.portals.length > 0 || ctx.access.isAdmin;
  if (!identified) return { status: 401, body: { ok: false, reason: 'Sign in required.' } };
  if (ctx.access.portals.length === 0 && !ctx.access.isAdmin) return { status: 403, body: { ok: false, reason: 'Not allowed' } };
  return null;
}

export function adminGate(ctx: SalesCtx): SalesResult | null {
  const denied = denyUnlessAdmin(ctx.enabled, ctx.access);
  if (denied) return denied;
  if (!normalizeEmail(ctx.access.email ?? ctx.identity.email)) return { status: 403, body: { ok: false, reason: 'Your sign-in has no confirmed address.' } };
  return null;
}

export function writeCheck(request: Request): SalesResult | null {
  if (request.headers.get(PORTAL_WRITE_HEADER) !== '1') return { status: 403, body: { ok: false, reason: 'Request was rejected.' } };
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return { status: 403, body: { ok: false, reason: 'Request was rejected.' } };
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return { status: 403, body: { ok: false, reason: 'Request was rejected.' } };
  return null;
}

export async function readJson(request: Request, limit = 20_000): Promise<Record<string, unknown> | SalesResult> {
  const len = Number(request.headers.get('content-length') || 0);
  if (len > limit) return { status: 413, body: { ok: false, reason: 'Request was too large.' } };
  let text: string;
  try {
    text = await request.text();
  } catch {
    return { status: 400, body: { ok: false, reason: 'Request could not be read.' } };
  }
  if (text.length > limit) return { status: 413, body: { ok: false, reason: 'Request was too large.' } };
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : { status: 400, body: { ok: false, reason: 'Request could not be read.' } };
  } catch {
    return { status: 400, body: { ok: false, reason: 'Request could not be read.' } };
  }
}

export function isResult(value: unknown): value is SalesResult {
  return !!value && typeof value === 'object' && 'status' in value && 'body' in value;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function me(ctx: SalesCtx): string {
  return normalizeEmail(ctx.access.email ?? ctx.identity.email) as string;
}

export function visibleAccounts(ctx: SalesCtx, accounts: readonly PortalAccount[]): PortalAccount[] {
  const rows = accounts.map((row) => ({ ...row, brand: 'cedargrowth' as const }));
  return filterAccountsForViewer(ctx.access, ctx.identity, rows);
}

export function metricsByLicense(metrics: readonly StoreMetrics[]): Map<string, StoreMetrics> {
  const map = new Map<string, StoreMetrics>();
  for (const m of metrics) {
    const key = normalizeLicense(m.license);
    if (key) map.set(key, m);
  }
  return map;
}

// Market data is optional for every Sales view: absent or unpublished means
// "no reviewed market data", never a failure.
async function readMetrics(store: SalesStore): Promise<StoreMetrics[]> {
  const res = await store.latestMetrics();
  return res.state === 'ok' ? res.value : [];
}

export async function handleToday(ctx: SalesCtx): Promise<SalesResult> {
  const gate = salesGate(ctx);
  if (gate) return gate;
  const scope = accountScopeFor(ctx.access);
  const [accountsRes, alertsRes, metrics] = await Promise.all([ctx.store.listAccounts(), ctx.store.listAlerts(200), readMetrics(ctx.store)]);
  if (accountsRes.state !== 'ok') return storeFail(accountsRes.state);
  const mine = visibleAccounts(ctx, accountsRes.value);
  const byLicense = metricsByLicense(metrics);
  const accounts = mine.map((row) => {
    const m = row.licenseRef ? byLicense.get(normalizeLicense(row.licenseRef) ?? '') ?? null : null;
    return {
      id: row.id,
      displayName: row.displayName,
      city: row.city,
      assignedRep: scope === 'all' ? row.assignedRep : undefined,
      stage: row.accountStage,
      stageLabel: row.accountStage ? ACCOUNT_STAGE_LABEL[row.accountStage] : 'Not set',
      nextAction: nextActionFor(row.accountStage, row.nextStep),
      followUpOn: row.followUpOn,
      wave: row.wave,
      priority: row.priority,
      lastTouchAt: row.lastTouchAt,
      tier: m ? tierFor(m) : null,
      why: whyLine(m),
    };
  });
  const alerts = alertsRes.state === 'ok' ? alertsRes.value : [];
  const inContact = scope === 'all'
    ? alerts.filter((a) => a.delivery !== 'acknowledged').map((a) => ({ accountId: a.accountId, accountLabel: a.accountLabel, otherRep: a.otherRep, workingRep: a.workingRep, since: a.detectedOn, reason: a.reason }))
    : inContactFor(me(ctx), alerts);
  return {
    status: 200,
    body: {
      ok: true,
      configured: true,
      scope,
      today: buildToday(mine, ctx.today),
      accounts,
      inContact,
      alertsReadable: alertsRes.state === 'ok',
      marketReviewed: metrics.length > 0,
    },
  };
}

export async function handleUpdate(ctx: SalesCtx): Promise<SalesResult> {
  const gate = salesGate(ctx);
  if (gate) return gate;
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request);
  if (isResult(body)) return body;
  const accountId = typeof body.accountId === 'string' ? body.accountId : '';
  if (!UUID.test(accountId)) return { status: 400, body: { ok: false, reason: 'Pick an account.' } };
  let currentStage: AccountStage | null = null;
  if (ctx.store.accountCore) {
    const core = await ctx.store.accountCore(accountId);
    if (core.state !== 'ok') return storeFail(core.state);
    if (core.value?.status === 'closed') return { status: 409, body: { ok: false, reason: 'That store is closed.' } };
    currentStage = core.value?.accountStage ?? null;
  }
  const plan = planUpdate(body, ctx.today, currentStage);
  if ('error' in plan) return { status: 400, body: { ok: false, reason: plan.error } };
  const scope = accountScopeFor(ctx.access);
  if (scope === 'none') return NOT_FOUND;
  const saved = await ctx.store.salesUpdate({
    accountId,
    actorId: ctx.identity.userId ?? me(ctx),
    actorEmail: me(ctx),
    enforceOwner: scope === 'own',
    detectCrossover: scope === 'own',
    channel: plan.channel,
    outcome: plan.outcome,
    summary: plan.summary,
    note: plan.note,
    accountStage: plan.accountStage,
    followUpOn: plan.followUpOn,
    nextStep: plan.nextStep,
    recipients: crossoverRecipients(ctx.env),
  });
  if (saved.state !== 'ok') return saved.state === 'rejected' ? { status: 400, body: { ok: false, reason: 'The update was refused.' } } : storeFail(saved.state);
  if (!saved.value.ok) return { status: 404, body: { ok: false, reason: 'That account is not one of yours.' } };
  return {
    status: 200,
    body: {
      ok: true,
      summary: plan.summary,
      stage: plan.accountStage,
      followUpOn: plan.followUpOn,
      nextStep: plan.nextStep,
      crossover: saved.value.crossover ? { otherRep: saved.value.crossover.otherRep, alerted: 'Nick and Gary (queued; email is not configured)' } : null,
    },
  };
}

// Before contacting a store: is it already someone else's? Exact license only,
// so this cannot be used to browse other reps' books.
export async function handleContactCheck(ctx: SalesCtx): Promise<SalesResult> {
  const gate = salesGate(ctx);
  if (gate) return gate;
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request);
  if (isResult(body)) return body;
  const license = normalizeLicense(body.license);
  if (!license) return { status: 400, body: { ok: false, reason: 'Enter the store license number.' } };
  const found = await ctx.store.findByLicense(license);
  if (found.state !== 'ok') return storeFail(found.state);
  if (!found.value) return { status: 200, body: { ok: true, status: 'not_found' } };
  const other = ownerConflict(me(ctx), found.value.assignedRep);
  if (!found.value.assignedRep) return { status: 200, body: { ok: true, status: 'unassigned' } };
  if (!other) return { status: 200, body: { ok: true, status: 'yours', accountId: found.value.id } };
  if (body.record === true) {
    const rec = await ctx.store.recordContactAttempt(found.value.id, me(ctx), crossoverRecipients(ctx.env));
    if (rec.state !== 'ok') return storeFail(rec.state === 'missing' || rec.state === 'rejected' ? 'unavailable' : rec.state);
    return { status: 200, body: { ok: true, status: 'other_rep', otherRep: other, recorded: true, alerted: 'Nick and Gary (queued; email is not configured)' } };
  }
  return { status: 200, body: { ok: true, status: 'other_rep', otherRep: other, recorded: false } };
}

// A store counts as worked once someone has touched it or moved it past target.
export function workedLicenses(accounts: readonly PortalAccount[]): Set<string> {
  const worked = new Set<string>();
  for (const row of accounts) {
    const key = normalizeLicense(row.licenseRef);
    if (key && (row.lastTouchAt || (row.accountStage && row.accountStage !== 'target'))) worked.add(key);
  }
  return worked;
}

// `signoff` is optional: without it (or before 0153 is applied) the built-in
// proposal applies. With it, the manager's suggestions use the version recorded
// on the Threshold sign-off screen, so there is one set of cut points.
export async function handleMarket(ctx: SalesCtx & { signoff?: SignoffStore }): Promise<SalesResult> {
  const gate = salesGate(ctx);
  if (gate) return gate;
  const scope = accountScopeFor(ctx.access);
  const [accountsRes, metricsRes] = await Promise.all([ctx.store.listAccounts(), ctx.store.latestMetrics()]);
  if (accountsRes.state !== 'ok') return storeFail(accountsRes.state);
  const metrics = metricsRes.state === 'ok' ? metricsRes.value : [];
  const accounts = visibleAccounts(ctx, accountsRes.value);
  const byLicense = metricsByLicense(metrics);
  if (scope !== 'all') {
    // A rep sees their own accounts ranked. Dollar figures are shown to
    // everyone (Gary, 2026-12-10). Still no other reps' stores.
    const ranked = accounts
      .map((row) => {
        const m = row.licenseRef ? byLicense.get(normalizeLicense(row.licenseRef) ?? '') ?? null : null;
        return { accountId: row.id, displayName: row.displayName, city: row.city, priority: row.priority, tier: tierFor(m), why: whyLine(m), trend: m ? momentum(m.rosinLast3K, m.rosinPrior3K).trend : 'unknown', rosinK: m?.rosinLookbackK ?? null, vapeK: m?.vapeLookbackK ?? null, rosinRank: m?.rosinRank ?? null, vapeRank: m?.vapeRank ?? null };
      })
      .sort((a, b) => a.tier - b.tier || a.displayName.localeCompare(b.displayName));
    return { status: 200, body: { ok: true, scope, marketReviewed: metrics.length > 0, ranked } };
  }
  const accountByLicense = new Map<string, PortalAccount>();
  for (const row of accounts) {
    const key = normalizeLicense(row.licenseRef);
    if (key) accountByLicense.set(key, row);
  }
  const worked = workedLicenses(accounts);
  const active = await activeCuts(ctx.signoff);
  const ranked = rankStores(metrics, active.market).slice(0, 300).map((r) => {
    const m = byLicense.get(normalizeLicense(r.license) ?? '');
    const account = accountByLicense.get(normalizeLicense(r.license) ?? '') ?? null;
    const suggestion = account ? suggestPriority(account.wave, 'independent', m ?? null, active.cuts) : null;
    return {
      ...r,
      rosinK: m?.rosinLookbackK ?? null,
      vapeK: m?.vapeLookbackK ?? null,
      rosinRank: m?.rosinRank ?? null,
      vapeRank: m?.vapeRank ?? null,
      account: account ? { id: account.id, displayName: account.displayName, assignedRep: account.assignedRep, wave: account.wave, priority: account.priority, prioritySource: account.prioritySource, stage: account.accountStage } : null,
      suggestedPriority: suggestion?.priority ?? null,
      suggestionReasons: suggestion?.reasons ?? [],
    };
  });
  return {
    status: 200,
    body: {
      ok: true,
      scope,
      marketReviewed: metrics.length > 0,
      period: metrics[0]?.periodEndMonth ?? null,
      autoApproval: AUTO_APPROVAL_ENABLED,
      thresholds: active.cuts,
      thresholdVersion: active.version,
      thresholdSource: active.source,
      ranked,
      opportunities: findOpportunities(metrics, worked, 25, active.market),
    },
  };
}

export async function handleSetPriority(ctx: SalesCtx): Promise<SalesResult> {
  const gate = salesGate(ctx);
  if (gate) return gate;
  if (!canSetTargets(ctx.access)) return { status: 403, body: { ok: false, reason: 'Only the sales manager or an admin sets wave and priority.' } };
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request);
  if (isResult(body)) return body;
  const accountId = typeof body.accountId === 'string' ? body.accountId : '';
  if (!UUID.test(accountId)) return { status: 400, body: { ok: false, reason: 'Pick an account.' } };
  const wave = body.wave === null || body.wave === undefined ? null : body.wave;
  if (wave !== null && wave !== 1 && wave !== 2 && wave !== 3) return { status: 400, body: { ok: false, reason: 'Wave must be 1, 2 or 3.' } };
  const priority = body.priority === null || body.priority === undefined ? null : body.priority;
  if (priority !== null && priority !== 'A' && priority !== 'B' && priority !== 'C' && priority !== 'verify_open') return { status: 400, body: { ok: false, reason: 'Priority must be A, B or C.' } };
  const saved = await ctx.store.setPriority(accountId, wave as 1 | 2 | 3 | null, priority as string | null, me(ctx));
  if (saved.state !== 'ok') return saved.state === 'rejected' ? { status: 400, body: { ok: false, reason: 'The change was refused.' } } : storeFail(saved.state);
  if (!saved.value) return { status: 404, body: { ok: false, reason: 'Account not found.' } };
  return { status: 200, body: { ok: true, source: 'manual' } };
}

export async function handleAlerts(ctx: SalesCtx, method: 'GET' | 'POST'): Promise<SalesResult> {
  const gate = adminGate(ctx);
  if (gate) return gate;
  if (method === 'GET') {
    const res = await ctx.store.listAlerts(200);
    if (res.state !== 'ok') return storeFail(res.state);
    return { status: 200, body: { ok: true, alerts: res.value, delivery: 'Queued in the CRM only. Outbound email for alerts is not configured, so nothing is sent.' } };
  }
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request);
  if (isResult(body)) return body;
  const id = typeof body.id === 'string' ? body.id : '';
  if (!UUID.test(id)) return { status: 400, body: { ok: false, reason: 'Alert not found.' } };
  const res = await ctx.store.ackAlert(id, me(ctx));
  if (res.state !== 'ok') return storeFail(res.state);
  return { status: res.value ? 200 : 404, body: { ok: res.value } };
}

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export async function handleImports(ctx: SalesCtx, method: 'GET' | 'POST'): Promise<SalesResult> {
  const gate = adminGate(ctx);
  if (gate) return gate;
  if (method === 'GET') {
    const [runs, review] = await Promise.all([ctx.store.listSeedRuns(50), ctx.store.reviewOpen(200)]);
    if (runs.state !== 'ok') return storeFail(runs.state);
    return { status: 200, body: { ok: true, runs: runs.value, review: review.state === 'ok' ? review.value : [] } };
  }
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request, MAX_IMPORT_BYTES);
  if (isResult(body)) return body;
  if (!isSeedKind(body.kind)) return { status: 400, body: { ok: false, reason: 'Pick which file this is.' } };
  const sourceTag = typeof body.sourceTag === 'string' ? body.sourceTag.trim().toLowerCase() : '';
  if (!/^[a-z0-9_:-]{3,80}$/.test(sourceTag)) return { status: 400, body: { ok: false, reason: 'Source tag: 3 to 80 lowercase letters, digits, dash, underscore or colon.' } };
  const fileName = typeof body.fileName === 'string' ? body.fileName.trim().slice(0, 300) : '';
  if (!fileName) return { status: 400, body: { ok: false, reason: 'File name is missing.' } };
  if (/\.html?$/i.test(fileName)) return { status: 400, body: { ok: false, reason: 'The prototype page is not imported.' } };
  const content = typeof body.content === 'string' ? body.content : '';
  if (!content) return { status: 400, body: { ok: false, reason: 'The file is empty.' } };
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    return { status: 400, body: { ok: false, reason: 'The file is not JSON.' } };
  }
  const parsed = parseSeedFile(body.kind, data);
  if ('error' in parsed) return { status: 400, body: { ok: false, reason: parsed.error } };
  const staged = await ctx.store.stageSeed({
    kind: body.kind,
    sourceTag,
    provenance: 'unconfirmed',
    sha256: sha256Hex(content),
    fileName,
    uploadedBy: me(ctx),
    stats: { dropped: parsed.dropped, stripped: parsed.stripped, ...parsed.meta },
    rows: parsed.rows,
  });
  if (staged.state === 'rejected') return { status: 409, body: { ok: false, reason: 'This exact file was already staged.' } };
  if (staged.state !== 'ok') return storeFail(staged.state);
  return {
    status: 201,
    body: {
      ok: true,
      runId: staged.value,
      rows: parsed.rows.length,
      dropped: parsed.dropped,
      stripped: parsed.stripped,
      next: body.kind === 'store_sales'
        ? 'Staged and hidden. Someone other than you must confirm it is an official Hoodie share or MCP pull, then someone other than you publishes it.'
        : 'Staged. Someone other than you must publish it. Rows that do not match exactly one account go to the review queue.',
    },
  };
}

export async function handleImportAction(ctx: SalesCtx): Promise<SalesResult> {
  const gate = adminGate(ctx);
  if (gate) return gate;
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request);
  if (isResult(body)) return body;
  const runId = typeof body.runId === 'string' ? body.runId : '';
  if (!UUID.test(runId)) return { status: 400, body: { ok: false, reason: 'Import not found.' } };
  const actor = me(ctx);
  if (body.action === 'confirm_provenance') {
    if (body.provenance !== 'hoodie_share' && body.provenance !== 'hoodie_mcp') return { status: 400, body: { ok: false, reason: 'Provenance must be an official Hoodie share or an MCP pull.' } };
    const res = await ctx.store.confirmProvenance(runId, body.provenance, actor);
    if (res.state === 'rejected') return { status: 409, body: { ok: false, reason: 'Refused: the uploader cannot confirm their own file, and only staged store-sales files take provenance.' } };
    if (res.state !== 'ok') return storeFail(res.state);
    return { status: 200, body: { ok: res.value } };
  }
  if (body.action === 'publish') {
    const res = await ctx.store.publishSeed(runId, actor);
    if (res.state === 'rejected') return { status: 409, body: { ok: false, reason: 'Refused: the uploader cannot publish their own file, and store sales need confirmed Hoodie provenance first.' } };
    if (res.state !== 'ok') return storeFail(res.state);
    return { status: 200, body: { ok: true, ...res.value } };
  }
  if (body.action === 'reject') {
    const res = await ctx.store.rejectSeed(runId, actor);
    if (res.state !== 'ok') return storeFail(res.state === 'rejected' ? 'unavailable' : res.state);
    return { status: 200, body: { ok: res.value } };
  }
  return { status: 400, body: { ok: false, reason: 'Unknown action.' } };
}

export async function handleReview(ctx: SalesCtx): Promise<SalesResult> {
  const gate = adminGate(ctx);
  if (gate) return gate;
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request);
  if (isResult(body)) return body;
  const id = typeof body.id === 'string' ? body.id : '';
  if (!UUID.test(id)) return { status: 400, body: { ok: false, reason: 'Review item not found.' } };
  const accountId = body.accountId === null || body.accountId === undefined || body.accountId === '' ? null : body.accountId;
  if (accountId !== null && (typeof accountId !== 'string' || !UUID.test(accountId))) return { status: 400, body: { ok: false, reason: 'Pick an existing account.' } };
  const res = await ctx.store.resolveReview(id, accountId as string | null, me(ctx));
  if (res.state !== 'ok') return res.state === 'rejected' ? { status: 409, body: { ok: false, reason: 'The item could not be resolved.' } } : storeFail(res.state);
  if (res.value !== 'ok') return { status: 409, body: { ok: false, reason: res.value === 'account_not_found' ? 'That account is not a CedarGrowth account.' : 'The item is already resolved.' } };
  return { status: 200, body: { ok: true } };
}
