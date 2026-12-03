// Purchasing API. Writes: purchasing staff (thomas@, ben@) and admins.
// Reads, quoted prices included: any signed-in portal user (Gary, Dec 3 2026:
// purchasing costs are visible to all signed-in portal users). No orders, no
// Canix, nothing sent.

import { canOpenPortal, canViewPurchasingCosts, type PortalAccess } from '@/lib/portals/access';
import { normalizeEmail } from '@/lib/portals/model';
import { parseUuid } from '@/lib/crm/engine';
import { parseInquiry } from './model';
import type { PurchasingResult, PurchasingStore } from './store';

export type PurchasingCtx = {
  enabled: boolean;
  access: PortalAccess;
  identity: { email: string | null; userId: string | null };
  request: Request;
  store: PurchasingStore;
};
export type PurchasingResponse = { status: number; body: Record<string, unknown> };

const NOT_FOUND: PurchasingResponse = { status: 404, body: { ok: false, reason: 'Not found' } };

function storeFail(result: PurchasingResult<unknown>): PurchasingResponse {
  if (result.state === 'absent') return { status: 503, body: { ok: false, configured: false, detail: 'schema_absent', reason: 'Purchasing storage is not set up yet (migration 0152).' } };
  if (result.state === 'missing') return { status: 404, body: { ok: false, reason: 'Inquiry not found.' } };
  if (result.state === 'rejected') return { status: 400, body: { ok: false, reason: 'The inquiry was refused by the storage rules. Check the category, quantity and price fields.' } };
  return { status: 503, body: { ok: false, reason: 'Purchasing storage could not be read.' } };
}

function actor(ctx: PurchasingCtx): string | null {
  return normalizeEmail(ctx.access.email ?? ctx.identity.email);
}

export function canEditPurchasing(access: PortalAccess): boolean {
  return canOpenPortal(access, 'purchasing');
}

export async function handlePurchasingRead(ctx: PurchasingCtx): Promise<PurchasingResponse> {
  if (!ctx.enabled || !canViewPurchasingCosts(ctx.access)) return NOT_FOUND;
  const id = new URL(ctx.request.url).searchParams.get('id');
  if (id !== null) {
    const parsed = parseUuid(id);
    if (!parsed) return { status: 404, body: { ok: false, reason: 'Inquiry not found.' } };
    const res = await ctx.store.get(parsed);
    if (res.state !== 'ok') return storeFail(res);
    return { status: 200, body: { ok: true, inquiry: res.value, canEdit: canEditPurchasing(ctx.access) } };
  }
  const res = await ctx.store.list();
  if (res.state !== 'ok') return storeFail(res);
  return { status: 200, body: { ok: true, inquiries: res.value, canEdit: canEditPurchasing(ctx.access) } };
}

function writeCheck(request: Request): PurchasingResponse | null {
  if (request.headers.get('x-cedargrowth-portal') !== '1') return { status: 403, body: { ok: false, reason: 'Request was rejected.' } };
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return { status: 403, body: { ok: false, reason: 'Request was rejected.' } };
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return { status: 403, body: { ok: false, reason: 'Request was rejected.' } };
  return null;
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text().catch(() => '');
  if (text.length > 20_000) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// POST { action: 'create', ...fields } or { action: 'update', id, ...fields }
export async function handlePurchasingWrite(ctx: PurchasingCtx): Promise<PurchasingResponse> {
  if (!ctx.enabled || !canEditPurchasing(ctx.access)) return NOT_FOUND;
  const who = actor(ctx);
  if (!who) return { status: 403, body: { ok: false, reason: 'Your sign-in has no confirmed address.' } };
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readBody(ctx.request);
  if (!body) return { status: 400, body: { ok: false, reason: 'Request could not be read.' } };
  if (body.action === 'create') {
    const parsed = parseInquiry(body, 'create');
    if (!parsed.ok) return { status: 400, body: { ok: false, reason: parsed.reason } };
    const res = await ctx.store.create(parsed.value, who);
    if (res.state !== 'ok') return storeFail(res);
    return { status: 201, body: { ok: true, inquiry: res.value } };
  }
  if (body.action === 'update') {
    const id = parseUuid(body.id);
    if (!id) return { status: 404, body: { ok: false, reason: 'Inquiry not found.' } };
    const parsed = parseInquiry(body, 'update');
    if (!parsed.ok) return { status: 400, body: { ok: false, reason: parsed.reason } };
    const res = await ctx.store.update(id, parsed.value, who);
    if (res.state !== 'ok') return storeFail(res);
    return { status: 200, body: { ok: true, inquiry: res.value } };
  }
  return { status: 400, body: { ok: false, reason: 'Unknown action.' } };
}
