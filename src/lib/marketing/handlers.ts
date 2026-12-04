// Request handlers for /api/marketing/*, slice M1. Pure apart from the
// injected stores, so the selftest drives them with fixtures.
//
// Access: the marketing coordinator (allowlist, empty until named) and admins.
// Nick, salespeople and Purchasing get 404. Flag off: 404.
//
// Reads: CedarGrowth accounts (search, home), contacts and marketing notes for
// one account. No Hoodie dollar figures ever leave this file.
//
// Writes: exactly two, through the existing CRM store: add a store contact and
// add a marketing note. There is no path here that changes an account's
// assigned rep, wave, priority or stage, or that touches a deal, a task, a
// visit or a sample. Unknown actions are refused.

import { canUseMarketing } from '@/lib/portals/access';
import { normalizeEmail } from '@/lib/portals/model';
import { parseContactWrite, parseNote, parseUuid } from '@/lib/crm/engine';
import type { CrmStore, StoreResult } from '@/lib/crm/store';
import { isResult, readJson, writeCheck, type SalesCtx, type SalesResult } from '@/lib/sales/handlers';
import { BRAND_CEDAR, listTwoRepIds, readMetrics } from './shared';
import { MARKETING_NOTE_PREFIX, bannedWording, buildFacets, buildHome, buildTargetRows, filterTargets, isMarketingNote, parseTargetQuery, stripMarketingPrefix, type TargetRow } from './model';
import { CHECKLISTS } from './checklists';
import type { MarketingStore } from './store';

export type MarketingCtx = SalesCtx & { crm: CrmStore; mkt: MarketingStore };

const NOT_FOUND: SalesResult = { status: 404, body: { ok: false, reason: 'Not found' } };

function fail(state: StoreResult<unknown>['state']): SalesResult {
  if (state === 'absent') return { status: 503, body: { ok: false, configured: false, reason: 'Account data is not set up yet.', detail: 'schema_absent' } };
  return { status: 503, body: { ok: false, configured: false, reason: 'Account data could not be read.', detail: 'read_failed' } };
}

export function marketingGate(ctx: MarketingCtx): SalesResult | null {
  if (!ctx.enabled) return NOT_FOUND;
  if (!canUseMarketing(ctx.access)) return NOT_FOUND;
  if (!normalizeEmail(ctx.access.email ?? ctx.identity.email)) return { status: 403, body: { ok: false, reason: 'Your sign-in has no confirmed address.' } };
  return null;
}

function me(ctx: MarketingCtx): string {
  return normalizeEmail(ctx.access.email ?? ctx.identity.email) as string;
}

function actor(ctx: MarketingCtx): string {
  return ctx.identity.userId ?? me(ctx);
}

async function loadRows(ctx: MarketingCtx): Promise<{ rows: TargetRow[]; marketReviewed: boolean } | SalesResult> {
  const [targets, metrics, twoReps] = await Promise.all([ctx.mkt.listTargets(), readMetrics(ctx.store), listTwoRepIds(ctx.store)]);
  if (targets.state !== 'ok') return fail(targets.state);
  const accounts = targets.value;
  return { rows: buildTargetRows(accounts, metrics, twoReps, ctx.today), marketReviewed: metrics.length > 0 };
}

const NEXT_SLICE = 'Events, the calendar, showcases, budtender sessions, trade shows and street teams arrive in the next slice. They need a database change that has not been approved yet.';

export async function handleHome(ctx: MarketingCtx): Promise<SalesResult> {
  const gate = marketingGate(ctx);
  if (gate) return gate;
  const loaded = await loadRows(ctx);
  if (isResult(loaded)) return loaded;
  return {
    status: 200,
    body: { ok: true, configured: true, marketReviewed: loaded.marketReviewed, home: buildHome(loaded.rows), schedule: { configured: false, reason: NEXT_SLICE }, checklists: CHECKLISTS },
  };
}

export async function handleTargets(ctx: MarketingCtx): Promise<SalesResult> {
  const gate = marketingGate(ctx);
  if (gate) return gate;
  const loaded = await loadRows(ctx);
  if (isResult(loaded)) return loaded;
  const query = parseTargetQuery(new URL(ctx.request.url).searchParams);
  const matched = filterTargets(loaded.rows, query);
  return {
    status: 200,
    body: { ok: true, configured: true, marketReviewed: loaded.marketReviewed, total: loaded.rows.length, matched: matched.length, shown: Math.min(matched.length, query.limit), rows: matched.slice(0, query.limit), facets: buildFacets(loaded.rows) },
  };
}

// One account: its row, its store contacts and its marketing notes.
export async function handleAccount(ctx: MarketingCtx): Promise<SalesResult> {
  const gate = marketingGate(ctx);
  if (gate) return gate;
  const id = parseUuid(new URL(ctx.request.url).searchParams.get('id'));
  if (!id) return { status: 404, body: { ok: false, reason: 'Account not found.' } };
  const loaded = await loadRows(ctx);
  if (isResult(loaded)) return loaded;
  const row = loaded.rows.find((r) => r.id === id);
  if (!row) return { status: 404, body: { ok: false, reason: 'Account not found.' } };
  const [contacts, notes] = await Promise.all([ctx.crm.listContacts(BRAND_CEDAR, id), ctx.crm.listNotes(BRAND_CEDAR, id)]);
  if (contacts.state !== 'ok') return fail(contacts.state === 'rejected' || contacts.state === 'missing' ? 'unavailable' : contacts.state);
  if (notes.state !== 'ok') return fail(notes.state === 'rejected' || notes.state === 'missing' ? 'unavailable' : notes.state);
  return {
    status: 200,
    body: {
      ok: true,
      account: row,
      // Do-not-contact people show no email or phone, as on the Sales desk.
      contacts: contacts.value
        .filter((c) => c.brand === BRAND_CEDAR && c.accountId === id)
        .map((c) => ({ id: c.id, name: c.name, title: c.title, email: c.preference === 'do_not_contact' ? null : c.email, phone: c.preference === 'do_not_contact' ? null : c.phone, preference: c.preference })),
      // Only notes written from Marketing. Sales notes are not shown here.
      notes: notes.value
        .filter((n) => n.brand === BRAND_CEDAR && n.accountId === id && isMarketingNote(n.body))
        .map((n) => ({ id: n.id, body: stripMarketingPrefix(n.body), actor: n.actor, createdAt: n.createdAt })),
    },
  };
}

// Recent marketing notes across accounts.
export async function handleNotes(ctx: MarketingCtx): Promise<SalesResult> {
  const gate = marketingGate(ctx);
  if (gate) return gate;
  const [targets, notes] = await Promise.all([ctx.mkt.listTargets(), ctx.mkt.listMarketingNotes(100)]);
  if (targets.state !== 'ok') return fail(targets.state);
  if (notes.state !== 'ok') return fail(notes.state);
  const names = new Map(targets.value.map((a) => [a.id, { name: a.displayName, city: a.city }]));
  const rows = notes.value
    .filter((n) => names.has(n.accountId))
    .map((n) => ({ id: n.id, accountId: n.accountId, accountName: names.get(n.accountId)?.name ?? '', city: names.get(n.accountId)?.city ?? null, body: stripMarketingPrefix(n.body), actor: n.actor, createdAt: n.createdAt }));
  return { status: 200, body: { ok: true, rows } };
}

// POST { action: 'add_contact' | 'add_note', accountId, ... }. Nothing else.
export async function handleWrite(ctx: MarketingCtx): Promise<SalesResult> {
  const gate = marketingGate(ctx);
  if (gate) return gate;
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request);
  if (isResult(body)) return body;
  const action = body.action;
  if (action !== 'add_contact' && action !== 'add_note') return { status: 400, body: { ok: false, reason: 'Unknown action.' } };
  const accountId = parseUuid(body.accountId);
  if (!accountId) return { status: 400, body: { ok: false, reason: 'Pick a store.' } };
  // The account must be a CedarGrowth account that exists.
  const targets = await ctx.mkt.listTargets();
  if (targets.state !== 'ok') return fail(targets.state);
  if (!targets.value.some((a) => a.id === accountId)) return { status: 404, body: { ok: false, reason: 'Account not found.' } };

  if (action === 'add_note') {
    const parsed = parseNote({ accountId, text: body.text });
    if (!parsed.ok) return { status: 400, body: { ok: false, reason: parsed.reason } };
    const hit = bannedWording(parsed.text);
    if (hit) return { status: 400, body: { ok: false, reason: `Marketing notes cannot use "${hit}". Reword it or ask Gary.` } };
    const res = await ctx.crm.createNote(BRAND_CEDAR, actor(ctx), { accountId, body: `${MARKETING_NOTE_PREFIX}${parsed.text}` });
    if (res.state !== 'ok') return fail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
    return { status: 201, body: { ok: true, id: res.value.id } };
  }

  // add_contact: only these fields are read from the request.
  const parsed = parseContactWrite({ accountId, name: body.name, title: body.title, email: body.email, phone: body.phone }, 'create');
  if (!parsed.ok) return { status: 400, body: { ok: false, reason: parsed.reason } };
  const res = await ctx.crm.createContact(BRAND_CEDAR, actor(ctx), { ...parsed.value, accountId, name: parsed.value.name as string });
  if (res.state !== 'ok') return res.state === 'rejected' ? { status: 400, body: { ok: false, reason: 'The contact could not be saved.' } } : fail(res.state === 'missing' ? 'unavailable' : res.state);
  return { status: 201, body: { ok: true, id: res.value.id } };
}
