// Purchasing shell: categories, inquiry parsing, API gating, screen.
// Run: node --experimental-strip-types --import ./scripts/crm-ts-loader.mjs scripts/purchasing-selftest.ts
// Synthetic rows only. No database, no network.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CATEGORY_LABEL, PURCHASING_CATEGORIES, dollarsToCents, formatPrice, inquiryFromRow, parseInquiry, parseQuantity, type Inquiry, type InquiryWrite } from '../src/lib/purchasing/model.ts';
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
check(landingFor(thomas) === '/purchasing' && landingFor(ben) === '/purchasing' && builtPortals(thomas).join() === 'purchasing', 'thomas@ and ben@ land on /purchasing');
check(builtPortals(admin).includes('purchasing'), 'admins can open Purchasing');
check(canEditPurchasing(thomas) && canEditPurchasing(admin) && !canEditPurchasing(rep) && !canEditPurchasing(nick), 'only purchasing staff and admins can edit');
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
  check(made.status === 201 && calls.at(-1)?.op === 'create' && calls.at(-1)?.actor === 'thomas@cedargrowthco.com' && calls.at(-1)?.input?.quoted_price_cents === '180000', 'purchasing staff create an inquiry as themselves');
  check((await write(ben, { action: 'create', category: 'premium_flower' })).status === 400, 'an invalid create is refused with a reason');
  const changed = await write(admin, { action: 'update', id: ROW.id, status: 'sampling' });
  check(changed.status === 200 && calls.at(-1)?.op === 'update' && calls.at(-1)?.actor === 'ops@cedargrowthco.com' && Object.keys(calls.at(-1)?.input ?? {}).join() === 'status', 'an admin updates only the field sent');
  check((await write(admin, { action: 'update', id: 'nope', status: 'closed' })).status === 404, 'update with a bad id is not found');
  check((await write(admin, { action: 'delete', id: ROW.id })).status === 400, 'there is no delete action');
}

// ---------------------------------------------------------------- screen and source
{
  const html = renderToStaticMarkup(createElement(PurchasingWorkspace));
  check(html.includes('Categories') && PURCHASING_CATEGORIES.every((c) => html.includes(CATEGORY_LABEL[c].replace(/&/g, '&amp;'))), 'the screen lists every category');
  check(html.includes('Loading supplier inquiries'), 'the screen loads inquiries from the API');
  const ui = src('src/components/purchasing/PurchasingWorkspace.tsx');
  check(!/bond/i.test(ui) && !/#[0-9a-f]{6}\b|font-family/i.test(ui), 'CedarGrowth tokens only: no Bond, no hex colors, no fonts');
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
