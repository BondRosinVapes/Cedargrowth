// Route from a drafted plan and payment terms (Gary, Dec 10 2026).
// Synthetic rows only. No database and no network.
// Run: node --experimental-strip-types --import ./scripts/crm-ts-loader.mjs scripts/route-plan-selftest.ts

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { resolvePortalAccess } from '../src/lib/portals/access.ts';
import { handlePortalRead, handlePortalWrite, handleRoutePlanFile, type PortalCtx } from '../src/lib/sales/portalHandlers.ts';
import { MemoryPortalStore } from '../src/lib/sales/portalStore.ts';
import { matchPlanStores, nameKey, payerRank, planFileKind, planFileText, rankPlanStops, type PaymentTerms } from '../src/lib/sales/routePlanFile.ts';
import type { PortalRow } from '../src/lib/sales/portalModel.ts';
import { handleMarketingPlanFile, handleMarketingRouteEdit, handleMarketingRoutes, type MarketingRouteCtx } from '../src/lib/marketing/routes.ts';
import type { SalesStore } from '../src/lib/sales/store.ts';
import type { PortalAccount } from '../src/lib/sales/today.ts';
import type { StoreMetrics } from '../src/lib/sales/market.ts';

let failed = 0;
function check(cond: unknown, msg: string) {
  if (cond) console.log(`ok: ${msg}`);
  else { failed += 1; console.error(`FAIL: ${msg}`); }
}
const root = join(import.meta.dirname, '..');
const src = (p: string) => readFileSync(join(root, p), 'utf8');

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const base = { notes: '', assignedRep: 'rep1@cedargrowthco.com', accountStage: 'target' as const, wave: 1 as const, priority: 'A' as const, prioritySource: 'manual' as const, nextStep: null, followUpOn: null, stageChangedAt: null, lastTouchAt: null, lastTouchBy: null, street: '1 Main', postalCode: '14201', latitude: 42.9, longitude: -78.8 };
const accounts: PortalAccount[] = [
  { ...base, id: id(1), displayName: 'Green Leaf Dispensary', city: 'Buffalo', county: 'Erie', licenseRef: 'OCM-GREEN-1' },
  { ...base, id: id(2), displayName: 'Hudson Rosin Co', city: 'Albany', county: 'Albany', licenseRef: 'OCM-HUDSON-2' },
  { ...base, id: id(3), displayName: 'Main Street Cannabis', city: 'Rochester', county: 'Monroe', licenseRef: 'OCM-MAIN-3' },
  { ...base, id: id(4), displayName: 'Main Street Cannabis', city: 'Syracuse', county: 'Onondaga', licenseRef: 'OCM-MAIN-4' },
  { ...base, id: id(5), displayName: 'Lakeside', city: 'Oswego', county: 'Oswego', licenseRef: 'OCM-RETL-24-000123' },
  { ...base, id: id(6), displayName: 'Someone Else Store', city: 'Utica', county: 'Oneida', licenseRef: 'OCM-ELSE-6', assignedRep: 'other@cedargrowthco.com' },
];
const metric = (license: string, total: number): StoreMetrics => ({
  license, storeName: license, periodEndMonth: '2026-10-01', lookbackMonths: 12, storesInState: 10, totalLookbackK: total, totalRank: 1,
  vapeLookbackK: 1, vapeRank: 1, vapeLastMonthK: 1, vapeLast3K: 1, vapePrior3K: 1, vapeSharePct: null,
  rosinLookbackK: 1, rosinRank: 1, rosinLastMonthK: 1, rosinLast3K: 1, rosinPrior3K: 1,
});
const metrics = [metric('OCM-GREEN-1', 50), metric('OCM-HUDSON-2', 120), metric('OCM-MAIN-3', 80), metric('OCM-MAIN-4', 200), metric('OCM-ELSE-6', 999)];
const portal = new MemoryPortalStore();
const store = new Proxy({} as SalesStore, {
  get(_t, prop) {
    if (prop === 'listAccounts') return async () => ({ state: 'ok' as const, value: accounts });
    if (prop === 'latestMetrics') return async () => ({ state: 'ok' as const, value: metrics });
    return async () => ({ state: 'ok' as const, value: [] });
  },
});
const rep = resolvePortalAccess({ email: 'rep1@cedargrowthco.com', emailConfirmed: true, userId: 'u-rep', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
const nick = resolvePortalAccess({ email: 'nick@cedargrowthco.com', emailConfirmed: true, userId: 'u-nick', memberships: [] });
const ben = resolvePortalAccess({ email: 'ben@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
const ORIGIN = 'https://cedargrowth.vercel.app';
const headers = { 'content-type': 'application/json', 'x-cedargrowth-portal': '1', origin: ORIGIN, 'sec-fetch-site': 'same-origin' };
function ctx(access: ReturnType<typeof resolvePortalAccess>, request: Request): PortalCtx {
  return { enabled: true, access, identity: { email: access.email, userId: access.userId }, request, store, today: '2026-12-10', portal, signedIn: true };
}
const post = (access: ReturnType<typeof resolvePortalAccess>, body: unknown) => handlePortalWrite(ctx(access, new Request(`${ORIGIN}/api/sales/portal`, { method: 'POST', headers, body: JSON.stringify(body) })));
const planPost = (access: ReturnType<typeof resolvePortalAccess>, body: unknown) => handleRoutePlanFile(ctx(access, new Request(`${ORIGIN}/api/sales/portal/plan-file`, { method: 'POST', headers, body: JSON.stringify(body) })));
const read = (access: ReturnType<typeof resolvePortalAccess>) => handlePortalRead(ctx(access, new Request(`${ORIGIN}/api/sales/portal`)));

// Matching and ranking, pure.
check(nameKey('The Green Leaf Dispensary, LLC') === 'green leaf', 'store names drop words like the, dispensary and LLC');
check(payerRank('prepaid') < payerRank('net_15') && payerRank('net_15') < payerRank('net_30') && payerRank('net_30') < payerRank(null) && payerRank(null) < payerRank('cod'), 'payer order: Prepaid, Net 15, Net 30, not set, COD');
check(planFileKind('plan.docx', null) === 'docx' && planFileKind('x.PDF', null) === 'pdf' && planFileKind('x.xlsx', null) === 'xlsx' && planFileKind('x.csv', null) === 'text' && planFileKind('x.doc', null) === null && planFileKind('x.xls', null) === null, 'reads .docx, .pdf, .xlsx, CSV and text; old .doc and .xls are refused');

const rowsFor = async (access: ReturnType<typeof resolvePortalAccess>) => (await read(access)).body.rows as PortalRow[];
const nickRows = await rowsFor(nick);
const planText = ['Tuesday plan - west', 'Green Leaf Dispensary, Buffalo', 'Hudson Rosin Co', 'Main Street Cannabis (Rochester)', 'Main Street Cannabis', 'Not A Real Store LLC', 'OCM-RETL-24-000123', 'Green Leaf again'].join('\n');
const matched = matchPlanStores(planText, nickRows);
check(matched.stops.map((row) => row.id).join() === [id(1), id(2), id(3), id(5)].join(), 'names, a name plus city and a license number all match, once each');
check(matched.ambiguous.length === 1 && matched.ambiguous[0] === 'Main Street Cannabis', 'a name two stores share, with no city, is listed as unclear');
check(matched.unmatched.includes('Not A Real Store LLC') && matched.unmatched.includes('Tuesday plan - west'), 'lines that match no store are listed, never guessed');
const terms = new Map<string, PaymentTerms>([[id(1), 'net_30'], [id(3), 'prepaid'], [id(5), 'net_15'], [id(4), 'cod']]);
check(rankPlanStops(matched.stops, terms).map((row) => row.id).join() === [id(3), id(5), id(1), id(2)].join(), 'best payers first, then highest sales');
const sameTerms = new Map<string, PaymentTerms>();
check(rankPlanStops(matched.stops, sameTerms).map((row) => row.id).join() === [id(2), id(3), id(1), id(5)].join(), 'with no terms set, highest sales first and no figure last');

// Reading real files.
const docx = await planFileText('docx', readFileSync(join(root, 'scripts/fixtures/route-plan.docx')));
check(docx.includes('Hudson Rosin Co') && docx.includes('OCM-RETL-24-000123'), 'a Word file is read');
const pdf = await planFileText('pdf', readFileSync(join(root, 'scripts/fixtures/route-plan.pdf')));
check(pdf.includes('Hudson Rosin Co') && pdf.includes('Main Street Cannabis (Rochester)'), 'a PDF is read line by line');
const book = new ExcelJS.Workbook();
const sheet = book.addWorksheet('Plan');
sheet.addRow(['Store', 'City']);
sheet.addRow(['Green Leaf Dispensary', 'Buffalo']);
sheet.addRow(['Main Street Cannabis', 'Syracuse']);
const xlsx = Buffer.from(await book.xlsx.writeBuffer());
const xlsxText = await planFileText('xlsx', xlsx);
check(matchPlanStores(xlsxText, nickRows).stops.map((row) => row.id).join() === [id(1), id(4)].join(), 'an Excel sheet is read, with the city column settling a shared name');

// Payment terms, discount and wholesale price. A rep sets them on an assigned
// store. Another store is refused. Nick can set them on any store.
const nickTerms = await post(nick, { action: 'save_account', accountId: id(3), paymentTerms: 'prepaid' });
check(nickTerms.status === 200 && nickTerms.body.termsSaved === true && portal.paymentTerms.get(id(3)) === 'prepaid', 'Nick sets payment terms');
await post(nick, { action: 'save_account', accountId: id(5), paymentTerms: 'net_15' });
await post(nick, { action: 'save_account', accountId: id(1), paymentTerms: 'cod' });
const refused = await post(rep, { action: 'save_account', accountId: id(6), paymentTerms: 'prepaid', discountPercent: '10', wholesalePrice: '40' });
check(refused.status === 404 && !portal.paymentTerms.has(id(6)) && !portal.commercial.has(id(6)), 'a rep is refused on a store that is not assigned to them');
const badTerms = await post(nick, { action: 'save_account', accountId: id(1), paymentTerms: 'net_60' });
check(badTerms.status === 400 && portal.paymentTerms.get(id(1)) === 'cod', 'unknown payment terms are refused');
const badDiscount = await post(rep, { action: 'save_account', accountId: id(1), discountPercent: '150' });
check(badDiscount.status === 400 && portal.commercial.get(id(1))?.discountPercent == null, 'a discount over 100 is refused');
const nickRead = await read(nick);
check((nickRead.body.paymentTerms as Record<string, string>)[id(3)] === 'prepaid', 'the read carries payment terms');
const repRead = await read(rep);
check(!(id(6) in ((repRead.body.paymentTerms ?? {}) as Record<string, string>)), 'a rep only gets terms for stores they can see');

// Building a route from a file.
const b64 = (text: string) => Buffer.from(text).toString('base64');
const built = await planPost(rep, { name: 'Tuesday plan.csv', type: 'text/csv', data: b64(`${planText}\nSomeone Else Store`), routeOn: '2026-12-15', startFrom: 'buffalo' });
const order = built.body.order as { accountId: string; terms: string | null }[];
check(built.status === 201 && built.body.persisted === true, 'a route is saved from the plan');
check(order.map((stop) => stop.accountId).join() === [id(3), id(5), id(2), id(1)].join(), 'stops run Prepaid, Net 15, not set, COD');
const pricingLines = () => portal.activity.filter((row) => /^(Payment terms|Discount|Wholesale price):/.test(row.summary));
const forbid = 'Only the sales manager or an admin sets payment terms, discount, and wholesale price.';
const termsDenied = await post(rep, { action: 'save_account', accountId: id(1), notes: 'Should not save', paymentTerms: 'prepaid' });
check(termsDenied.status === 403 && termsDenied.body.reason === forbid && portal.paymentTerms.get(id(1)) === 'cod' && !portal.patches.some((row) => row.patch.notes === 'Should not save'), 'a rep cannot change payment terms on their own store, and nothing else is written');
const discountDenied = await post(rep, { action: 'save_account', accountId: id(1), discountPercent: '10' });
check(discountDenied.status === 403 && portal.commercial.get(id(1))?.discountPercent == null, 'a rep cannot change the discount on their own store');
const priceDenied = await post(rep, { action: 'save_account', accountId: id(1), wholesalePrice: '45.50' });
check(priceDenied.status === 403 && portal.commercial.get(id(1))?.wholesalePriceCents == null, 'a rep cannot change the wholesale price on their own store');
const noteSave = await post(rep, { action: 'save_account', accountId: id(1), notes: 'Left a card' });
check(noteSave.status === 200 && portal.patches.some((row) => row.accountId === id(1) && row.patch.notes === 'Left a card') && portal.paymentTerms.get(id(1)) === 'cod', 'a rep can still save an ordinary field on their own store');
const before = pricingLines().length;
const nickOwn = await post(nick, { action: 'save_account', accountId: id(1), paymentTerms: 'prepaid', discountPercent: '10', wholesalePrice: '45.50' });
const nickLines = pricingLines().slice(0, pricingLines().length - before);
check(nickOwn.status === 200 && portal.paymentTerms.get(id(1)) === 'prepaid' && portal.commercial.get(id(1))?.discountPercent === 10 && portal.commercial.get(id(1))?.wholesalePriceCents === 4550, 'the sales manager sets payment terms, discount and wholesale price');
check(nickLines.some((row) => row.summary === 'Payment terms: COD to Prepaid by nick@cedargrowthco.com' && row.actor === 'nick@cedargrowthco.com') && nickLines.some((row) => row.summary === 'Discount: Not set to 10% by nick@cedargrowthco.com') && nickLines.some((row) => row.summary === 'Wholesale price: Not set to $45.50 by nick@cedargrowthco.com'), 'a manager pricing change is logged with who, the old value, and the new value');
const gary = resolvePortalAccess({ email: 'gary@cedargrowthco.com', emailConfirmed: true, userId: 'u-gary', memberships: [] });
const adminSet = await post(gary, { action: 'save_account', accountId: id(6), paymentTerms: 'net_30', discountPercent: '5', wholesalePrice: '40' });
const adminLines = pricingLines().filter((row) => row.accountId === id(6));
check(adminSet.status === 200 && portal.paymentTerms.get(id(6)) === 'net_30' && portal.commercial.get(id(6))?.discountPercent === 5 && portal.commercial.get(id(6))?.wholesalePriceCents === 4000 && adminLines.some((row) => row.actor === 'gary@cedargrowthco.com' && row.summary.startsWith('Payment terms:')), 'an admin sets pricing on any store and the change is logged');
const portalSrc = src('src/components/sales/SalesPortal.tsx');
check(portalSrc.includes('testid="cg-terms"') && portalSrc.includes('data-testid="cg-terms-read"') && portalSrc.includes('data-testid="cg-discount-read"') && portalSrc.includes('data-testid="cg-wholesale-read"') && portalSrc.includes('canPriority && typeof terms'), 'reps see pricing read-only; the manager and an admin can edit it');
check(!order.some((stop) => stop.accountId === id(6)), "a rep's route never picks up a store that is not theirs");
const route = portal.routes.find((row) => row.id === built.body.id);
check(route?.routeOn === '2026-12-15' && route.kind === 'day' && route.label.startsWith('Tuesday plan') && route.stops.length === 4 && route.ownerEmail === 'rep1@cedargrowthco.com', 'the route is a day route on the chosen date, named after the file');
const wordBuilt = await planPost(nick, { name: 'route-plan.docx', type: '', data: readFileSync(join(root, 'scripts/fixtures/route-plan.docx')).toString('base64'), routeOn: '2026-12-16' });
check(wordBuilt.status === 201 && (wordBuilt.body.stops as number) === 4, 'a Word plan builds a route');
const none = await planPost(rep, { name: 'empty.txt', data: b64('nothing here at all') });
check(none.status === 200 && none.body.persisted === false && (none.body.unmatched as string[]).length === 1, 'a plan that names no stores saves nothing and says why');
const oldDoc = await planPost(rep, { name: 'plan.doc', data: b64('x') });
check(oldDoc.status === 400 && String(oldDoc.body.reason).includes('.docx'), 'an old .doc file is refused with a tip');
const broken = await planPost(rep, { name: 'plan.pdf', data: b64('not a pdf') });
check(broken.status === 400, 'a broken file is refused');
const purchasing = await planPost(ben, { name: 'plan.csv', data: b64('Hudson Rosin Co') });
check(purchasing.status === 403, 'Purchasing cannot build a Sales route');
const noHeader = await handleRoutePlanFile(ctx(rep, new Request(`${ORIGIN}/api/sales/portal/plan-file`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'p.csv', data: b64('Hudson Rosin Co') }) })));
check(noHeader.status === 403, 'the write header is required');

// Marketing routes: Robyn, Torrie and admins; every open CedarGrowth store;
// own routes only; no dollar figures; kept out of Sales.
{
  const robyn = resolvePortalAccess({ email: 'robyn@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
  const torrie = resolvePortalAccess({ email: 'torrie@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
  const targets = accounts.map((row) => ({ id: row.id, displayName: row.displayName, city: row.city, county: row.county, status: 'prospect' as const, licenseRef: row.licenseRef, assignedRep: row.assignedRep, accountStage: row.accountStage, wave: row.wave, priority: row.priority, lastTouchAt: null }));
  const mkt = { listTargets: async () => ({ state: 'ok' as const, value: targets }), listMarketingNotes: async () => ({ state: 'ok' as const, value: [] }) };
  const mctx = (access: ReturnType<typeof resolvePortalAccess>, request: Request): MarketingRouteCtx => ({ enabled: true, access, identity: { email: access.email, userId: access.userId }, request, store, today: '2026-12-10', portal, signedIn: true, crm: {} as MarketingRouteCtx['crm'], mkt });
  const mplan = (access: ReturnType<typeof resolvePortalAccess>, body: unknown) => handleMarketingPlanFile(mctx(access, new Request(`${ORIGIN}/api/marketing/routes/plan-file`, { method: 'POST', headers, body: JSON.stringify(body) })));
  const built = await mplan(robyn, { name: 'Pop-ups.csv', data: b64(`${planText}\nSomeone Else Store`), routeOn: '2026-12-17' });
  const order = built.body.order as { accountId: string; totalK: number | null }[];
  check(built.status === 201 && order.some((stop) => stop.accountId === id(2)), 'Robyn builds a marketing route from a plan');
  check(order[0].accountId === id(3) && order.every((stop) => stop.totalK === null) && !JSON.stringify(built.body).includes('999'), 'marketing routes keep the payer order and show no dollar figures');
  const list = await handleMarketingRoutes(mctx(robyn, new Request(`${ORIGIN}/api/marketing/routes`)));
  const mine = list.body.routes as { id: string; label: string }[];
  check(list.status === 200 && mine.length === 1 && mine[0].label.startsWith('Pop-ups'), 'Robyn sees her route');
  const torrieList = await handleMarketingRoutes(mctx(torrie, new Request(`${ORIGIN}/api/marketing/routes`)));
  check((torrieList.body.routes as unknown[]).length === 0, "Torrie does not see Robyn's route");
  const medit = (access: ReturnType<typeof resolvePortalAccess>, body: unknown) => handleMarketingRouteEdit(mctx(access, new Request(`${ORIGIN}/api/marketing/routes`, { method: 'POST', headers, body: JSON.stringify(body) })));
  check((await medit(torrie, { routeId: built.body.id, op: 'delete' })).status === 404, "Torrie cannot change Robyn's route");
  check((await medit(robyn, { routeId: built.body.id, op: 'visit', accountId: id(3) })).status === 200 && portal.routes.find((row) => row.id === built.body.id)?.stops.find((stop) => stop.accountId === id(3))?.visited === true, 'Robyn marks a stop visited');
  check((await mplan(rep, { name: 'p.csv', data: b64('Hudson Rosin Co') })).status === 404 && (await mplan(ben, { name: 'p.csv', data: b64('Hudson Rosin Co') })).status === 404, 'salespeople and Purchasing cannot build marketing routes');
  const nickView = await read(nick);
  check(!(nickView.body.routes as { id: string }[]).some((row) => row.id === built.body.id), 'marketing routes stay out of the Sales portal, even for Nick');
}

const ui = src('src/components/sales/SalesPortal.tsx');
check(ui.includes('<PlanFileDrop endpoint="/api/sales/portal/plan-file"'), 'the Route tab has the plan drop');
check(!src('src/components/sales/PlanFileDrop.tsx').includes('routePlanFile'), 'the browser box does not pull in the file readers');

if (failed) {
  console.error(`${failed} route plan check(s) failed`);
  process.exit(1);
}
console.log('route plan selftest passed');
