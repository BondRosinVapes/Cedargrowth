// BOND CRM parity: tiers, reasons, pitch points, Worth knowing, pre-roll and
// top-target ranking. Pure functions, synthetic rows only.
import { keyData, kFmt, periods, pitchPointsFor, reasons, tierOf, topTargets, type InsightRow } from '../src/lib/sales/insights.ts';
import type { MarketSeries } from '../src/lib/sales/market.ts';

let fails = 0;
function check(ok: boolean, label: string) { if (ok) console.log(`ok: ${label}`); else { fails++; console.log(`FAIL: ${label}`); } }

const base: InsightRow = {
  id: 'a1', displayName: 'Test Store', city: 'Buffalo', region: 'Western New York', wave: 1, priority: 'A', stage: 'target', stageLabel: 'Target', nextStep: '', followUpOn: null, isChain: false,
  buyerName: null, storePhone: null, storeEmail: null, rosinK: 45, vapeK: 900, totalK: 3000, rosinLastK: 5, vapeLastK: 80, vapeRank: 10, rosinRank: 4, totalRank: 20, vapeSharePct: 35,
  vapeL3: 260, vapeP3: 200, rosinL3: 15, rosinP3: 10, brands: [['BRAND X', 30], ['BRAND Y', 10]], preroll: { n: 12, br: [['PR ONE', 8], ['KIEF CO', 4]], week: '2026-12-07' }, hoodieName: 'Test Store - Buffalo', street: '1 Main St', postalCode: '14202',
};
const market: MarketSeries = { months: ['Nov 2025', 'Dec 2025', 'Jan 2026', 'Feb 2026', 'Mar 2026', 'Apr 2026'], monthly: { rosin: { all: [10, 10, 10, 12, 13, 14] }, vape: { all: [100, 100, 100, 100, 100, 100] } }, brands: { all: [{ b: 'BRAND X', t: 100, o: 10, l3: 60, p3: 40, n: 50 }] }, prerollBrands: ['PR ONE', 'KIEF CO'], prerollKief: ['KIEF CO'], updated: '2026-12-10' };
const p = periods(market);

check(kFmt(1250) === '$1.25M' && kFmt(40) === '$40K' && kFmt(0) === '$0' && kFmt(4.25) === '$4.3K', 'money reads like the BOND CRM');
check(tierOf(base) === 1 && tierOf({ ...base, rosinK: 16 }) === 2 && tierOf({ ...base, rosinK: 1, vapeK: 801 }) === 2 && tierOf({ ...base, rosinK: 6, vapeK: 100 }) === 3 && tierOf({ ...base, rosinK: 1, vapeK: 100 }) === 4 && tierOf({ ...base, vapeK: null }) === 5, 'tier rules match');
const r = reasons(base, p, '2026-12-10', new Set());
check(r.head === 'Proven rosin vape buyer' && r.lines.some((l) => l.includes('BRAND X owns 67%')) && r.act.startsWith('Find the buyer'), 'why this account: head, shelf owner, next action');
check(reasons({ ...base, followUpOn: '2026-12-01', nextStep: 'Call back' }, p, '2026-12-10', new Set()).act.startsWith('Follow-up overdue'), 'an overdue follow-up leads the next action');
const pitch = pitchPointsFor(base, p, [{ accountId: 'a1', name: 'Jane Buyer', title: 'Buyer', phone: '555' }], null, 'Prices not on file.', new Set(['KIEF CO']), true);
const keys = pitch.map(([k]) => k);
check(['Who to see', 'Open with', 'Competition', 'Pre-rolls', 'Timing', 'Their customer', 'Local angle', 'The numbers', 'Offer', 'The ask'].every((k) => keys.includes(k)), 'pitch points cover every BOND CRM heading');
check(pitch.find(([k]) => k === 'The ask')?.[1].startsWith('Ask Jane') === true && pitch.find(([k]) => k === 'The numbers')?.[1] === 'Prices not on file.', 'the ask uses the buyer name; the price line is CedarGrowth’s');
const kd = keyData([base], market, p, new Set(['KIEF CO']), new Set(), '2026-12-10').map((x) => x.text);
check(kd.some((t) => t.startsWith('Market:')) && kd.some((t) => t.startsWith('Pre-rolls (Wave 1)')) && kd.some((t) => t.startsWith('Whole-lineup pitch')) && kd.some((t) => t.startsWith('Competition:')) && kd.some((t) => t.startsWith('Contacts:')), 'worth knowing lines');
const missingMarket = { months: market.months } as MarketSeries;
let missingThrew = false;
let missingLines: string[] = [];
try {
  missingLines = keyData([base], missingMarket, p, new Set(['KIEF CO']), new Set(), '2026-12-10').map((x) => x.text);
} catch {
  missingThrew = true;
}
check(!missingThrew && !missingLines.some((t) => t.startsWith('Market:')) && kd.some((t) => t.startsWith('Market:')), 'a market row without monthly series does not crash, and a complete series still shows the market line');
check(topTargets([{ ...base, id: 'lo', rosinK: 20, preroll: null }, base, { ...base, id: 'done', stage: 'pitched' }]).map((a) => a.id).join() === 'a1,lo', 'top targets: A + Target only, ranked by rosin and pre-rolls');
check(!/[–—]/.test(JSON.stringify({ r, pitch, kd })), 'no em or en dashes in generated text');
if (fails) { console.log(`${fails} failed`); process.exit(1); }
console.log('sales insights selftest passed');
