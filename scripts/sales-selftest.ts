// Self-test for Sales portal slice 1: account stages and the one-tap Update,
// the Today queue, market tiers and the rep "why" line, proposed thresholds,
// crossover helpers, seed file parsers, the /api/sales handlers (with a fake
// store) and the own-accounts rule on the CRM desk. Synthetic fixtures only:
// no database, no network, no secrets. When the six source files are present
// on this machine (SALES_SEED_DIR), the parsers are also run against them and
// only counts are printed, never rows. Run: npm run test:sales

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ACCOUNT_STAGES, NEXT_ACTION, UPDATE_OUTCOMES, addDays, isIsoDate, mapLegacyStage, nextActionFor, planUpdate } from '../src/lib/sales/stages.ts';
import { buildToday, type PortalAccount } from '../src/lib/sales/today.ts';
import { findOpportunities, gapFlag, momentum, priorityFor, rankStores, tierFor, whyLine, type StoreMetrics } from '../src/lib/sales/market.ts';
import { AUTO_APPROVAL_ENABLED, distribution, suggestPriority, waveForRegion } from '../src/lib/sales/thresholds.ts';
import { crossoverRecipients, inContactFor, ownerConflict, type CrossoverAlert } from '../src/lib/sales/crossover.ts';
import { normalizeLicense, parseActivitySeed, parseContacts, parseNameMap, parseSeedFile, parseStoreSales, parseTargetList, monthToIso } from '../src/lib/sales/seedParsers.ts';
import { handleAlerts, handleContactCheck, handleImportAction, handleImports, handleMarket, handleReview, handleSetPriority, handleToday, handleUpdate, type SalesCtx } from '../src/lib/sales/handlers.ts';
import type { SalesStore, SalesUpdateCall } from '../src/lib/sales/store.ts';
import { resolvePortalAccess, type PortalAccess } from '../src/lib/portals/access.ts';
import { onlySalesperson, ownedBy, salespersonMayUse } from '../src/lib/crm/ownScope.ts';
import { handleAccountCollection, handleField, handleSample, handleVisit, type CrmContext } from '../src/lib/crm/handlers.ts';
import type { CrmStore } from '../src/lib/crm/store.ts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { pagedMethods } from './crm-paged-fake.ts';
import { SalesWorkspace } from '../src/components/sales/SalesWorkspace.tsx';
import { AdminSales } from '../src/components/sales/AdminSales.tsx';

let failed = 0;
function check(ok: boolean, message: string) {
  if (!ok) {
    failed += 1;
    console.error('FAIL:', message);
  } else {
    console.log('ok:', message);
  }
}
const src = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// ---- stages and Update
check(ACCOUNT_STAGES.length === 10 && ACCOUNT_STAGES[0] === 'target' && ACCOUNT_STAGES[9] === 'not_a_fit', 'ten account stages, Target through Not a fit');
check(ACCOUNT_STAGES.every((s) => NEXT_ACTION[s].length > 0), 'every stage has next-action wording');
check(mapLegacyStage('Not contacted') === 'target' && mapLegacyStage('Contacted') === 'buyer_identified' && mapLegacyStage('nonsense') === null, 'source sheet stages map onto account stages');
check(nextActionFor('pitched', '  ') === 'Follow up on the pitch' && nextActionFor('pitched', 'Call Tuesday') === 'Call Tuesday', 'typed next step wins over the default wording');
check(UPDATE_OUTCOMES.length === 10, 'ten Update outcomes');
check(addDays('2026-12-28', 10) === '2027-01-07' && isIsoDate('2026-02-29') === false && isIsoDate('2028-02-29'), 'date helpers');
const TODAY = '2026-12-03';
const p1 = planUpdate({ channel: 'visit', outcome: 'pitched' }, TODAY);
check(!('error' in p1) && p1.accountStage === 'pitched' && p1.followUpOn === '2026-12-13' && p1.nextStep === 'Follow up on the pitch' && p1.summary === 'Visit: Pitched the buyer', 'Pitched: stage pitched, follow-up in 10 days, default next step');
const p2 = planUpdate({ channel: 'call', outcome: 'buyer_not_in' }, TODAY);
check(!('error' in p2) && p2.accountStage === null && p2.followUpOn === '2026-12-06', 'Buyer not in keeps the stage, follow-up in 3 days');
const p3 = planUpdate({ channel: 'text', outcome: 'not_a_fit' }, TODAY);
check(!('error' in p3) && p3.accountStage === 'not_a_fit' && p3.followUpOn === null && p3.nextStep === null, 'Not a fit: no follow-up, no next step');
const p4 = planUpdate({ channel: 'email', outcome: 'left_samples', accountStage: 'vendor_setup', followUpOn: '2026-12-20', nextStep: 'Send menu' }, TODAY);
check(!('error' in p4) && p4.accountStage === 'vendor_setup' && p4.followUpOn === '2026-12-20' && p4.nextStep === 'Send menu', 'rep overrides stage, date and next step');
check('error' in planUpdate({ channel: 'fax', outcome: 'pitched' }, TODAY) && 'error' in planUpdate({ channel: 'visit', outcome: 'x' }, TODAY) && 'error' in planUpdate({ channel: 'visit', outcome: 'pitched', followUpOn: '2026-12-01' }, TODAY) && 'error' in planUpdate({ channel: 'visit', outcome: 'pitched', accountStage: 'won' }, TODAY), 'bad channel, outcome, past date and unknown stage are refused');
const useDate = planUpdate({ channel: 'visit', outcome: 'pitched', followUpOn: '3' }, TODAY);
check(!('error' in useDate) && useDate.followUpOn === '2026-12-13', 'follow-up option 3 means use the date field, and an empty date keeps the outcome default');
const noBack = planUpdate({ channel: 'visit', outcome: 'pitched' }, TODAY, 'active_account');
check(!('error' in noBack) && noBack.accountStage === null, 'a pitch does not move an active account backward');
const reengage = planUpdate({ channel: 'visit', outcome: 'pitched' }, TODAY, 'lapsed');
check(!('error' in reengage) && reengage.accountStage === 'pitched', 'a pitch can bring a lapsed store back');
const reorderLapsed = planUpdate({ channel: 'visit', outcome: 'placed_order' }, TODAY, 'lapsed');
check(!('error' in reorderLapsed) && reorderLapsed.accountStage === 'active_account', 'an order on a lapsed store resolves to active account');
const firstOrder = planUpdate({ channel: 'visit', outcome: 'placed_order' }, TODAY, 'pitched');
check(!('error' in firstOrder) && firstOrder.accountStage === 'first_order', 'a first order on an earlier store stays first order');
const notNow = planUpdate({ channel: 'visit', outcome: 'not_now' }, TODAY, 'active_account');
check(!('error' in notNow) && notNow.accountStage === 'not_now', 'not now applies as chosen');
const notFit = planUpdate({ channel: 'visit', outcome: 'not_a_fit' }, TODAY, 'sampling');
check(!('error' in notFit) && notFit.accountStage === 'not_a_fit', 'not a fit applies as chosen');
const picked = planUpdate({ channel: 'visit', outcome: 'pitched', accountStage: 'target' }, TODAY, 'active_account');
check(!('error' in picked) && picked.accountStage === 'target', 'a stage the rep picks on purpose is kept');

// ---- Today
const A = (over: Partial<PortalAccount>): PortalAccount => ({
  id: over.id ?? 'id', displayName: over.displayName ?? 'TEST Store', city: null, licenseRef: null, assignedRep: 'rep1@cedargrowthco.com',
  accountStage: null, wave: null, priority: null, prioritySource: null, nextStep: null, followUpOn: null, stageChangedAt: null, lastTouchAt: null, lastTouchBy: null, ...over,
});
const today = buildToday([
  A({ id: 't1', displayName: 'Target A', accountStage: 'target', priority: 'A' }),
  A({ id: 't2', displayName: 'Target C', accountStage: 'target', priority: 'C' }),
  A({ id: 'd1', displayName: 'Due', accountStage: 'pitched', followUpOn: '2026-12-01' }),
  A({ id: 's1', displayName: 'Quiet', accountStage: 'sampling', lastTouchAt: '2026-11-01T12:00:00Z' }),
  A({ id: 'n1', displayName: 'No fit', accountStage: 'not_a_fit', followUpOn: '2026-11-01' }),
  A({ id: 'f1', displayName: 'Future', accountStage: 'pitched', followUpOn: '2026-12-30' }),
], TODAY);
check(today.map((t) => t.accountId).join() === 'd1,s1,t1', 'Today: due follow-ups, then stale, then A/B targets; not-a-fit, C targets and future follow-ups left out');
check(today[0].detail === 'Follow-up 2 days overdue' && today[1].detail.startsWith('Sampling with no touch for 32 days'), 'Today wording counts New York dates, so noon UTC on Nov 1 is still Nov 1');

// ---- market
const M = (over: Partial<StoreMetrics>): StoreMetrics => ({
  license: 'OCM-T-1', storeName: 'TEST', periodEndMonth: '2026-10-01', lookbackMonths: 12, storesInState: 740, totalLookbackK: 1000, totalRank: 100,
  vapeLookbackK: 400, vapeRank: 300, vapeLastMonthK: 30, vapeLast3K: 100, vapePrior3K: 100, vapeSharePct: 25,
  rosinLookbackK: 20, rosinRank: 250, rosinLastMonthK: 2, rosinLast3K: 6, rosinPrior3K: 5, ...over,
});
check(tierFor(null) === 5 && tierFor(M({ rosinLookbackK: 45 })) === 1 && tierFor(M({ rosinLookbackK: 3, vapeLookbackK: 900 })) === 2 && tierFor(M({ rosinLookbackK: 3, vapeLookbackK: 350 })) === 3 && tierFor(M({ rosinLookbackK: 1, vapeLookbackK: 100 })) === 4, 'tier rule');
check(priorityFor(1, 'independent', M({ rosinLookbackK: 50 })) === 'A' && priorityFor(1, 'independent', M({})) === 'B' && priorityFor(1, 'chain', M({ rosinLookbackK: 50 })) === 'B' && priorityFor(2, 'independent', M({ rosinLookbackK: 50 })) === 'B' && priorityFor(3, 'independent', M({ rosinLookbackK: 500 })) === 'C', 'priority rule from the source sheet');
check(momentum(13, 9).trend === 'rising' && momentum(5, 9).trend === 'falling' && momentum(1, 0.5).trend === 'unknown', 'momentum ignores tiny bases');
const why = whyLine(M({ rosinRank: 20, rosinLast3K: 15, rosinPrior3K: 9 }));
check(why.includes('top 5%') && why.includes('rosin up 67%') && !/\$|\d+K\b/.test(why), 'rep why line uses rank and trend, never dollar figures');
check(whyLine(null) === 'No reviewed market data yet.', 'no metrics, plain message');
check(gapFlag(M({ vapeLookbackK: 1200, rosinLookbackK: 5 })) && !gapFlag(M({ vapeLookbackK: 1200, rosinLookbackK: 40 })), 'vape-gap flag');
const ranked = rankStores([M({ license: 'L1', rosinLookbackK: 5 }), M({ license: 'L2', rosinLookbackK: 120 }), M({ license: 'L3', rosinLookbackK: 60 })]);
check(ranked.map((r) => r.license).join() === 'L2,L3,L1', 'ranking: tier then score');
const opps = findOpportunities([M({ license: 'L2', rosinLookbackK: 120 }), M({ license: 'L4', rosinLookbackK: 150 })], new Set(['L2']));
check(opps.length === 1 && opps[0].license === 'L4' && opps[0].kind === 'top_rosin_unworked', 'opportunities skip stores already worked');

// ---- thresholds (proposal)
check(AUTO_APPROVAL_ENABLED === false, 'auto-approval is off');
check(src('src/lib/sales/thresholds.ts').includes('export const AUTO_APPROVAL_ENABLED = false as const;'), 'auto-approval is a literal false constant');
check(waveForRegion('Western NY') === 1 && waveForRegion('Mid-Hudson') === 2 && waveForRegion('Richmond') === 3 && waveForRegion('Not supplied') === null, 'region to wave');
check(suggestPriority(2, 'independent', M({ rosinLookbackK: 150 })).priority === 'A' && suggestPriority(1, 'independent', M({ rosinLookbackK: 50 })).priority === 'A' && suggestPriority(1, 'chain', M({ rosinLookbackK: 10 })).priority === 'C' && suggestPriority(2, 'independent', M({ vapeLookbackK: 1000, rosinLookbackK: 3 })).priority === 'B' && suggestPriority(3, 'independent', M({ rosinLookbackK: 400 })).priority === 'C', 'proposed priority suggestions');
const dist = distribution([0, 1, 2, 3, 4, null]);
check(dist.n === 5 && dist.zeros === 1 && dist.p50 === 2 && dist.max === 4, 'distribution helper');

// ---- crossover helpers
check(crossoverRecipients({}).join() === 'gary@cedargrowthco.com,nick@cedargrowthco.com' && crossoverRecipients({ SALES_ALERT_NICK_EMAIL: ' Nick@Example.test ' }).join() === 'gary@cedargrowthco.com,nick@example.test', 'alerts go to Gary and Nick (nick@ by default, env override)');
const alerts: CrossoverAlert[] = [
  { id: 'a1', accountId: 'acc1', accountLabel: 'TEST One', workingRep: 'rep2@cedargrowthco.com', otherRep: 'rep1@cedargrowthco.com', reason: 'recent_touch_by_other', recipients: [], delivery: 'queued_email_not_configured', detectedOn: TODAY, createdAt: '' },
  { id: 'a2', accountId: 'acc2', accountLabel: 'TEST Two', workingRep: 'rep3@cedargrowthco.com', otherRep: 'rep4@cedargrowthco.com', reason: 'recent_touch_by_other', recipients: [], delivery: 'queued_email_not_configured', detectedOn: TODAY, createdAt: '' },
];
const tab1 = inContactFor('REP1@cedargrowthco.com', alerts);
check(tab1.length === 1 && tab1[0].otherRep === 'rep2@cedargrowthco.com', 'the in-contact tab names the other rep for either side');
check(inContactFor('rep9@cedargrowthco.com', alerts).length === 0 && inContactFor(null, alerts).length === 0, 'a rep never sees another pair\'s alert');
check(ownerConflict('rep1@cedargrowthco.com', 'Rep1@cedargrowthco.com ') === null && ownerConflict('rep1@cedargrowthco.com', 'rep2@cedargrowthco.com') === 'rep2@cedargrowthco.com' && ownerConflict('rep1@cedargrowthco.com', null) === null, 'owner conflict check');

// ---- seed parsers (synthetic)
check(normalizeLicense(' ocm-caurd-24-000055 ') === 'OCM-CAURD-24-000055' && normalizeLicense('x') === null && normalizeLicense('A B;drop') === null, 'license normalization');
check(monthToIso('Oct 2026') === '2026-10-01' && monthToIso('Octember') === null, 'month label to ISO');
const tl = parseTargetList([
  { id: 'OCM-T-1', store: 'S', why: '$52K rosin', buyer: 'P', email: 'p@x.test', phone: '1', vapeOct: 1, rosinRank: 3, wave: 1, priority: 'A', stage: 'Not contacted', flag: '', region: 'Western NY', bondSku: 'X', price: 3 },
  { id: 'OCM-T-2', wave: 2, priority: 'Verify open', stage: 'Contacted', flag: '' },
  { id: 'OCM-T-3', wave: 3, priority: 'C', stage: 'Not contacted', flag: 'CRM marks it non-operational' },
  { id: '', wave: 1 },
]);
check(!('error' in tl) && tl.rows.length === 3 && tl.dropped === 1, 'target list rows parsed, blank license dropped');
check(!('error' in tl) && tl.rows.every((r) => Object.keys(r).sort().join() === 'accountStage,flagged,license,priority,wave'), 'target list keeps only license, wave, priority, stage and flag');
check(!('error' in tl) && tl.rows[1].priority === 'verify_open' && tl.rows[1].flagged === true && tl.rows[2].flagged === true && tl.rows[0].flagged === false && tl.rows[1].accountStage === 'buyer_identified', 'Verify open and flagged rows go to review');
check(!('error' in tl) && ['why', 'buyer', 'email', 'phone', 'bondSku', 'price', 'vapeOct', 'rosinRank'].every((k) => tl.stripped.includes(k)), 'market figures, buyer details and Bond fields are reported as stripped');
const nm = parseNameMap({ 'TEST Store': 'OCM-T-1', 'Bond Lounge': 'OCM-T-2', 'Bad': 7 });
check(!('error' in nm) && nm.rows.length === 1 && nm.dropped === 2, 'name map drops Bond-labelled and bad rows');
const ct = parseContacts([{ name: 'TEST P', email: 'P@X.TEST', phone: '1', company: 'C', title: 'Buyer', acct: 'OCM-T-1', acctName: 'S', review: '' }, { name: 'TEST Q', email: 'q@x.test', acct: '', review: 'Multiple licensed locations' }, { acct: 'x' }]);
check(!('error' in ct) && ct.rows.length === 2 && ct.dropped === 1 && ct.rows[0].email === 'p@x.test' && ct.rows[1].license === null && ct.rows[1].reviewHint === 'multiple' && ct.meta.needsReview === 1, 'contacts: email lowercased, unlinked rows flagged for review');
const as = parseActivitySeed([{ acct: 'OCM-T-1', date: '2026-11-07', type: 'Note', detail: 'TEST note', by: 'CRM' }, { acct: 'OCM-T-1', detail: 'Bond deal' }]);
check(!('error' in as) && as.rows.length === 1, 'activity seed drops Bond mentions');
const ss = parseStoreSales({ updated: '2026-12-02', months: ['Sep 2026', 'Oct 2026'], lookback: 12, storesInState: 740, market: { x: 1 }, stores: { 'OCM-T-1': { n: 'TEST', t3: 1, tr: 1, v3: 1, vr: 1, vo: 1, vl3: 1, vp3: 1, vs: 30, r3: 1, rr: 1, ro: 1, rl3: 1, rp3: 1, br: [['OTHER', 5], ['BOND RESERVE', 3], ['X', 2], ['Y', 1], ['Z', 1]] }, 'OCM-T-2': { t3: 1 } } });
check(!('error' in ss) && ss.rows.length === 1 && ss.dropped === 1 && (ss.rows[0].topBrands as unknown[][]).map((b) => b[0]).join() === 'OTHER,X,Y' && ss.rows[0].periodEndMonth === '2026-10-01', 'store sales: Bond brand dropped, top three kept, period from the last month, unnamed store dropped');
check('error' in parseSeedFile('store_sales', []) && 'error' in parseSeedFile('target_list', {}) && 'error' in parseSeedFile('contacts', 'x'), 'wrong shapes are refused');

// ---- real files, counts only (skipped when not present)
const seedDir = process.env.SALES_SEED_DIR || '';
const files: Record<string, string> = {
  target_list: '19b07cdfe954df7d657f47df342a5fbafc51ca91528ea950bab565cec3f38d74.json',
  name_map: '16ab6927a2e61fcce205c8403af067c28eac3fd63af8db1d1fb2af7d822e25cb.json',
  contacts: '98d62d542e9ec8b885a7391b517c00de851fcb844c8f778271f4f52a10d8a8ab.json',
  activity_seed: '56154019b09a38a035fc8fe6c0ad65c09d1994d3df98d4a41550ff904e5510a9.json',
  store_sales: 'eca9bef592149f1690abd34798b92f2362cb1df2fc9ab992cbba59a23cb8dfbb.json',
};
if (seedDir && existsSync(join(seedDir, files.target_list))) {
  for (const [kind, name] of Object.entries(files)) {
    const parsed = parseSeedFile(kind as Parameters<typeof parseSeedFile>[0], JSON.parse(readFileSync(join(seedDir, name), 'utf8')));
    if ('error' in parsed) { check(false, `${kind} parses: ${parsed.error}`); continue; }
    // Contacts are people; a surname is not Bond branding, so contacts are
    // checked for keys only.
    const text = JSON.stringify(parsed.rows);
    if (kind !== 'contacts') check(!/\bbond\b/i.test(text), `${kind}: no Bond text staged (${parsed.rows.length} rows, ${parsed.dropped} dropped)`);
    const keys = new Set(parsed.rows.flatMap((r) => Object.keys(r)));
    check(!['why', 'sku', 'price', 'vapeOct', 'rosinOct', 'buyer', 'acctName', 'acctCity', 'website', 'address'].some((k) => keys.has(k)), `${kind}: no stripped field reaches staging (${parsed.rows.length} rows, ${parsed.dropped} dropped)`);
    if (kind === 'target_list') check(parsed.rows.length === 735 && parsed.rows.filter((r) => r.flagged).length === 113, 'target list: 735 rows, 113 flagged (including the 14 Verify open) go to review');
    if (kind === 'contacts') check(parsed.rows.length === 1670 && parsed.meta.needsReview === 354, 'contacts: 1,670 rows, 354 with no account link go to review');
    if (kind === 'store_sales') check(parsed.rows.length === 589 && parsed.meta.periodEndMonth === '2026-10-01', 'store sales: 589 stores through Oct 2026');
    if (kind === 'name_map') check(parsed.rows.length === 589, 'name map: 589 entries');
  }
} else {
  console.log('skip: real source files not present (set SALES_SEED_DIR to run counts)');
}

// ---- handlers with a fake store
type Calls = { updates: SalesUpdateCall[]; staged: number; published: string[]; priority: number; attempts: number };
function fakeStore(accounts: PortalAccount[], metrics: StoreMetrics[] = [], calls: Calls = { updates: [], staged: 0, published: [], priority: 0, attempts: 0 }, cores?: Record<string, { status: string; accountStage: PortalAccount['accountStage'] }>): SalesStore & { calls: Calls } {
  return {
    calls,
    async listAccounts() { return { state: 'ok', value: accounts }; },
    async salesUpdate(call) {
      calls.updates.push(call);
      const acc = accounts.find((a) => a.id === call.accountId);
      if (!acc) return { state: 'ok', value: { ok: false, reason: 'not_found' } };
      if (call.enforceOwner && (acc.assignedRep ?? '').toLowerCase() !== call.actorEmail) return { state: 'ok', value: { ok: false, reason: 'not_owner' } };
      return { state: 'ok', value: { ok: true, taskId: null, crossover: acc.lastTouchBy && acc.lastTouchBy !== call.actorEmail ? { otherRep: acc.lastTouchBy, alertId: 'x' } : null } };
    },
    async findByLicense(license) { const a = accounts.find((x) => normalizeLicense(x.licenseRef) === license); return { state: 'ok', value: a ? { id: a.id, displayName: a.displayName, assignedRep: a.assignedRep } : null }; },
    async recordContactAttempt() { calls.attempts += 1; return { state: 'ok', value: { otherRep: 'x', alertId: 'y' } }; },
    async listAlerts() { return { state: 'ok', value: alerts }; },
    async ackAlert() { return { state: 'ok', value: true }; },
    async setPriority() { calls.priority += 1; return { state: 'ok', value: true }; },
    async latestMetrics() { return { state: 'ok', value: metrics }; },
    async stageSeed() { calls.staged += 1; return { state: 'ok', value: '00000000-0000-4000-8000-000000000001' }; },
    async confirmProvenance() { return { state: 'rejected' }; },
    async publishSeed(id) { calls.published.push(id); return { state: 'ok', value: { applied: 1, queued: 0, skipped: 0 } }; },
    async rejectSeed() { return { state: 'ok', value: true }; },
    async listSeedRuns() { return { state: 'ok', value: [] }; },
    async reviewOpen() { return { state: 'ok', value: [] }; },
    async resolveReview() { return { state: 'ok', value: 'ok' }; },
    ...(cores ? { async accountCore(id: string) { return { state: 'ok' as const, value: cores[id] ?? null }; } } : {}),
  };
}
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const ACCTS = [
  A({ id: U1, displayName: 'Rep1 Store', licenseRef: 'OCM-T-1', assignedRep: 'rep1@cedargrowthco.com', priority: 'A', accountStage: 'target' }),
  A({ id: U2, displayName: 'Rep2 Store', licenseRef: 'OCM-T-2', assignedRep: 'rep2@cedargrowthco.com', lastTouchBy: 'rep2@cedargrowthco.com' }),
];
const METRICS = [M({ license: 'OCM-T-1', rosinLookbackK: 120, rosinRank: 12 }), M({ license: 'OCM-T-2', rosinLookbackK: 200, rosinRank: 2 }), M({ license: 'OCM-T-9', rosinLookbackK: 300, rosinRank: 1 })];
const rep: PortalAccess = resolvePortalAccess({ email: 'rep1@cedargrowthco.com', emailConfirmed: true, userId: 'u-rep1', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
const admin: PortalAccess = resolvePortalAccess({ email: 'gary@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
const buyer: PortalAccess = resolvePortalAccess({ email: 'ben@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
function req(method: string, path: string, body?: unknown, headers: Record<string, string> = { 'x-cedargrowth-portal': '1', origin: 'https://cedargrowth.vercel.app' }): Request {
  return new Request(`https://cedargrowth.vercel.app${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
}
function ctx(access: PortalAccess, request: Request, store: SalesStore, enabled = true): SalesCtx {
  return { enabled, access, identity: { email: access.email, userId: access.userId }, request, store, today: TODAY, env: {} };
}

const off = await handleToday(ctx(rep, req('GET', '/api/sales/today'), fakeStore(ACCTS), false));
check(off.status === 404, 'flag off: 404');
check((await handleToday(ctx(buyer, req('GET', '/api/sales/today'), fakeStore(ACCTS)))).status === 403, 'purchasing-only user: 403 on Sales, no data');
const repToday = await handleToday(ctx(rep, req('GET', '/api/sales/today'), fakeStore(ACCTS, METRICS)));
const repAccounts = repToday.body.accounts as { id: string; why: string; assignedRep?: string }[];
check(repToday.status === 200 && repAccounts.length === 1 && repAccounts[0].id === U1, 'a rep sees only their own account');
check(repAccounts[0].assignedRep === undefined && !/\$/.test(repAccounts[0].why), 'a rep gets the why line without figures and without the rep column');
check((repToday.body.inContact as unknown[]).length === 1, 'a rep sees their in-contact tab row');
check((repToday.body.today as { accountId: string }[]).map((t) => t.accountId).join() === U1, 'Today for a rep lists only their accounts');
const adminToday = await handleToday(ctx(admin, req('GET', '/api/sales/today'), fakeStore(ACCTS, METRICS)));
check((adminToday.body.accounts as unknown[]).length === 2 && adminToday.body.scope === 'all', 'an admin sees every account');

const st1 = fakeStore(ACCTS);
check((await handleUpdate(ctx(rep, req('POST', '/api/sales/update', { accountId: U1, channel: 'visit', outcome: 'pitched' }, {}), st1))).status === 403, 'writes need the same-origin marker header');
check((await handleUpdate(ctx(rep, req('POST', '/api/sales/update', { accountId: U1, channel: 'visit', outcome: 'pitched' }, { 'x-cedargrowth-portal': '1', origin: 'https://evil.test' }), st1))).status === 403, 'cross-origin writes are refused');
const okUpd = await handleUpdate(ctx(rep, req('POST', '/api/sales/update', { accountId: U1, channel: 'visit', outcome: 'pitched' }), st1));
check(okUpd.status === 200 && st1.calls.updates[0].enforceOwner === true && st1.calls.updates[0].detectCrossover === true && st1.calls.updates[0].actorEmail === 'rep1@cedargrowthco.com', 'a rep update is owner-enforced and crossover-checked in the database call');
check(st1.calls.updates[0].recipients.includes('gary@cedargrowthco.com') && st1.calls.updates[0].recipients.length === 2, 'the update carries Nick and Gary as alert recipients');
const deny = await handleUpdate(ctx(rep, req('POST', '/api/sales/update', { accountId: U2, channel: 'visit', outcome: 'pitched' }), st1));
check(deny.status === 404, 'a rep cannot update another rep\'s account');
const st2 = fakeStore(ACCTS);
await handleUpdate(ctx(admin, req('POST', '/api/sales/update', { accountId: U2, channel: 'call', outcome: 'got_buyer' }), st2));
check(st2.calls.updates[0].enforceOwner === false && st2.calls.updates[0].detectCrossover === false, 'an admin update skips the owner check and crossover detection');
const closedCalls: Calls = { updates: [], staged: 0, published: [], priority: 0, attempts: 0 };
const closedStore = fakeStore(ACCTS, [], closedCalls, { [U1]: { status: 'closed', accountStage: 'pitched' } });
const closedUpd = await handleUpdate(ctx(admin, req('POST', '/api/sales/update', { accountId: U1, channel: 'visit', outcome: 'pitched' }), closedStore));
check(closedUpd.status === 409 && closedCalls.updates.length === 0, 'a manager cannot update a closed store');

const cc = await handleContactCheck(ctx(rep, req('POST', '/api/sales/contact-check', { license: 'ocm-t-2' }), st1));
check(cc.body.status === 'other_rep' && cc.body.otherRep === 'rep2@cedargrowthco.com' && cc.body.recorded === false && st1.calls.attempts === 0, 'contact check names the rep already on the store and records nothing until asked');
const cc2 = await handleContactCheck(ctx(rep, req('POST', '/api/sales/contact-check', { license: 'OCM-T-2', record: true }), st1));
check(cc2.body.recorded === true && st1.calls.attempts === 1, 'recording a contact attempt queues an alert');
check((await handleContactCheck(ctx(rep, req('POST', '/api/sales/contact-check', { license: 'OCM-T-1' }), st1))).body.status === 'yours', 'own store reads as yours');

const repMarket = await handleMarket(ctx(rep, req('GET', '/api/sales/market'), fakeStore(ACCTS, METRICS)));
const repRanked = repMarket.body.ranked as Record<string, unknown>[];
check(repRanked.length === 1 && repRanked[0].accountId === U1 && ('rosinK' in repRanked[0]) && !JSON.stringify(repMarket.body).includes('OCM-T-9'), 'rep market view: own accounts only, with dollar figures, no other stores');
const adminMarket = await handleMarket(ctx(admin, req('GET', '/api/sales/market'), fakeStore(ACCTS, METRICS)));
check((adminMarket.body.ranked as unknown[]).length === 3 && adminMarket.body.autoApproval === false && (adminMarket.body.opportunities as { license: string }[]).some((o) => o.license === 'OCM-T-9'), 'admin market view: every store with figures, suggestions, and the unworked store as an opportunity');

check((await handleSetPriority(ctx(rep, req('POST', '/api/sales/priority', { accountId: U1, wave: 1, priority: 'A' }), st1))).status === 403, 'a salesperson cannot set wave or priority');
check((await handleSetPriority(ctx(admin, req('POST', '/api/sales/priority', { accountId: U1, wave: 4, priority: 'A' }), st1))).status === 400, 'wave must be 1 to 3');
check((await handleSetPriority(ctx(admin, req('POST', '/api/sales/priority', { accountId: U1, wave: 1, priority: 'A' }), st1))).status === 200 && st1.calls.priority === 1, 'an admin sets wave and priority by hand');

for (const [name, run] of [
  ['alerts', () => handleAlerts(ctx(rep, req('GET', '/api/sales/alerts'), st1), 'GET')],
  ['imports', () => handleImports(ctx(rep, req('GET', '/api/sales/imports'), st1), 'GET')],
  ['import action', () => handleImportAction(ctx(rep, req('POST', '/api/sales/imports/action', { runId: U1, action: 'publish' }), st1))],
  ['review', () => handleReview(ctx(rep, req('POST', '/api/sales/review', { id: U1, accountId: null }), st1))],
] as const) {
  check((await run()).status === 403, `a salesperson gets 403 on admin ${name}`);
}
const stageRes = await handleImports(ctx(admin, req('POST', '/api/sales/imports', { kind: 'target_list', sourceTag: 'test-source', fileName: 't.json', content: JSON.stringify([{ id: 'OCM-T-1', wave: 1, priority: 'A', stage: 'Not contacted', flag: '', why: '$1K' }]) }), st1), 'POST');
check(stageRes.status === 201 && st1.calls.staged === 1 && (stageRes.body.stripped as string[]).includes('why'), 'an admin stages a file; stripped fields are reported');
check((await handleImports(ctx(admin, req('POST', '/api/sales/imports', { kind: 'target_list', sourceTag: 'test-source', fileName: 'proto.html', content: '[]' }), st1), 'POST')).status === 400, 'the prototype HTML is never imported');
check((await handleImports(ctx(admin, req('POST', '/api/sales/imports', { kind: 'target_list', sourceTag: 'BAD TAG', fileName: 't.json', content: '[]' }), st1), 'POST')).status === 400, 'source tag is required and shaped');
const conf = await handleImportAction(ctx(admin, req('POST', '/api/sales/imports/action', { runId: U1, action: 'confirm_provenance', provenance: 'scraped' }), st1));
check(conf.status === 400, 'provenance must be a Hoodie share or MCP pull');
const conf2 = await handleImportAction(ctx(admin, req('POST', '/api/sales/imports/action', { runId: U1, action: 'confirm_provenance', provenance: 'hoodie_share' }), st1));
check(conf2.status === 409, 'a database refusal (uploader confirming own file) is reported as refused');

// ---- own-accounts rule on the CRM desk
check(salespersonMayUse('/api/admin/crm/field') && salespersonMayUse('/api/admin/crm/visits/') && !salespersonMayUse('/api/admin/crm/accounts') && !salespersonMayUse('/api/admin/crm/export') && !salespersonMayUse('/api/admin/crm/fieldx'), 'salesperson desk routes are an exact allowlist');
check(onlySalesperson([{ brand: 'cedargrowth', role: 'salesperson' }]) && !onlySalesperson([{ brand: 'cedargrowth', role: 'administrator' }]) && !onlySalesperson([]), 'onlySalesperson');
check(ownedBy('Rep1@cedargrowthco.com', ' rep1@cedargrowthco.com') && !ownedBy('rep1@cedargrowthco.com', 'rep1') && !ownedBy(null, 'x'), 'ownedBy is exact');

const crmAccounts = [
  { id: U1, brand: 'cedargrowth', displayName: 'Rep1 Store', city: null, assignedRep: 'rep1@cedargrowthco.com' },
  { id: U2, brand: 'cedargrowth', displayName: 'Rep2 Store', city: null, assignedRep: 'rep2@cedargrowthco.com' },
];
const crmData = {
  accounts: crmAccounts,
  visits: [{ id: 'v1', brand: 'cedargrowth', accountId: U1 }, { id: 'v2', brand: 'cedargrowth', accountId: U2 }],
  tasks: [{ id: 't1', brand: 'cedargrowth', status: 'open', accountId: U2, ownerActor: null, title: 'Follow up on samples at Rep2 Store', dueOn: '2020-01-01' }, { id: 't2', brand: 'cedargrowth', status: 'open', accountId: U1, ownerActor: 'u-rep1', title: 'x', dueOn: null }] as Record<string, unknown>[],
  samples: [{ id: 's1', brand: 'cedargrowth', accountId: U2 }],
  media: [{ id: 'm1', brand: 'cedargrowth', accountId: U2 }],
};
const paged = pagedMethods(() => crmData);
const fakeCrm = new Proxy({} as CrmStore, {
  get: (_t, prop) => {
    if (typeof prop === 'string' && prop in paged) return (paged as Record<string, unknown>)[prop];
    if (prop === 'listAccounts') return async () => ({ state: 'ok', value: crmAccounts });
    if (prop === 'listVisits') return async () => ({ state: 'ok', value: [{ id: 'v1', accountId: U1 }, { id: 'v2', accountId: U2 }] });
    if (prop === 'listTasks') return async () => ({ state: 'ok', value: [{ id: 't1', accountId: U2, ownerActor: null, title: 'Follow up on samples at Rep2 Store', dueOn: '2020-01-01' }, { id: 't2', accountId: U1, ownerActor: 'u-rep1', title: 'x', dueOn: null }] });
    if (prop === 'listSamples') return async () => ({ state: 'ok', value: [{ id: 's1', accountId: U2 }] });
    if (prop === 'listMedia') return async () => ({ state: 'ok', value: [{ id: 'm1', accountId: U2 }] });
    return async () => ({ state: 'ok', value: [] });
  },
});
function crmReq(method: string, path: string, body?: unknown) {
  return new Request(`https://cedargrowth.vercel.app${path}`, { method, headers: { 'content-type': 'application/json', 'x-cedargrowth-crm': '1', origin: 'https://cedargrowth.vercel.app', 'sec-fetch-site': 'same-origin' }, body: body === undefined ? undefined : JSON.stringify(body) });
}
const repCtx = (request: Request): CrmContext => ({ actorId: 'u-rep1', actorEmail: 'rep1@cedargrowthco.com', grants: [{ brand: 'cedargrowth', role: 'salesperson' }], request, store: fakeCrm });
const adminCtx = (request: Request): CrmContext => ({ actorId: 'u-adm', actorEmail: 'ops@cedargrowthco.com', grants: [{ brand: 'cedargrowth', role: 'administrator' }], request, store: fakeCrm });
const deskList = await handleAccountCollection(repCtx(crmReq('GET', '/api/admin/crm/accounts?brand=cedargrowth')), 'GET');
check(deskList.status === 403, 'a desk salesperson gets 403 on the full account list');
const deskAdmin = await handleAccountCollection(adminCtx(crmReq('GET', '/api/admin/crm/accounts?brand=cedargrowth')), 'GET');
check(deskAdmin.status === 200, 'a CRM administrator keeps the full desk');
const field = await handleField(repCtx(crmReq('GET', '/api/admin/crm/field?brand=cedargrowth')));
const fb = field.body as Record<string, { id: string }[]>;
check(field.status === 200 && fb.accounts.map((a) => a.id).join() === U1 && fb.visits.map((v) => v.id).join() === 'v1' && fb.samples.length === 0 && fb.media.length === 0 && fb.tasks.map((t) => t.id).join() === 't2', 'field app for a salesperson: own accounts, visits, tasks, samples and media only');
const fieldAdmin = await handleField(adminCtx(crmReq('GET', '/api/admin/crm/field?brand=cedargrowth')));
check((fieldAdmin.body as Record<string, unknown[]>).accounts.length === 2, 'field app for an administrator is unchanged');
check((await handleVisit(repCtx(crmReq('POST', '/api/admin/crm/visits', { brand: 'cedargrowth', accountId: U2, outcome: 'met_buyer' })), 'POST')).status === 404, 'a salesperson cannot check in at another rep\'s account');
check((await handleVisit(repCtx(crmReq('PATCH', '/api/admin/crm/visits', { brand: 'cedargrowth', visitId: '33333333-3333-4333-8333-333333333333' })), 'PATCH')).status === 404, 'a salesperson cannot check out of a visit that is not on their accounts');
check((await handleSample(repCtx(crmReq('POST', '/api/admin/crm/samples', { brand: 'cedargrowth', accountId: U2, productLine: 'rosin', quantityUnits: 1, leftOn: TODAY, followUpOn: TODAY })))).status === 404, 'a salesperson cannot log samples at another rep\'s account');

// ---- screens render (server pass shows loading states, no data, no numbers invented)
const ws = renderToStaticMarkup(createElement(SalesWorkspace, { scope: 'own' }));
check(ws.includes('Loading your accounts'), 'Sales workspace renders its loading state');
const adminHtml = renderToStaticMarkup(createElement(AdminSales));
check(adminHtml.includes('Market data and priority ranking') && adminHtml.includes('Two reps on one account') && adminHtml.includes('Data imports and review queue'), 'Admin page renders its three sections');

// ---- source checks
const page = src('src/app/admin/crm/page.tsx');
check(page.includes("onlySalesperson(access.grants)") && page.includes("redirect(isPortalsEnabled() ? '/sales' : '/sales/field')"), 'the full desk page sends a desk salesperson to Sales (or the field app)');
const all = ['src/lib/sales/handlers.ts', 'src/lib/sales/store.ts', 'src/components/sales/SalesWorkspace.tsx', 'src/components/sales/AdminSales.tsx'].map(src).join('\n');
check(!/resend|sendEmail|nodemailer|gmail\.googleapis|calendar\.googleapis/i.test(all.replace(/\/\/.*$/gm, '')), 'no email sending and no Gmail or Calendar calls in the Sales slice');
check(!/bond/i.test(src('src/components/sales/SalesWorkspace.tsx')) && !/bond/i.test(src('src/components/sales/AdminSales.tsx').replace(/anything Bond-related/g, '')), 'no Bond branding in the Sales or Admin screens');

if (failed > 0) {
  console.error(`${failed} sales self-test(s) failed.`);
  process.exit(1);
}
console.log('All sales self-tests passed.');
