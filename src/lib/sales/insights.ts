// Sales insights, ported from the BOND CRM prototype so the CedarGrowth portal
// works the same way: tiers, "Why this account", pitch points, Worth knowing,
// competition and pre-roll analysis. Pure functions over portal rows.
// Wording is CedarGrowth's. Figures are USD thousands from published Hoodie data.

import type { MarketSeries } from './market';

export type InsightRow = {
  id: string; displayName: string; city: string | null; region: string; wave: number | null; priority: string | null;
  stage: string | null; stageLabel: string; nextStep: string; followUpOn: string | null; isChain: boolean;
  buyerName: string | null; storePhone: string | null; storeEmail: string | null;
  rosinK: number | null; vapeK: number | null; totalK: number | null; rosinLastK: number | null; vapeLastK: number | null;
  vapeRank: number | null; rosinRank: number | null; totalRank: number | null; vapeSharePct: number | null;
  vapeL3: number | null; vapeP3: number | null; rosinL3: number | null; rosinP3: number | null;
  brands: [string, number][]; preroll: { n: number; br: [string, number][]; week: string } | null;
  hoodieName: string | null; street: string | null; postalCode: string | null;
};
export type InsightContact = { accountId: string | null; name: string; title: string | null; phone: string | null };

export const WON_STAGES = ['first_order', 'active_account'];
const CLOSED = ['first_order', 'active_account', 'not_a_fit'];

// Display a $K figure the way the BOND CRM does: $1.25M, $40K, $0.
export function kFmt(n: number | null | undefined): string {
  if (!n) return '$0';
  if (n >= 1000) return `$${(n / 1000).toFixed(2)}M`;
  return `$${n >= 10 ? Math.round(n) : Number(n.toFixed(1))}K`;
}
export function pctOf(a: number, b: number): string {
  return b ? `${Math.round((100 * a) / b)}%` : 'n/a';
}
export function signedPct(x: number | null): string {
  if (x === null || !Number.isFinite(x)) return 'n/a';
  return `${x >= 0 ? '+' : ''}${Math.round(100 * x)}%`;
}
export const priorityLabel = (p: string | null) => (p === 'verify_open' ? 'Verify open' : p ?? 'No priority');

// Period labels from the published market months ("Nov 2025" ... "Oct 2026").
export type Periods = { HP: string; HPY: string; HL: string; HLL: string; HQ: string; HPRV: string };
// Missing market data, or a published row without a monthly series, must not
// throw. A complete series is returned unchanged.
export function monthlyAll(market: MarketSeries | null | undefined, kind: 'rosin' | 'vape'): number[] {
  const all = market?.monthly?.[kind]?.all;
  return Array.isArray(all) ? all : [];
}

export function periods(market: MarketSeries | null): Periods {
  const M = market?.months ?? [];
  const n = M.length;
  if (n < 6) return { HP: '12 mo', HPY: 'the last 12 months', HL: 'last month', HLL: 'last month', HQ: 'last 3 months', HPRV: 'the 3 months before' };
  const mo = (m: string) => m.split(' ')[0];
  const full = (m: string) => new Date(`${mo(m)} 1, 2000`).toLocaleString('en-US', { month: 'long' });
  return { HP: `${n} mo`, HPY: `${M[0]} to ${M[n - 1]}`, HL: mo(M[n - 1]), HLL: full(M[n - 1]), HQ: `${mo(M[n - 3])} to ${mo(M[n - 1])}`, HPRV: `${mo(M[n - 6])} to ${mo(M[n - 4])}` };
}

// Tier 1: $40K+ rosin vapes. 2: $15K+ rosin or $800K+ vapes. 3: $300K+ vapes or $5K+ rosin. 4: the rest. 5: no Hoodie match.
export function tierOf(a: InsightRow): 1 | 2 | 3 | 4 | 5 {
  if (a.vapeK === null) return 5;
  const r = a.rosinK ?? 0;
  const v = a.vapeK ?? 0;
  return r >= 40 ? 1 : r >= 15 || v >= 800 ? 2 : v >= 300 || r >= 5 ? 3 : 4;
}
export const TIER_RULE = ['', '$40K+ rosin vapes', '$15K+ rosin or $800K+ vapes', '$300K+ vapes or $5K+ rosin', 'Everything else'];

export function growth(l3: number | null, p3: number | null): number | null {
  return l3 !== null && p3 ? l3 / p3 - 1 : null;
}
export function openShelf(a: InsightRow): boolean {
  return (a.rosinK ?? 0) >= 20 && a.brands.length > 0 && a.brands[0][1] / (a.rosinK as number) < 0.5;
}

const NEXT_BY_STAGE: Record<string, string> = {
  buyer_identified: 'Book a meeting or drop in to show the lineup and pricing.',
  pitched: "Get samples in the buyer's and staff's hands.",
  sampling: 'Follow up for feedback 7 to 10 days after the drop, then ask for an opening order.',
  vendor_setup: 'Finish vendor paperwork (vendor form, W-9, COAs) and lock the opening package and delivery date.',
  first_order: 'Train budtenders and check sell-through 2 to 3 weeks after delivery.',
  active_account: 'Keep the reorder rhythm going and introduce new SKUs.',
  lapsed: 'No reorder in 60+ days. Find out why and win them back.',
  not_now: 'Parked. Check back on the follow-up date.',
  not_a_fit: 'Closed out. No action needed.',
};

export function hasContact(a: InsightRow, linked: Set<string>): boolean {
  return !!(a.buyerName || a.storeEmail || a.storePhone || linked.has(a.id));
}

export function reasons(a: InsightRow, p: Periods, today: string, linked: Set<string>): { head: string; tier: number; lines: string[]; act: string } {
  const L: string[] = [];
  const r = a.rosinK ?? 0;
  const v = a.vapeK;
  let head: string;
  if (v === null) {
    head = 'No Hoodie sales data yet';
    L.push('Not matched in Hoodie, so there are no sales numbers. Check it is open and selling before spending a trip on it.');
  } else if (r >= 40) {
    head = 'Proven rosin vape buyer';
    L.push(`Sold ${kFmt(r)} in rosin vapes over the last ${p.HP}${a.rosinRank ? ` (#${a.rosinRank} in NY)` : ''}. Their shoppers already pay for rosin, so CedarGrowth fits the shelf.`);
  } else if (r >= 15) {
    head = 'Sells rosin vapes, room to grow';
    L.push(`${kFmt(r)} in rosin vapes over the last ${p.HP}. Rosin is a real but small line here; CedarGrowth can be the premium rosin option.`);
  } else if (v >= 800) {
    head = 'Big vape store, little rosin';
    L.push(`${kFmt(v)} in vapes but only ${kFmt(r)} in rosin over the last ${p.HP}. High traffic for vapes; pitch CedarGrowth as their rosin line.`);
  } else {
    head = v >= 300 ? 'Solid vape store' : 'Smaller vape store';
    L.push(`${kFmt(v)} in vapes and ${kFmt(r)} in rosin vapes over the last ${p.HP}.`);
  }
  if ((a.rosinP3 ?? 0) >= 3) {
    const g = (a.rosinL3 ?? 0) / (a.rosinP3 as number) - 1;
    L.push(`Rosin vapes ${g >= 0 ? 'up' : 'down'} ${Math.abs(Math.round(100 * g))}% (${p.HQ} vs ${p.HPRV})${g >= 0.25 ? ': momentum is on your side' : g <= -0.25 ? ': ask what changed' : ''}.`);
  } else if ((a.vapeP3 ?? 0) >= 40) {
    const g = (a.vapeL3 ?? 0) / (a.vapeP3 as number) - 1;
    L.push(`All vapes ${g >= 0 ? 'up' : 'down'} ${Math.abs(Math.round(100 * g))}% (${p.HQ} vs ${p.HPRV}).`);
  }
  if (a.brands.length && r > 0) {
    const [b, x] = a.brands[0];
    const sh = Math.round((100 * x) / r);
    L.push(sh < 50 ? `Open shelf: no brand has half of rosin vape sales (top is ${b} at ${sh}%).` : `${b} owns ${sh}% of rosin vape sales here; position CedarGrowth as the alternative to ${b}.`);
  }
  if ((a.vapeSharePct ?? 0) >= 30) L.push(`Vapes are ${a.vapeSharePct}% of the store's sales, so it draws vape shoppers.`);
  if (a.isChain) L.push('Chain or registered organization: buying is centralized and slower.');
  if (a.wave) L.push(`Wave ${a.wave} · ${a.region}.`);
  let act: string;
  if (a.followUpOn && a.followUpOn <= today) act = `Follow-up ${a.followUpOn < today ? 'overdue' : 'due today'} (${a.followUpOn})${a.nextStep ? `: ${a.nextStep}` : ''}.`;
  else if (a.stage === 'target' || !a.stage) act = hasContact(a, linked) ? `Reach out to ${a.buyerName || 'the contact on file'} and ask for a buyer meeting.` : 'Find the buyer: no contact on file yet. Add one after your first call or visit.';
  else act = a.nextStep || NEXT_BY_STAGE[a.stage] || '';
  return { head, tier: tierOf(a), lines: L, act };
}

const WNY = ['Western New York', 'Finger Lakes', 'Central New York'];
export const PACKAGE_UNITS: Record<string, string> = { focused: '20 units', assortment: '30 units', full: '60 units' };

export function pitchPointsFor(a: InsightRow, p: Periods, contacts: InsightContact[], lastActivity: { happenedOn: string; kind: string; summary: string } | null, priceLine: string, kief: Set<string>, hasPrerollData: boolean): [string, string][] {
  const P: [string, string][] = [];
  const r = a.rosinK ?? 0;
  const v = a.vapeK;
  const mine = contacts.filter((c) => c.accountId === a.id);
  const bc = mine.find((c) => /buy|purchas|inventory|owner|manager/i.test(c.title ?? '')) ?? mine[0];
  const bn = bc ? bc.name.split(' ')[0] : '';
  if (bc) P.push(['Who to see', `${bc.name}${bc.title ? ` (${bc.title})` : ''}${bc.phone ? ` · ${bc.phone}` : ''}`]);
  if (lastActivity) P.push(['Last touch', `${lastActivity.happenedOn} · ${lastActivity.kind}: "${lastActivity.summary}". Pick up where that left off.`]);
  if (v === null) P.push(['Open with', 'Ask how vapes and rosin are selling for them right now. There is no outside sales data on this store yet, so let them tell you.']);
  else if (r >= 40) P.push(['Open with', `"Your shoppers already buy rosin vapes: about ${kFmt(r)} over the last ${p.HP}${a.rosinRank ? `, top ${a.rosinRank} in New York` : ''}. CedarGrowth is built for exactly that customer."`]);
  else if (r >= 5) P.push(['Open with', `"You sell some rosin vapes (about ${kFmt(r)} over the last ${p.HP}) but vapes overall do ${kFmt(v)}. There is room to turn more of those vape shoppers into rosin buyers."`]);
  else P.push(['Open with', `"Vapes do about ${kFmt(v)} over the last ${p.HP} here, but almost none of it is rosin. A rosin vape gives your regulars a premium step up you don't carry yet."`]);
  if (a.brands.length && r > 0) {
    const [b, x] = a.brands[0];
    const sh = Math.round((100 * x) / r);
    const others = a.brands.slice(1).map((z) => z[0]).join(' and ');
    P.push(['Competition', sh >= 50 ? `${b} has about ${sh}% of their rosin vape sales. Pitch CedarGrowth as the second rosin option so they are not relying on one brand, and so shoppers who want something new have a choice.` : `No brand owns this shelf: ${b} leads with ${sh}%${others ? `, then ${others}` : ''}. An open shelf means a new brand can win a facing on product and service.`]);
  }
  if (hasPrerollData && a.preroll) {
    const hr = a.preroll.br.filter(([b]) => !kief.has(b));
    if (hr.length) P.push(['Pre-rolls', `They list ${a.preroll.n} hash/rosin infused pre-rolls, led by ${hr.slice(0, 2).map((z) => z[0]).join(' and ')}. Put the CedarGrowth infused pre-rolls next to them.`]);
    else if (a.preroll.n) P.push(['Pre-rolls', `Their infused pre-rolls are kief only (${a.preroll.br.map((z) => z[0]).join(', ')}). CedarGrowth brings hash rosin to that shelf.`]);
    else P.push(['Pre-rolls', 'No hash/rosin infused pre-rolls on their menu. The CedarGrowth 1g infused pre-roll is a low-risk way to start the category.']);
  }
  const rg = growth(a.rosinL3, a.rosinP3);
  if ((a.rosinP3 ?? 0) >= 3 && rg !== null) {
    if (rg >= 0.15) P.push(['Timing', `Their rosin vape sales are up ${Math.round(100 * rg)}% in ${p.HQ} vs ${p.HPRV}. Stock up before the demand outruns their current brands.`]);
    else if (rg <= -0.15) P.push(['Timing', `Their rosin vape sales dipped ${Math.round(-100 * rg)}% (${p.HQ} vs ${p.HPRV}). Something new on the shelf can win back interest.`]);
  } else {
    const vg = growth(a.vapeL3, a.vapeP3);
    if ((a.vapeP3 ?? 0) >= 40 && vg !== null && vg >= 0.15) P.push(['Timing', `Vape sales are up ${Math.round(100 * vg)}% (${p.HQ} vs ${p.HPRV}), so traffic for vapes is growing.`]);
  }
  if ((a.vapeSharePct ?? 0) >= 30) P.push(['Their customer', `Vapes are ${a.vapeSharePct}% of the store's sales, so this is a vape-first crowd that notices new vape brands.`]);
  if (WNY.includes(a.region)) P.push(['Local angle', 'Made by CedarGrowth, a New York processor right here upstate: quick restocks, and a rep who can be in the store in person.']);
  P.push(['The numbers', priceLine]);
  const pk = r >= 100 ? 'full' : r >= 40 ? 'assortment' : 'focused';
  const pkLabel = pk === 'full' ? 'Full-lineup opening' : pk === 'assortment' ? 'Assortment test' : 'Focused introduction';
  if (!CLOSED.includes(a.stage ?? '')) P.push(['Offer', `${pkLabel}: ${PACKAGE_UNITS[pk]}. Sized to their rosin sales.`]);
  const ask: Record<string, string> = {
    target: 'Ask who handles vape buying and for 10 minutes to show the lineup.',
    buyer_identified: 'Ask for a sit-down to show the lineup and leave samples.',
    pitched: 'Ask to leave samples with the buyer and budtenders this visit.',
    sampling: 'Ask what they and the staff thought of the samples, then ask for the opening order.',
    vendor_setup: 'Confirm the paperwork is done and lock the delivery date.',
    first_order: 'Check sell-through, offer a budtender walkthrough, and set the reorder.',
    active_account: 'Check the shelf, review what is moving, and take the reorder.',
    lapsed: 'Ask what changed and offer a smaller reorder to get CedarGrowth back on the shelf.',
    not_now: 'Check in briefly and ask when the timing would work.',
  };
  const theAsk = ask[a.stage ?? 'target'];
  if (theAsk) P.push(['The ask', bn ? theAsk.replace(/^Ask who handles vape buying and/, `Ask ${bn}`).replace(/^Ask (for|to|what)/, `Ask ${bn} $1`) : theAsk]);
  return P;
}

// "Worth knowing" lines for Today. Plain strings; the screen links store names.
export function keyData(rows: InsightRow[], market: MarketSeries | null, p: Periods, kief: Set<string>, linked: Set<string>, today: string): { text: string; ids: string[] }[] {
  const out: { text: string; ids: string[] }[] = [];
  const sum = (x: number[]) => x.reduce((a, b) => a + b, 0);
  const m = monthlyAll(market, 'rosin');
  const vv = monthlyAll(market, 'vape');
  if (m.length >= 6 && vv.length === m.length) {
    const l3 = sum(m.slice(-3));
    const p3 = sum(m.slice(-6, -3));
    out.push({ text: `Market: NY rosin vapes ${l3 >= p3 ? 'grew' : 'fell'} ${Math.abs(Math.round(100 * (l3 / (p3 || 1) - 1)))}% in ${p.HQ} vs ${p.HPRV} and are ${Math.round((100 * m[m.length - 1]) / (vv[vv.length - 1] || 1))}% of vape sales in ${p.HLL}. Data runs through ${p.HLL}.`, ids: [] });
  }
  const live = (a: InsightRow) => !CLOSED.includes(a.stage ?? '') && a.priority !== 'verify_open';
  const withPre = rows.filter((a) => a.preroll);
  if (withPre.length) {
    const W1 = withPre.filter((a) => a.wave === 1);
    const C1 = W1.filter((a) => (a.preroll as { n: number }).n > 0);
    const g: Record<string, number> = {};
    C1.forEach((a) => a.preroll?.br.forEach(([b]) => { if (!kief.has(b)) g[b] = (g[b] ?? 0) + 1; }));
    const tb = Object.entries(g).sort((x, y) => y[1] - x[1])[0];
    if (W1.length) out.push({ text: `Pre-rolls (Wave 1): ${C1.length} of ${W1.length} stores list hash/rosin infused pre-rolls${tb ? `; ${tb[0]} is on the most menus (${tb[1]})` : ''}. Menus week of ${withPre[0].preroll?.week ?? ''}.`, ids: [] });
    const both = W1.filter((a) => live(a) && (a.preroll?.n ?? 0) >= 10 && (a.rosinK ?? 0) >= 20).sort((x, y) => (y.rosinK ?? 0) + 2 * (y.preroll?.n ?? 0) - (x.rosinK ?? 0) - 2 * (x.preroll?.n ?? 0)).slice(0, 3);
    if (both.length) out.push({ text: `Whole-lineup pitch: ${both.map((a) => `${a.displayName} (${a.preroll?.n} pre-rolls, ${kFmt(a.rosinK)} rosin vapes)`).join(', ')}: strong on both, bring vapes and pre-rolls.`, ids: both.map((a) => a.id) });
    const gap = W1.filter((a) => live(a) && a.preroll?.n === 0 && (a.rosinK ?? 0) >= 10).sort((x, y) => (y.rosinK ?? 0) - (x.rosinK ?? 0)).slice(0, 3);
    if (gap.length) out.push({ text: `Pre-roll gap: ${gap.map((a) => `${a.displayName} (${kFmt(a.rosinK)} rosin vapes)`).join(', ')} sell rosin vapes but list no hash/rosin pre-rolls. Open the category with the CedarGrowth 1g.`, ids: gap.map((a) => a.id) });
  }
  const brandTable = market?.brands;
  const BW = (brandTable?.w1 ?? brandTable?.all ?? []).filter((b) => b.b !== 'Other / unbranded' && b.p3 >= 10).map((b) => ({ ...b, g: b.l3 / b.p3 - 1 }));
  if (BW.length) {
    const up = [...BW].sort((a, b) => b.g - a.g)[0];
    const dn = [...BW].sort((a, b) => a.g - b.g)[0];
    out.push({ text: `Competition: ${BW[0].b} leads rosin vapes. ${up.b} is rising fastest (${signedPct(up.g)}), ${dn.b} is slipping (${signedPct(dn.g)}). Stores that carry ${dn.b} may have room for a new rosin line.`, ids: [] });
  }
  const hot = rows.filter((a) => (a.rosinP3 ?? 0) >= 5 && (a.priority === 'A' || a.priority === 'B') && !CLOSED.includes(a.stage ?? '')).map((a) => ({ a, g: (a.rosinL3 ?? 0) / (a.rosinP3 as number) - 1 })).sort((x, y) => y.g - x.g).slice(0, 3);
  if (hot.length) out.push({ text: `Heating up: ${hot.map((h) => `${h.a.displayName} (rosin ${signedPct(h.g)})`).join(', ')}.`, ids: hot.map((h) => h.a.id) });
  const open = rows.filter((a) => a.priority === 'A' && (a.stage === 'target' || !a.stage) && openShelf(a)).slice(0, 3);
  if (open.length) out.push({ text: `Open shelves to win: ${open.map((a) => a.displayName).join(', ')}: no rosin brand has half their sales.`, ids: open.map((a) => a.id) });
  const noC = rows.filter((a) => a.priority === 'A' && !hasContact(a, linked)).length;
  if (noC) out.push({ text: `Contacts: ${noC} A stores have no buyer on file. Use + Contact after each call or visit.`, ids: [] });
  const over = rows.filter((a) => a.followUpOn && a.followUpOn < today && a.stage !== 'not_a_fit').length;
  if (over) out.push({ text: `Overdue: ${over} follow-up${over > 1 ? 's' : ''} past due.`, ids: [] });
  return out;
}

// Top targets: A stores not yet contacted, ranked for the whole lineup
// (rosin vape sales plus hash/rosin pre-rolls on the menu).
export function topTargets(rows: InsightRow[]): InsightRow[] {
  const fit = (a: InsightRow) => (60 * Math.min(a.rosinK ?? 0, 150)) / 150 + (40 * Math.min(a.preroll?.n ?? 0, 25)) / 25;
  return rows.filter((a) => a.priority === 'A' && (a.stage === 'target' || !a.stage)).sort((x, y) => fit(y) - fit(x));
}

export function findLinks(a: { displayName: string; city: string | null }): [string, string][] {
  const q = encodeURIComponent(`${a.displayName} ${a.city ?? ''} NY dispensary`);
  const q2 = encodeURIComponent(a.displayName);
  return [
    ['Google', `https://www.google.com/search?q=${q}`],
    ['Leafly', `https://www.leafly.com/search?q=${q2}`],
    ['Weedmaps', `https://weedmaps.com/search?q=${q2}`],
    ['Google Maps', `https://www.google.com/maps/search/${q}`],
  ];
}

// Region order used by the BOND CRM data tabs: upstate first, then by store count.
export function regionOptions(rows: InsightRow[]): string[] {
  const c: Record<string, number> = {};
  rows.forEach((a) => { if (a.region && a.region !== 'Region unknown') c[a.region] = (c[a.region] ?? 0) + 1; });
  const first = WNY.filter((r) => c[r]);
  return [...first, ...Object.keys(c).filter((r) => !first.includes(r)).sort((x, y) => c[y] - c[x])];
}
