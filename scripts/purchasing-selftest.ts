// Purchasing shell: categories, inquiry parsing, API gating, screen.
// Run: node --experimental-strip-types --import ./scripts/crm-ts-loader.mjs scripts/purchasing-selftest.ts
// Synthetic rows only. No database, no network.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CATEGORY_LABEL, OPEN_STATUSES, PURCHASING_CATEGORIES, countByCategory, countByStatus, dollarsToCents, filterInquiries, formatPrice, formatRange, inquiryFromRow, parseInquiry, parseQuantity, quoteRanges, sortInquiries, type Inquiry, type InquiryWrite } from '../src/lib/purchasing/model.ts';
import { canEditPurchasing, handlePurchasingRead, handlePurchasingWrite } from '../src/lib/purchasing/handlers.ts';
import type { PurchasingResult, PurchasingStore } from '../src/lib/purchasing/store.ts';
import { builtPortals, landingFor, resolvePortalAccess, type PortalAccess } from '../src/lib/portals/access.ts';
import { PurchasingWorkspace } from '../src/components/purchasing/PurchasingWorkspace.tsx';

let failed = 0;
function check(cond: unknown, msg: string) {
  if (cond) console.log(`ok: ${msg}`);
  else {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  }
}
const src = (p: string) => readFileSync(join(import.meta.dirname, '..', p), 'utf8');

// ---------------------------------------------------------------- model
check(
  PURCHASING_CATEGORIES.map((c) => CATEGORY_LABEL[c]).join('|') ===
    'Fresh frozen|Cured trim|Smalls for prerolls|Extra rosin|Distillate (for new manufacturing clients)|Botanical terpenes|Cannabis terpenes|Hash|Premium flower|Resin|Co-packing|Manufacturing|White labelling|Other',
  "the category list is Gary's thirteen plus Other, in order",
);
const migration = src('supabase/migrations/0152_crm_purchasing_inquiries.sql');
check(PURCHASING_CATEGORIES.every((c) => migration.includes(`'${c}'`)), 'every category is allowed by the 0152 table check');
check(dollarsToCents('$1,250.5') === '125050' && dollarsToCents('12') === '1200' && dollarsToCents('') === null && dollarsToCents('-3') === undefined && dollarsToCents('1.234') === undefined, 'prices are read as dollars to whole cents; junk and negatives are refused');
check(parseQuantity('25.5') === '25.5' && parseQuantity('0') === undefined && parseQuantity('abc') === undefined && parseQuantity(null) === null, 'quantities must be positive numbers');

const created = parseInquiry({ category: 'cured_trim', supplierName: '  Test Farm ', quantity: '25.5', quantityUnit: 'lb', quotedPrice: '125', priceBasis: 'per_lb', notes: 'First call' }, 'create');
check(created.ok && created.value.supplier_name === 'Test Farm' && created.value.status === 'new' && created.value.quoted_price_cents === '12500' && created.value.category_other === null, 'create: trims the supplier, defaults to new, stores cents');
check(!parseInquiry({ category: 'orders', supplierName: 'X' }, 'create').ok, 'create: an unknown category is refused');
check(!parseInquiry({ category: 'other', supplierName: 'X' }, 'create').ok && parseInquiry({ category: 'other', categoryOther: 'Packaging', supplierName: 'X' }, 'create').ok, 'create: Other needs a description');
check(!parseInquiry({ category: 'hash', supplierName: '' }, 'create').ok, 'create: the supplier is required');
check(!parseInquiry({ category: 'hash', supplierName: 'X', quantity: '5' }, 'create').ok, 'create: a quantity needs its unit');
check(!parseInquiry({ category: 'hash', supplierName: 'X', quotedPrice: '5' }, 'create').ok, 'create: a price needs what it is per');
check(!parseInquiry({ category: 'hash', supplierName: 'X', status: 'ordered' }, 'create').ok, 'create: there is no order status (Nabis handles orders)');
const upd = parseInquiry({ status: 'quoted' }, 'update');
check(upd.ok && Object.keys(upd.value).join() === 'status', 'update: only the keys sent are written');
check(!parseInquiry({}, 'update').ok, 'update: an empty change is refused');
const toListed = parseInquiry({ category: 'hash', categoryOther: 'stale' }, 'update');
check(toListed.ok && toListed.value.category_other === null, 'update: moving to a listed category clears the Other description');
check(formatPrice(12550, 'per_lb') === '$125.50 per lb' && formatPrice(120000, 'total') === '$1,200 total' && formatPrice(null, null) === 'No quote yet', 'prices format with their basis, or say there is no quote');
check(inquiryFromRow({ id: 'x', category: 'bogus', status: 'new' }) === null, 'rows with an unknown category are dropped, not shown wrong');

// ---------------------------------------------------------------- access
const ID = (email: string, extra: Partial<Parameters<typeof resolvePortalAccess>[0]> = {}) => resolvePortalAccess({ email, emailConfirmed: true, userId: null, memberships: [], ...extra });
const thomas = ID('thomas@cedargrowthco.com');
const ben = ID('ben@cedargrowthco.com');
const admin = ID('ops@cedargrowthco.com');
const rep = ID('rep1@cedargrowthco.com', { userId: 'u1', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
const nick = ID('nick@cedargrowthco.com');
const nobody = ID('someone@example.test');
check(landingFor(ben) === '/purchasing' && builtPortals(ben).join() === 'purchasing' && !ben.portals.includes('sales'), 'ben@ lands on /purchasing and has no Sales portal');
check(landingFor(thomas) === '/admin' && thomas.isAdmin && thomas.portals.includes('sales') && thomas.portals.includes('purchasing'), 'thomas@ is an admin, lands on /admin, and can open Sales and Purchasing');
check(builtPortals(admin).includes('purchasing'), 'admins can open Purchasing');
check(canEditPurchasing(ben) && canEditPurchasing(thomas) && canEditPurchasing(admin) && !canEditPurchasing(rep) && !canEditPurchasing(nick), 'purchasing staff and admins can edit; reps and the sales manager cannot');
check(!builtPortals(rep).includes('purchasing') && !builtPortals(nick).includes('purchasing'), 'reps and the sales manager do not get the Purchasing page');

// ---------------------------------------------------------------- API
const ROW: Inquiry = { id: '11111111-1111-4111-8111-111111111111', category: 'hash', categoryOther: null, supplierName: 'Test Farm', status: 'quoted', quantity: 2, quantityUnit: 'kg', quotedPriceCents: 400000, priceBasis: 'per_kg', notes: '', createdBy: 'thomas@cedargrowthco.com', createdAt: '2026-12-03T15:00:00Z', updatedBy: 'thomas@cedargrowthco.com', updatedAt: '2026-12-03T15:00:00Z' };
function memStore(state: 'ok' | 'absent' = 'ok') {
  const calls: { op: string; input?: InquiryWrite; actor?: string; id?: string }[] = [];
  const res = <T,>(value: T): PurchasingResult<T> => (state === 'ok' ? { state: 'ok', value } : { state: 'absent' });
  const store: PurchasingStore = {
    list: async () => res([ROW]),
    get: async (id) => (state === 'ok' ? (id === ROW.id ? { state: 'ok', value: ROW } : { state: 'missing' }) : { state: 'absent' }),
    create: async (input, actor) => { calls.push({ op: 'create', input, actor }); return res({ ...ROW, id: '22222222-2222-4222-8222-222222222222' }); },
    update: async (id, input, actor) => { calls.push({ op: 'update', id, input, actor }); return res(ROW); },
  };
  return { store, calls };
}
const ORIGIN = 'https://cedargrowth.vercel.app';
const req = (method: string, path: string, body?: unknown, headers: Record<string, string> = { 'x-cedargrowth-portal': '1', origin: ORIGIN }) => new Request(`${ORIGIN}${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
const ctx = (access: PortalAccess, request: Request, store: PurchasingStore, enabled = true) => ({ enabled, access, identity: { email: access.email, userId: access.userId }, request, store });

{
  const { store } = memStore();
  check((await handlePurchasingRead(ctx(thomas, req('GET', '/api/purchasing/inquiries'), store, false))).status === 404, 'flag off: not found');
  check((await handlePurchasingRead(ctx(nobody, req('GET', '/api/purchasing/inquiries'), store))).status === 404, 'no portal access: not found');
  const list = await handlePurchasingRead(ctx(thomas, req('GET', '/api/purchasing/inquiries'), store));
  check(list.status === 200 && (list.body.inquiries as Inquiry[]).length === 1 && list.body.canEdit === true, 'purchasing staff list inquiries and may edit');
  const repList = await handlePurchasingRead(ctx(rep, req('GET', '/api/purchasing/inquiries'), store));
  check(repList.status === 200 && (repList.body.inquiries as Inquiry[])[0].quotedPriceCents === 400000 && repList.body.canEdit === false, 'a signed-in rep can read costs (visible to all portal users) but cannot edit');
  const detail = await handlePurchasingRead(ctx(admin, req('GET', `/api/purchasing/inquiries?id=${ROW.id}`), store));
  check(detail.status === 200 && (detail.body.inquiry as Inquiry).supplierName === 'Test Farm', 'detail by id');
  check((await handlePurchasingRead(ctx(admin, req('GET', '/api/purchasing/inquiries?id=nope'), store))).status === 404 && (await handlePurchasingRead(ctx(admin, req('GET', '/api/purchasing/inquiries?id=33333333-3333-4333-8333-333333333333'), store))).status === 404, 'a bad or unknown id is not found');
  const absent = await handlePurchasingRead(ctx(thomas, req('GET', '/api/purchasing/inquiries'), memStore('absent').store));
  check(absent.status === 503 && absent.body.detail === 'schema_absent', 'before 0152 the API says storage is not set up, not an empty list');
}
{
  const { store, calls } = memStore();
  const write = (access: PortalAccess, body: unknown, headers?: Record<string, string>) => handlePurchasingWrite(ctx(access, req('POST', '/api/purchasing/inquiries', body, headers), store));
  check((await write(rep, { action: 'create', category: 'hash', supplierName: 'X' })).status === 404 && (await write(nick, { action: 'create', category: 'hash', supplierName: 'X' })).status === 404, 'reps and the sales manager cannot write');
  check((await write(thomas, { action: 'create', category: 'hash', supplierName: 'X' }, { origin: ORIGIN })).status === 403, 'a write without the portal header is refused');
  check((await write(thomas, { action: 'create', category: 'hash', supplierName: 'X' }, { 'x-cedargrowth-portal': '1', origin: 'https://evil.example' })).status === 403, 'a cross-origin write is refused');
  const made = await write(thomas, { action: 'create', category: 'premium_flower', supplierName: 'Farm', quotedPrice: '1,800', priceBasis: 'per_lb', quantity: '10', quantityUnit: 'lb' });
  check(made.status === 201 && calls.at(-1)?.op === 'create' && calls.at(-1)?.actor === 'thomas@cedargrowthco.com' && calls.at(-1)?.input?.quoted_price_cents === '180000', 'thomas, as an admin, creates an inquiry as himself');
  check((await write(ben, { action: 'create', category: 'premium_flower' })).status === 400, 'an invalid create is refused with a reason');
  const changed = await write(admin, { action: 'update', id: ROW.id, status: 'sampling' });
  check(changed.status === 200 && calls.at(-1)?.op === 'update' && calls.at(-1)?.actor === 'ops@cedargrowthco.com' && Object.keys(calls.at(-1)?.input ?? {}).join() === 'status', 'an admin updates only the field sent');
  check((await write(admin, { action: 'update', id: 'nope', status: 'closed' })).status === 404, 'update with a bad id is not found');
  check((await write(admin, { action: 'delete', id: ROW.id })).status === 400, 'there is no delete action');
}

// ---------------------------------------------------------------- list views
{
  const mk = (id: string, over: Partial<Inquiry>): Inquiry => ({ ...ROW, id, ...over });
  const rows: Inquiry[] = [
    mk('a', { supplierName: 'Alder Farm', category: 'hash', status: 'new', quotedPriceCents: null, priceBasis: null, updatedAt: '2026-12-01T00:00:00Z', notes: 'call back Tuesday' }),
    mk('b', { supplierName: 'Birch Co', category: 'hash', status: 'quoted', quotedPriceCents: 400000, priceBasis: 'per_kg', updatedAt: '2026-12-03T00:00:00Z' }),
    mk('c', { supplierName: 'Cedar Lab', category: 'hash', status: 'quoted', quotedPriceCents: 350000, priceBasis: 'per_kg', updatedAt: '2026-12-02T00:00:00Z' }),
    mk('d', { supplierName: 'Dune', category: 'hash', status: 'declined', quotedPriceCents: 100000, priceBasis: 'per_kg', updatedAt: '2026-12-02T00:00:00Z' }),
    mk('e', { supplierName: 'Elm', category: 'hash', status: 'accepted', quotedPriceCents: 12000, priceBasis: 'per_lb', updatedAt: '2026-12-02T00:00:00Z' }),
    mk('f', { supplierName: 'Fir', category: 'other', categoryOther: 'Packaging', status: 'closed', quotedPriceCents: null, priceBasis: null, updatedAt: '2026-11-30T00:00:00Z' }),
  ];
  const f = (o: Partial<Parameters<typeof filterInquiries>[1]>) => filterInquiries(rows, { category: 'all', status: 'all', query: '', ...o }).map((r) => r.id).join('');
  check(f({}) === 'abcdef' && f({ category: 'other' }) === 'f' && f({ status: 'quoted' }) === 'bc', 'filter by category and by status');
  check(f({ status: 'open' }) === 'abc' && OPEN_STATUSES.join() === 'new,contacted,quoted,sampling', '"open" means new, contacted, quoted or sampling');
  check(f({ query: ' TUESDAY ' }) === 'a' && f({ query: 'packaging' }) === 'f' && f({ query: 'birch', status: 'new' }) === '', 'search covers supplier, category (including the Other text) and notes, and combines with the filters');
  check(sortInquiries(rows, 'updated').map((r) => r.id).join('') === 'bcdeaf' && sortInquiries(rows, 'supplier').map((r) => r.id).join('') === 'abcdef' && sortInquiries(rows, 'status').map((r) => r.id).join('') === 'abcedf', 'sort by last changed, supplier or status');
  check(rows.length === 6 && sortInquiries(rows, 'supplier') !== rows && rows[0].id === 'a', 'sorting does not change the stored list');
  check(countByStatus(rows).quoted === 2 && countByStatus(rows).closed === 1 && countByCategory(rows).hash === 5 && countByCategory(rows).other === 1 && countByCategory(rows).resin === 0, 'counts by status and category, zero where none');
  const ranges = quoteRanges(rows, 'hash');
  check(ranges.length === 2 && ranges[0].basis === 'per_kg' && ranges[0].lowCents === 350000 && ranges[0].highCents === 400000 && ranges[0].quotes === 2, 'price range per unit: declined quotes left out, units never mixed');
  check(ranges[1].basis === 'per_lb' && formatRange(ranges[0]) === '$3,500 to $4,000 per kg (2 quotes)' && formatRange(ranges[1]) === '$120 per lb (1 quote)', 'ranges read as dollars with their unit and quote count');
  check(quoteRanges(rows, 'resin').length === 0 && quoteRanges([], 'hash').length === 0, 'no quotes means no range, not a zero');
}

// ---------------------------------------------------------------- sales stay out of Purchasing
{
  const salesFiles = ['src/components/sales/SalesWorkspace.tsx', 'src/components/sales/TargetsPanel.tsx', 'src/lib/sales/handlers.ts', 'src/lib/sales/desk.ts', 'src/app/sales/page.tsx'].map(src).join('\n');
  check(!/purchasing/i.test(salesFiles), 'Sales screens and handlers never mention or fetch Purchasing');
  check(!builtPortals(rep).includes('purchasing') && !builtPortals(nick).includes('purchasing') && landingFor(rep) === '/sales', 'a rep and the sales manager have no Purchasing portal link and land on Sales');
  const gate = src('src/lib/portals/gate.ts');
  check(gate.includes('if (!canOpenPortal(session.access, portal)) notFound();'), 'the /purchasing page answers 404 to anyone without the Purchasing portal');
  check(!/purchas/i.test(src('src/lib/portals/signinRate.ts')) , 'sign-in code has no Purchasing special case beyond the access model');
}

// ---------------------------------------------------------------- screen and source
{
  const html = renderToStaticMarkup(createElement(PurchasingWorkspace));
  check(html.includes('Categories') && PURCHASING_CATEGORIES.every((c) => html.includes(CATEGORY_LABEL[c].replace(/&/g, '&amp;'))), 'the screen lists every category');
  check(html.includes('Loading supplier inquiries'), 'the screen loads inquiries from the API');
  const ui = src('src/components/purchasing/PurchasingWorkspace.tsx');
  check(!/bond/i.test(ui) && !/#[0-9a-f]{6}\b|font-family/i.test(ui), 'CedarGrowth tokens only: no Bond, no hex colors, no fonts');
  const purchasingCode = ui + src('src/lib/purchasing/handlers.ts') + src('src/lib/purchasing/store.ts') + src('src/lib/purchasing/model.ts') + src('src/app/purchasing/page.tsx') + src('src/app/api/purchasing/inquiries/route.ts');
  check(!/bond/i.test(purchasingCode.replace(/BondRosinVapes/g, '')), 'no Bond branding, rows or project reference anywhere in Purchasing code');
  check(!/\b(sku|msrp|wholesale_price|nick|pitch_?script|talk_?track)\b/i.test(purchasingCode), 'no Bond SKUs, prices or Nick sales material in Purchasing code');
  check(!/gnuk|ziruz|supabase\.co|createClient\(|service_role|SUPABASE_[A-Z_]*KEY/i.test(purchasingCode), 'Purchasing code names no project id, key or direct database client (it uses the shared server client)');
  check(/\.rpc\('crm_purchasing_(list|get|create|update)'/.test(src('src/lib/purchasing/store.ts')) && !/\.from\(/.test(src('src/lib/purchasing/store.ts')), 'storage goes only through the four 0152 functions, never a table');
  check(ui.includes('controller.abort()') && ui.includes('Try again') && ui.includes('No inquiries match these filters.') && ui.includes('No supplier inquiries yet.'), 'the screen times out into a message with Try again, and has empty states for no data and no match');
  check(ui.includes('View only.') && ui.includes('data.canEdit ?'), 'a read-only viewer sees no add or edit controls');
  const all = ui + src('src/lib/purchasing/handlers.ts') + src('src/lib/purchasing/store.ts') + src('src/lib/purchasing/model.ts');
  check(!/canix\.|api\.canix|nabis\.com|metrc\.com|resend|sendEmail|nodemailer|gmail\.googleapis/i.test(all), 'no Canix, Nabis or Metrc calls and nothing sent');
  check(!/contact_email|contact_phone/.test(migration) && !/references public\.crm_supplier_inquiries/.test(migration), 'the purchasing table holds no contact email or phone and does not touch the web supplier form table');
  check(src('src/app/purchasing/page.tsx').includes("requirePortal('purchasing')"), 'the page is gated to the Purchasing portal');
}

if (failed > 0) {
  console.error(`${failed} purchasing self-test(s) failed.`);
  process.exit(1);
}
console.log('All purchasing self-tests passed.');
