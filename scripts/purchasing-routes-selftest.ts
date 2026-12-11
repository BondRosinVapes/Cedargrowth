// Purchasing farms and routes (Gary, Dec 10 2026). Synthetic rows only.
// No database and no network.
// Run: node --experimental-strip-types --import ./scripts/crm-ts-loader.mjs scripts/purchasing-routes-selftest.ts

import { resolvePortalAccess } from '../src/lib/portals/access.ts';
import { MemoryPortalStore } from '../src/lib/sales/portalStore.ts';
import { isOtherPortalRoute } from '../src/lib/sales/routeLabels.ts';
import { MemoryProducerStore, NOT_ON_STATE_LIST, STATE_PAGE, fetchStateLicenses, parseStateLicenses, planRefresh, stateCountQuery, stateLicensesQuery, type StateLicense } from '../src/lib/purchasing/producers.ts';
import { groupByCounty, handleProducerFinder, handleProducerLoad, handlePurchasingPlanFile, handlePurchasingRouteEdit, handlePurchasingRoutes, type PurchasingRouteCtx } from '../src/lib/purchasing/routes.ts';

let failed = 0;
function check(cond: unknown, msg: string) {
  if (cond) console.log(`ok: ${msg}`);
  else { failed += 1; console.error(`FAIL: ${msg}`); }
}

const raw = [
  { license_number: 'OCM-AUCC-1', license_type: 'Adult-Use Cultivator License', license_status: 'Active', entity_name: 'Hilltop Farm LLC', county: 'Ulster', region: 'Mid-Hudson', primary_contact_name: 'Private Person' },
  { license_number: 'OCM-AUCC-2', license_type: 'Adult-Use Cultivator License', license_status: 'Active', entity_name: 'River Bend Growers', county: 'Seneca', region: 'Finger Lakes' },
  { license_number: 'OCM-PROC-3', license_type: 'Adult-Use Processor License', license_status: 'Active', entity_name: 'Lakeshore Extracts', county: 'Erie', region: 'Western NY' },
  { license_number: 'OCM-MICR-4', license_type: 'Adult-Use Microbusiness License', license_status: 'Active', entity_name: 'Small Batch Co', county: 'Ulster', region: 'Mid-Hudson' },
  { license_number: 'OCM-BRND-5', license_type: 'Adult-Use Processor Type Three-Branding', license_status: 'Active', entity_name: 'Brand House', county: 'Kings', region: 'NYC' },
  { license_number: 'OCM-AUCC-6', license_type: 'Adult-Use Cultivator License', license_status: 'Inactive', entity_name: 'Closed Farm', county: 'Erie' },
  { license_number: 'OCM-RETL-7', license_type: 'Adult-Use Retail Dispensary License', license_status: 'Active', entity_name: 'A Store', county: 'Erie' },
];
const state = parseStateLicenses(raw);
check(state.length === 5, 'only active cultivator, processor, microbusiness and branding licenses are kept');
check(!JSON.stringify(state).includes('Private Person'), 'contact names on the state list are never kept');
check(stateLicensesQuery('Adult-Use Cultivator License').includes('jskf-tt3q') && new URL(stateLicensesQuery('Adult-Use Cultivator License')).searchParams.get('$where')?.includes("license_status='Active'"), 'the state query asks for active licenses');

// The state list is read by license type, page by page, and checked against
// the state's own count for each type.
{
  const types = ['Adult-Use Cultivator License', 'Adult-Use Processor License', 'Adult-Use Microbusiness License', 'Adult-Use Processor Type Three-Branding'];
  const sizes = [286, 327, 436, 185];
  const all = types.flatMap((type, t) => Array.from({ length: sizes[t] }, (_, i) => ({ license_number: `OCM-${t}-${String(i).padStart(5, '0')}`, license_type: type, license_status: 'Active', entity_name: `Farm ${t}-${i}`, county: 'Ulster' })));
  const server = (cap: number, lie = 0) => (async (url: string) => {
    const u = new URL(url);
    const type = /license_type='([^']+)'/.exec(u.searchParams.get('$where') ?? '')?.[1] ?? '';
    const rows = all.filter((row) => row.license_type === type);
    if ((u.searchParams.get('$select') ?? '').startsWith('count')) return new Response(JSON.stringify([{ n: String(rows.length + lie) }]), { status: 200 });
    const offset = Number(u.searchParams.get('$offset'));
    const limit = Math.min(Number(u.searchParams.get('$limit')), cap);
    return new Response(JSON.stringify(rows.slice(offset, offset + limit)), { status: 200 });
  }) as unknown as typeof fetch;
  check((await fetchStateLicenses(server(1000)))?.length === 1234, 'all 1,234 licenses are read, one type at a time');
  check((await fetchStateLicenses(server(100)))?.length === 1234, 'a site that caps each call at 100 rows is read page by page');
  check((await fetchStateLicenses(server(1000, 5))) === null, 'a type that comes back short of the state count means no load');
  let calls = 0;
  const broken = (async (url: string) => { calls += 1; return calls === 3 ? new Response('no', { status: 500 }) : server(1000)(url); }) as unknown as typeof fetch;
  check((await fetchStateLicenses(broken)) === null && STATE_PAGE === 1000, 'a failed call means no load, never a partial list');
  check(stateCountQuery('Adult-Use Cultivator License').includes('count') && !stateLicensesQuery('Adult-Use Cultivator License').includes('primary_contact'), 'the state queries ask for counts and no contact names');
}

const producers = new MemoryProducerStore();
const portal = new MemoryPortalStore();
const gary = resolvePortalAccess({ email: 'gary@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
const ben = resolvePortalAccess({ email: 'ben@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
const rep = resolvePortalAccess({ email: 'rep1@cedargrowthco.com', emailConfirmed: true, userId: 'u-rep', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
const robyn = resolvePortalAccess({ email: 'robyn@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
const ORIGIN = 'https://cedargrowth.vercel.app';
const headers = { 'content-type': 'application/json', 'x-cedargrowth-portal': '1', origin: ORIGIN, 'sec-fetch-site': 'same-origin' };
let stateNow: StateLicense[] = state;
const ctx = (access: ReturnType<typeof resolvePortalAccess>, request: Request): PurchasingRouteCtx => ({ enabled: true, access, identity: { email: access.email, userId: access.userId }, request, portal, producers, today: '2026-12-10', fetchState: async () => stateNow });
const get = (access: ReturnType<typeof resolvePortalAccess>, path: string) => ctx(access, new Request(`${ORIGIN}${path}`));
const postReq = (access: ReturnType<typeof resolvePortalAccess>, path: string, body: unknown) => ctx(access, new Request(`${ORIGIN}${path}`, { method: 'POST', headers, body: JSON.stringify(body) }));

// Loading the state list: admins only, count check first.
check((await handleProducerLoad(get(ben, '/api/purchasing/farms/load'))).status === 404, 'Ben cannot load the state list');
const dry = await handleProducerLoad(get(gary, '/api/purchasing/farms/load'));
check(dry.status === 200 && dry.body.dryRun === true && dry.body.fetched === 5 && dry.body.added === 5 && producers.rows.length === 0, 'the count check writes nothing');
const stale = await handleProducerLoad(postReq(gary, '/api/purchasing/farms/load', { expect: 4 }));
check(stale.status === 409 && producers.rows.length === 0, 'a load with a different count than the check is refused');
check((await handleProducerLoad(postReq(gary, '/api/purchasing/farms/load', {}))).status === 400, 'a load without a count check is refused');
const loaded = await handleProducerLoad(postReq(gary, '/api/purchasing/farms/load', { expect: 5 }));
check(loaded.status === 200 && loaded.body.written === 5 && loaded.body.verified === true && producers.rows.length === 5, 'Gary loads 5 licenses and the counts check out');

// Farms are only shown for a product.
check((await handleProducerFinder(get(ben, '/api/purchasing/farms'))).status === 400, 'there is no way to list every farm without a product');
const flower = await handleProducerFinder(get(ben, '/api/purchasing/farms?product=premium_flower'));
const flowerNames = (flower.body.farms as { name: string }[]).map((f) => f.name).sort().join();
check(flower.status === 200 && flowerNames === 'Hilltop Farm LLC,River Bend Growers,Small Batch Co', 'premium flower shows cultivators and microbusinesses only');
const rosin = await handleProducerFinder(get(ben, '/api/purchasing/farms?product=extra_rosin'));
check((rosin.body.farms as { name: string }[]).map((f) => f.name).sort().join() === 'Lakeshore Extracts,Small Batch Co', 'rosin shows processors and microbusinesses');
const copack = await handleProducerFinder(get(ben, '/api/purchasing/farms?product=co_packing'));
check((copack.body.farms as { name: string }[]).map((f) => f.name).sort().join() === 'Brand House,Lakeshore Extracts', 'co-packing shows processors and branding licenses');
const ulster = await handleProducerFinder(get(ben, '/api/purchasing/farms?product=premium_flower&county=Ulster'));
check((ulster.body.farms as unknown[]).length === 2 && (ulster.body.counties as string[]).includes('Seneca'), 'a county narrows the list');
const botanical = await handleProducerFinder(get(ben, '/api/purchasing/farms?product=botanical_terpenes'));
check((botanical.body.farms as unknown[]).length === 0 && String(botanical.body.message).includes('not cannabis'), 'botanical terpenes show no farms and say why');
check((await handleProducerFinder(get(rep, '/api/purchasing/farms?product=premium_flower'))).status === 404 && (await handleProducerFinder(get(robyn, '/api/purchasing/farms?product=premium_flower'))).status === 404, 'salespeople and Marketing cannot see farms');

// Routes from a plan, grouped by county.
check(groupByCounty([{ county: 'Ulster', n: 1 }, { county: 'Erie', n: 2 }, { county: 'Ulster', n: 3 }]).map((s) => s.n).join() === '1,3,2', 'counties in the order first named, plan order inside');
const b64 = (text: string) => Buffer.from(text).toString('base64');
const plan = ['Monday pickups', 'Hilltop Farm', 'Lakeshore Extracts', 'Small Batch Co', 'OCM-AUCC-2', 'Nobody Farm'].join('\n');
const built = await handlePurchasingPlanFile(postReq(ben, '/api/purchasing/routes/plan-file', { name: 'Monday.csv', data: b64(plan), routeOn: '2026-12-14' }));
const order = (built.body.order as { name: string }[]).map((s) => s.name.split(' (')[0]);
check(built.status === 201 && order.join() === 'Hilltop Farm LLC,Small Batch Co,Lakeshore Extracts,River Bend Growers', 'Ben gets a route grouped by county');
check((built.body.unmatched as string[]).includes('Nobody Farm'), 'a farm not on the state list is listed back');
check((await handlePurchasingPlanFile(postReq(rep, '/api/purchasing/routes/plan-file', { name: 'p.csv', data: b64(plan) }))).status === 404, 'a salesperson cannot build a purchasing route');
const route = portal.routes.find((row) => row.id === built.body.id)!;
check(isOtherPortalRoute(route), 'purchasing routes stay out of the Sales portal');

// Addresses: added on the route, kept on the farm, kept through a reload.
const hilltop = producers.rows.find((row) => row.licenseNumber === 'OCM-AUCC-1')!;
const addr = await handlePurchasingRouteEdit(postReq(ben, '/api/purchasing/routes', { routeId: route.id, op: 'address', accountId: hilltop.id, address: '12 Farm Rd', city: 'Kingston' }));
check(addr.status === 200 && hilltop.address === '12 Farm Rd' && hilltop.city === 'Kingston', 'Ben adds a farm address from the route');
const garyAddr = await handlePurchasingRouteEdit(postReq(gary, '/api/purchasing/routes', { routeId: route.id, op: 'address', accountId: hilltop.id, address: 'x' }));
check(garyAddr.status === 404, "another person cannot change Ben's route");
const view = await handlePurchasingRoutes(get(ben, '/api/purchasing/routes'));
const stops = (view.body.routes as { stops: { name: string; address: string | null }[] }[])[0].stops;
check(stops[0].address === '12 Farm Rd, Kingston, NY', 'the route shows the saved address');
stateNow = state.filter((row) => row.licenseNumber !== 'OCM-AUCC-2');
const again = await handleProducerLoad(get(gary, '/api/purchasing/farms/load'));
const reload = await handleProducerLoad(postReq(gary, '/api/purchasing/farms/load', { expect: again.body.fetched }));
check(reload.status === 200 && hilltop.address === '12 Farm Rd' && producers.rows.find((r) => r.licenseNumber === 'OCM-AUCC-2')?.licenseStatus === NOT_ON_STATE_LIST, 'a reload keeps addresses and marks licenses that left the state list');
const afterReload = await handleProducerFinder(get(ben, '/api/purchasing/farms?product=premium_flower'));
check(!(afterReload.body.farms as { name: string }[]).some((f) => f.name === 'River Bend Growers'), 'licenses no longer active are not shown');
check(planRefresh(state, producers.rows).fetched === 5, 'the refresh plan counts licenses');

if (failed) {
  console.error(`${failed} purchasing route check(s) failed`);
  process.exit(1);
}
console.log('purchasing routes selftest passed');
