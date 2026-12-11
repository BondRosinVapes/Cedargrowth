// Purchasing routes (Gary, Dec 10 2026). Ben and admins drop a drafted plan
// (Word, PDF, Excel, CSV or text); the farms and producers it names become a
// day route, grouped by county (counties in the order the plan first names
// them, the plan's order inside each county). Stops are crm_producers rows.
// Routes live in crm_field_routes with a "Purchasing · " label, stay out of the
// Sales portal, and each person sees and edits only their own. Purchasing
// fills in a farm's street address the first time it is needed.
// Loading the state list is admins only, with a count check first.

import { randomUUID } from 'node:crypto';
import { canOpenPortal, type PortalAccess } from '@/lib/portals/access';
import { normalizeEmail } from '@/lib/portals/model';
import type { FieldRoute, PortalStore } from '@/lib/sales/portalStore';
import { PURCHASING_ROUTE_PREFIX, isPurchasingRoute } from '@/lib/sales/routeLabels';
import { PLAN_FILE_MAX_BYTES, PLAN_FILE_TYPES, PLAN_MAX_STOPS, matchPlanStores, planFileKind, planFileText } from '@/lib/sales/routePlanFile';
import { PRODUCER_TYPE_LABEL, fetchStateLicenses, planRefresh, type Producer, type ProducerStore, type ProducerType, type StateLicense } from './producers';
import { PURCHASING_CATEGORIES, type PurchasingCategory } from './model';

export type PurchasingRouteCtx = {
  enabled: boolean;
  access: PortalAccess;
  identity: { email: string | null; userId: string | null };
  request: Request;
  portal: PortalStore;
  producers: ProducerStore;
  today: string;
  fetchState?: () => Promise<StateLicense[] | null>;
};
type Res = { status: number; body: Record<string, unknown> };

const NOT_FOUND: Res = { status: 404, body: { ok: false, reason: 'Not found' } };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function me(ctx: PurchasingRouteCtx): string | null {
  return normalizeEmail(ctx.access.email ?? ctx.identity.email);
}

// Purchasing staff (ben@) and admins.
function gate(ctx: PurchasingRouteCtx): Res | null {
  if (!ctx.enabled || !canOpenPortal(ctx.access, 'purchasing')) return NOT_FOUND;
  if (!me(ctx)) return { status: 403, body: { ok: false, reason: 'Your sign-in has no confirmed address.' } };
  return null;
}

function writeCheck(request: Request): Res | null {
  if (request.headers.get('x-cedargrowth-portal') !== '1') return { status: 403, body: { ok: false, reason: 'Request was rejected.' } };
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return { status: 403, body: { ok: false, reason: 'Request was rejected.' } };
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return { status: 403, body: { ok: false, reason: 'Request was rejected.' } };
  return null;
}

async function readBody(request: Request, max: number): Promise<Record<string, unknown> | Res> {
  const length = Number(request.headers.get('content-length') ?? '0');
  if (length > max) return { status: 413, body: { ok: false, reason: 'That file is over 3 MB.' } };
  const text = await request.text().catch(() => '');
  if (text.length > max) return { status: 413, body: { ok: false, reason: 'That file is over 3 MB.' } };
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : { status: 400, body: { ok: false, reason: 'The request could not be read.' } };
  } catch {
    return { status: 400, body: { ok: false, reason: 'The request could not be read.' } };
  }
}

function isRes(value: unknown): value is Res {
  return !!value && typeof value === 'object' && 'status' in value && 'body' in value && typeof (value as Res).status === 'number';
}

function fail(state: string, what = 'Routes'): Res {
  if (state === 'absent') return { status: 503, body: { ok: false, reason: `${what} are not set up yet.` } };
  return { status: 503, body: { ok: false, reason: `${what} could not be read. Try again.` } };
}

async function ownRoutes(ctx: PurchasingRouteCtx): Promise<FieldRoute[] | Res> {
  const res = await ctx.portal.listRoutes();
  if (res.state !== 'ok') return fail(res.state);
  return res.value.filter((row) => row.ownerEmail === me(ctx) && isPurchasingRoute(row) && row.status !== 'deleted');
}

function addressFor(p: Producer | undefined): string | null {
  if (!p?.address) return null;
  return [p.address, p.city, 'NY'].filter(Boolean).join(', ');
}

// GET: this person's purchasing routes, and how many farms are loaded.
export async function handlePurchasingRoutes(ctx: PurchasingRouteCtx): Promise<Res> {
  const g = gate(ctx);
  if (g) return g;
  const routes = await ownRoutes(ctx);
  if (isRes(routes)) return routes;
  const producers = await ctx.producers.list();
  const byId = new Map(producers.state === 'ok' ? producers.value.map((row) => [row.id, row]) : []);
  return {
    status: 200,
    body: {
      ok: true,
      producersLoaded: producers.state === 'ok' ? producers.value.length : null,
      canLoad: ctx.access.isAdmin,
      routes: routes
        .filter((row) => row.status !== 'cleared')
        .sort((a, b) => (a.routeOn < b.routeOn ? 1 : a.routeOn > b.routeOn ? -1 : 0))
        .slice(0, 20)
        .map((row) => ({
          id: row.id,
          routeOn: row.routeOn,
          label: row.label.slice(PURCHASING_ROUTE_PREFIX.length),
          status: row.status,
          stops: row.stops.map((stop) => {
            const p = byId.get(stop.accountId);
            return { accountId: stop.accountId, name: p?.entityName ?? 'Farm', city: p?.city ?? (p?.county ? `${p.county} County` : null), county: p?.county ?? null, address: addressFor(p), visited: stop.visited };
          }),
        })),
    },
  };
}

// Counties in the order the plan first names them; plan order inside each.
export function groupByCounty<T extends { county: string | null }>(stops: readonly T[]): T[] {
  const order: (string | null)[] = [];
  for (const stop of stops) if (!order.includes(stop.county)) order.push(stop.county);
  return order.flatMap((county) => stops.filter((stop) => stop.county === county));
}

export async function handlePurchasingPlanFile(ctx: PurchasingRouteCtx): Promise<Res> {
  const g = gate(ctx);
  if (g) return g;
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readBody(ctx.request, 4_400_000);
  if (isRes(body)) return body;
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
  const producers = await ctx.producers.list();
  if (producers.state !== 'ok') return fail(producers.state, 'Farms and producers');
  if (producers.value.length === 0) return { status: 200, body: { ok: true, persisted: false, stops: 0, unmatched: [], ambiguous: [], message: 'The farms and producers list is not loaded yet. An admin loads it from the state list.' } };
  // City for a shared name falls back to the county, so "Name, Ulster" settles it.
  const candidates = producers.value.map((p) => ({ id: p.id, displayName: p.entityName, city: p.city ?? p.county, county: p.county, licenseRef: p.licenseNumber, totalK: null, producer: p }));
  const matched = matchPlanStores(text, candidates);
  if (matched.stops.length === 0) {
    return { status: 200, body: { ok: true, persisted: false, stops: 0, unmatched: matched.unmatched, ambiguous: matched.ambiguous, message: 'No farms or producers in that file match the state list. Check the names, or add the county or license number.' } };
  }
  const grouped = groupByCounty(matched.stops);
  const kept = grouped.slice(0, PLAN_MAX_STOPS);
  const routeOn = typeof body.routeOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.routeOn) ? body.routeOn : ctx.today;
  const base = name.replace(/\.[a-z0-9]+$/i, '').trim() || 'Drafted plan';
  const route: FieldRoute = {
    id: randomUUID(),
    ownerEmail: me(ctx) as string,
    kind: 'day',
    routeOn,
    label: `${PURCHASING_ROUTE_PREFIX}${base} · ${routeOn}`.slice(0, 200),
    startFrom: 'Plan',
    radiusMiles: 90,
    returnToStart: false,
    miles: null,
    driveMinutes: null,
    status: 'planned',
    stops: kept.map((row) => ({ accountId: row.id, visited: false })),
  };
  const saved = await ctx.portal.saveRoute(route);
  if (saved.state !== 'ok') return fail(saved.state);
  return {
    status: 201,
    body: {
      ok: true,
      persisted: true,
      id: saved.value.id,
      stops: kept.length,
      leftOff: grouped.length - kept.length,
      order: kept.map((row) => ({ accountId: row.id, name: `${row.displayName} (${PRODUCER_TYPE_LABEL[row.producer.licenseType]}${row.county ? `, ${row.county}` : ''})`, terms: null, totalK: null })),
      unmatched: matched.unmatched,
      ambiguous: matched.ambiguous,
      message: null,
    },
  };
}

// POST edit: visit, remove, move, finish, delete, or a farm's address.
export async function handlePurchasingRouteEdit(ctx: PurchasingRouteCtx): Promise<Res> {
  const g = gate(ctx);
  if (g) return g;
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readBody(ctx.request, 8_000);
  if (isRes(body)) return body;
  const routeId = typeof body.routeId === 'string' && UUID.test(body.routeId) ? body.routeId : null;
  if (!routeId) return { status: 400, body: { ok: false, reason: 'Route not found.' } };
  const routes = await ownRoutes(ctx);
  if (isRes(routes)) return routes;
  const route = routes.find((row) => row.id === routeId);
  if (!route) return { status: 404, body: { ok: false, reason: 'Route not found.' } };
  const accountId = typeof body.accountId === 'string' ? body.accountId : '';
  if (body.op === 'address') {
    if (!route.stops.some((stop) => stop.accountId === accountId)) return { status: 404, body: { ok: false, reason: 'That farm is not on this route.' } };
    const address = typeof body.address === 'string' ? body.address.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    const city = typeof body.city === 'string' ? body.city.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
    const set = await ctx.producers.setAddress(accountId, address || null, city || null, me(ctx) as string);
    if (set.state !== 'ok') return fail(set.state, 'Farms and producers');
    return { status: 200, body: { ok: true, persisted: set.value } };
  }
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
  if (saved.state !== 'ok') return fail(saved.state);
  return { status: 200, body: { ok: true, persisted: true } };
}

// Admins only. GET: the count check (state list against the table), nothing
// written. POST { expect }: load, only if the state list still has exactly the
// number of licenses the admin saw; then the counts are checked again.
export async function handleProducerLoad(ctx: PurchasingRouteCtx): Promise<Res> {
  if (!ctx.enabled || !ctx.access.isAdmin) return NOT_FOUND;
  const actor = me(ctx);
  if (!actor) return { status: 403, body: { ok: false, reason: 'Your sign-in has no confirmed address.' } };
  const isPost = ctx.request.method === 'POST';
  let expect: number | null = null;
  if (isPost) {
    const bad = writeCheck(ctx.request);
    if (bad) return bad;
    const body = await readBody(ctx.request, 2_000);
    if (isRes(body)) return body;
    expect = typeof body.expect === 'number' && Number.isInteger(body.expect) ? body.expect : null;
    if (expect === null) return { status: 400, body: { ok: false, reason: 'Run the count check first.' } };
  }
  const state = await (ctx.fetchState ?? (() => fetchStateLicenses()))();
  if (!state) return { status: 502, body: { ok: false, reason: 'The state license list could not be read in full, so nothing was changed. Try again in a few minutes.' } };
  if (state.length === 0) return { status: 502, body: { ok: false, reason: 'The state license list came back empty, so nothing was changed.' } };
  const current = await ctx.producers.list();
  if (current.state !== 'ok') return fail(current.state, 'Farms and producers');
  const plan = planRefresh(state, current.value);
  const { notListed, ...counts } = plan;
  if (!isPost) return { status: 200, body: { ok: true, dryRun: true, loaded: current.value.length, ...counts } };
  if (expect !== plan.fetched) return { status: 409, body: { ok: false, reason: `The state list changed since the count check (${plan.fetched} licenses now, ${expect} before). Run the check again.`, ...counts } };
  const up = await ctx.producers.upsertLicenses(state, actor);
  if (up.state !== 'ok') return fail(up.state, 'Farms and producers');
  const marked = notListed.length ? await ctx.producers.markNotListed(notListed, actor) : { state: 'ok' as const, value: 0 };
  if (marked.state !== 'ok') return fail(marked.state, 'Farms and producers');
  const after = await ctx.producers.list();
  const total = after.state === 'ok' ? after.value.length : null;
  const active = after.state === 'ok' ? after.value.filter((row) => state.some((s) => s.licenseNumber === row.licenseNumber)).length : null;
  return { status: 200, body: { ok: true, dryRun: false, written: up.value, markedNotListed: marked.value, total, activeMatched: active, verified: active === plan.fetched, ...counts } };
}

// Farms for a product (Gary, Dec 10 2026): the farm list is never shown as a
// whole. Purchasing picks the product it needs, and only farms whose license
// type can supply it are shown, from the stored list (no call to the state).
// Which license types fit each product is a starting rule Gary can adjust.
export const PRODUCT_SOURCES: Record<PurchasingCategory, readonly ProducerType[]> = {
  fresh_frozen: ['cultivator', 'microbusiness'],
  cured_trim: ['cultivator', 'microbusiness'],
  smalls_prerolls: ['cultivator', 'microbusiness'],
  premium_flower: ['cultivator', 'microbusiness'],
  extra_rosin: ['processor', 'microbusiness'],
  distillate: ['processor', 'microbusiness'],
  cannabis_terpenes: ['processor', 'microbusiness'],
  hash: ['processor', 'microbusiness'],
  resin: ['processor', 'microbusiness'],
  co_packing: ['processor', 'processor_branding'],
  manufacturing: ['processor', 'processor_branding'],
  white_labelling: ['processor', 'processor_branding'],
  botanical_terpenes: [],
  other: [],
};
const FINDER_MAX = 100;

export async function handleProducerFinder(ctx: PurchasingRouteCtx): Promise<Res> {
  const g = gate(ctx);
  if (g) return g;
  const params = new URL(ctx.request.url).searchParams;
  const product = params.get('product') ?? '';
  if (!(PURCHASING_CATEGORIES as readonly string[]).includes(product)) return { status: 400, body: { ok: false, reason: 'Pick the product you need first.' } };
  const types = PRODUCT_SOURCES[product as PurchasingCategory];
  if (types.length === 0) {
    return { status: 200, body: { ok: true, product, types: [], total: 0, shown: 0, farms: [], counties: [], message: product === 'botanical_terpenes' ? 'Botanical terpenes are not cannabis, so no state license covers them.' : 'Pick a specific product to see farms.' } };
  }
  const listed = await ctx.producers.list();
  if (listed.state !== 'ok') return fail(listed.state, 'Farms and producers');
  if (listed.value.length === 0) return { status: 200, body: { ok: true, product, types, total: 0, shown: 0, farms: [], counties: [], message: 'The farms and producers list is not loaded yet. An admin loads it from the state list.' } };
  const county = (params.get('county') ?? '').trim().toLowerCase();
  const q = (params.get('q') ?? '').trim().toLowerCase().slice(0, 80);
  const fit = listed.value.filter((row) => types.includes(row.licenseType) && row.licenseStatus === 'Active');
  const counties = [...new Set(fit.map((row) => row.county).filter((c): c is string => !!c))].sort();
  const matched = fit
    .filter((row) => (!county || (row.county ?? '').toLowerCase() === county) && (!q || row.entityName.toLowerCase().includes(q) || row.licenseNumber.toLowerCase().includes(q)))
    .sort((a, b) => (a.county ?? '').localeCompare(b.county ?? '') || a.entityName.localeCompare(b.entityName));
  return {
    status: 200,
    body: {
      ok: true,
      product,
      types: types.map((t) => PRODUCER_TYPE_LABEL[t]),
      total: matched.length,
      shown: Math.min(matched.length, FINDER_MAX),
      counties,
      farms: matched.slice(0, FINDER_MAX).map((row) => ({ id: row.id, name: row.entityName, licenseNumber: row.licenseNumber, type: PRODUCER_TYPE_LABEL[row.licenseType], county: row.county, address: addressFor(row) })),
      message: null,
    },
  };
}
