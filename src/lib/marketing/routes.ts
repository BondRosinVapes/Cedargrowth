// Marketing routes (Gary, Dec 10 2026). Robyn, Torrie and admins drop a
// drafted plan (Word, PDF, Excel, CSV or text); the stores it names become a
// day route, best payers first, then by Hoodie total sales. Marketing never
// sees dollar figures: sales only set the order. Routes live in
// crm_field_routes (server only) with a "Marketing · " label and stay out of
// the Sales portal. Each person sees and edits only their own routes.

import { randomUUID } from 'node:crypto';
import { normalizeEmail } from '@/lib/portals/model';
import { isResult, readJson, writeCheck, type SalesResult } from '@/lib/sales/handlers';
import type { FieldRoute, PortalStore } from '@/lib/sales/portalStore';
import { MARKETING_ROUTE_PREFIX, isMarketingRoute } from '@/lib/sales/routeLabels';
import { PLAN_FILE_MAX_BYTES, PLAN_FILE_TYPES, PLAN_MAX_STOPS, matchPlanStores, planFileKind, planFileText, rankPlanStops, type PaymentTerms } from '@/lib/sales/routePlanFile';
import { marketingGate, type MarketingCtx } from './handlers';
import { metricsIndex } from './model';
import { readMetrics } from './shared';
import { normalizeLicense } from '@/lib/sales/seedParsers';

export type MarketingRouteCtx = MarketingCtx & { portal: PortalStore };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function me(ctx: MarketingRouteCtx): string {
  return normalizeEmail(ctx.access.email ?? ctx.identity.email) as string;
}

function storeFail(state: string): SalesResult {
  if (state === 'absent') return { status: 503, body: { ok: false, reason: 'Routes are not set up yet.' } };
  return { status: 503, body: { ok: false, reason: 'Routes could not be read. Try again.' } };
}

type Stop = { accountId: string; name: string; city: string | null; visited: boolean };
type RouteView = { id: string; routeOn: string; label: string; status: string; stops: Stop[] };

async function ownRoutes(ctx: MarketingRouteCtx): Promise<FieldRoute[] | SalesResult> {
  const res = await ctx.portal.listRoutes();
  if (res.state !== 'ok') return storeFail(res.state);
  return res.value.filter((row) => row.ownerEmail === me(ctx) && isMarketingRoute(row) && row.status !== 'deleted');
}

// GET: this person's marketing routes, newest first, with store names.
export async function handleMarketingRoutes(ctx: MarketingRouteCtx): Promise<SalesResult> {
  const gate = marketingGate(ctx);
  if (gate) return gate;
  const routes = await ownRoutes(ctx);
  if (isResult(routes)) return routes;
  const targets = await ctx.mkt.listTargets();
  const byId = new Map(targets.state === 'ok' ? targets.value.map((row) => [row.id, row]) : []);
  const view: RouteView[] = routes
    .filter((row) => row.status !== 'cleared')
    .sort((a, b) => (a.routeOn < b.routeOn ? 1 : a.routeOn > b.routeOn ? -1 : 0))
    .slice(0, 20)
    .map((row) => ({
      id: row.id,
      routeOn: row.routeOn,
      label: row.label.slice(MARKETING_ROUTE_PREFIX.length),
      status: row.status,
      stops: row.stops.map((stop) => ({ accountId: stop.accountId, name: byId.get(stop.accountId)?.displayName ?? 'Store', city: byId.get(stop.accountId)?.city ?? null, visited: stop.visited })),
    }));
  return { status: 200, body: { ok: true, routes: view } };
}

// POST plan file: build a day route from a drafted plan.
export async function handleMarketingPlanFile(ctx: MarketingRouteCtx): Promise<SalesResult> {
  const gate = marketingGate(ctx);
  if (gate) return gate;
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request, 4_400_000);
  if (isResult(body)) return body.status === 413 ? { status: 413, body: { ok: false, reason: 'That file is over 3 MB.' } } : body;
  const name = typeof body.name === 'string' ? (body.name.split(/[\\/]/).pop() ?? '').slice(0, 200) : '';
  const kind = planFileKind(name, typeof body.type === 'string' ? body.type.toLowerCase() : null);
  if (!kind) return { status: 400, body: { ok: false, reason: `Use a ${PLAN_FILE_TYPES} file. Save an old .doc or .xls as .docx or .xlsx first.` } };
  const raw = typeof body.data === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(body.data) ? Buffer.from(body.data, 'base64') : null;
  if (!raw || raw.length === 0) return { status: 400, body: { ok: false, reason: 'That file is empty or could not be read.' } };
  if (raw.length > PLAN_FILE_MAX_BYTES) return { status: 413, body: { ok: false, reason: 'That file is over 3 MB.' } };
  let text: string;
  try {
    text = await planFileText(kind, raw);
  } catch {
    return { status: 400, body: { ok: false, reason: 'That file could not be read. Try saving it again, or as a PDF.' } };
  }
  const [targets, metrics] = await Promise.all([ctx.mkt.listTargets(), readMetrics(ctx.store)]);
  if (targets.state !== 'ok') return storeFail(targets.state);
  const index = metricsIndex(metrics);
  // Open CedarGrowth stores only; closed stores are not routed.
  const stores = targets.value
    .filter((row) => row.status !== 'closed')
    .map((row) => {
      const key = row.licenseRef ? normalizeLicense(row.licenseRef) : null;
      const m = key ? index.get(key) : undefined;
      return { id: row.id, displayName: row.displayName, city: row.city, licenseRef: row.licenseRef, totalK: m?.totalLookbackK ?? null };
    });
  const matched = matchPlanStores(text, stores);
  if (matched.stops.length === 0) {
    return { status: 200, body: { ok: true, persisted: false, stops: 0, unmatched: matched.unmatched, ambiguous: matched.ambiguous, message: 'No stores in that file match CedarGrowth stores. Check the names, or add the city or license number.' } };
  }
  const termsRes = ctx.portal.listPaymentTerms ? await ctx.portal.listPaymentTerms() : null;
  const terms = termsRes && termsRes.state === 'ok' ? termsRes.value : new Map<string, PaymentTerms>();
  const ranked = rankPlanStops(matched.stops, terms);
  const kept = ranked.slice(0, PLAN_MAX_STOPS);
  const routeOn = typeof body.routeOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.routeOn) ? body.routeOn : ctx.today;
  const base = name.replace(/\.[a-z0-9]+$/i, '').trim() || 'Drafted plan';
  const route: FieldRoute = {
    id: randomUUID(),
    ownerEmail: me(ctx),
    kind: 'day',
    routeOn,
    label: `${MARKETING_ROUTE_PREFIX}${base} · ${routeOn}`.slice(0, 200),
    startFrom: 'Plan',
    radiusMiles: 90,
    returnToStart: false,
    miles: null,
    driveMinutes: null,
    status: 'planned',
    stops: kept.map((row) => ({ accountId: row.id, visited: false })),
  };
  const saved = await ctx.portal.saveRoute(route);
  if (saved.state !== 'ok') return storeFail(saved.state);
  // No dollar figures leave Marketing: the order shows payer terms only.
  return {
    status: 201,
    body: {
      ok: true,
      persisted: true,
      id: saved.value.id,
      stops: kept.length,
      leftOff: ranked.length - kept.length,
      order: kept.map((row) => ({ accountId: row.id, name: row.displayName, terms: termLabel(terms.get(row.id)), totalK: null })),
      unmatched: matched.unmatched,
      ambiguous: matched.ambiguous,
      message: null,
    },
  };
}

function termLabel(terms: PaymentTerms | undefined): string | null {
  return terms === 'prepaid' ? 'Prepaid' : terms === 'net_15' ? 'Net 15' : terms === 'net_30' ? 'Net 30' : terms === 'cod' ? 'COD' : null;
}

// POST edit: visit, remove, move, finish or delete, on one's own route only.
export async function handleMarketingRouteEdit(ctx: MarketingRouteCtx): Promise<SalesResult> {
  const gate = marketingGate(ctx);
  if (gate) return gate;
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request, 8_000);
  if (isResult(body)) return body;
  const routeId = typeof body.routeId === 'string' && UUID.test(body.routeId) ? body.routeId : null;
  if (!routeId) return { status: 400, body: { ok: false, reason: 'Route not found.' } };
  const routes = await ownRoutes(ctx);
  if (isResult(routes)) return routes;
  const route = routes.find((row) => row.id === routeId);
  if (!route) return { status: 404, body: { ok: false, reason: 'Route not found.' } };
  const accountId = typeof body.accountId === 'string' ? body.accountId : '';
  let next: FieldRoute;
  if (body.op === 'visit') next = { ...route, stops: route.stops.map((stop) => (stop.accountId === accountId ? { ...stop, visited: body.visited !== false } : stop)) };
  else if (body.op === 'remove') next = { ...route, stops: route.stops.filter((stop) => stop.accountId !== accountId) };
  else if (body.op === 'move' && (body.direction === 'up' || body.direction === 'down')) {
    const stops = route.stops.slice();
    const from = stops.findIndex((stop) => stop.accountId === accountId);
    const to = body.direction === 'up' ? from - 1 : from + 1;
    if (from >= 0 && to >= 0 && to < stops.length) {
      const [item] = stops.splice(from, 1);
      stops.splice(to, 0, item);
    }
    next = { ...route, stops };
  } else if (body.op === 'finish') next = { ...route, status: 'finished' };
  else if (body.op === 'delete') next = { ...route, status: 'deleted' };
  else return { status: 400, body: { ok: false, reason: 'That route edit is not recognized.' } };
  const saved = await ctx.portal.saveRoute(next);
  if (saved.state !== 'ok') return storeFail(saved.state);
  return { status: 200, body: { ok: true, persisted: true } };
}
