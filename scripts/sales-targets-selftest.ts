// Self-test for target sales: the metric registry, actuals from CRM records,
// the /api/sales/targets handler (fake stores), and the screens. Synthetic data
// only: no database, no network, no secrets. Run: npm run test:sales

import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { resolvePortalAccess, type PortalAccess } from '../src/lib/portals/access.ts';
import type { Account, Activity, CrmStore, Opportunity, Sample } from '../src/lib/crm/store.ts';
import type { SalesStore } from '../src/lib/sales/store.ts';
import { NO_DATA_SOURCE, TARGET_METRIC_REGISTRY, actualFor, currentPeriodStart, formatMetricValue, metricDef, periodBounds, type TargetMetricId, type TargetPeriodKind } from '../src/lib/sales/targetMetrics.ts';
import { handleTargets, lineFor, type TargetsCtx } from '../src/lib/sales/targets.ts';
import { mapTargetsState, type MetricChoice, type TargetRow, type TargetsStore } from '../src/lib/sales/targetsStore.ts';
import { TargetsPanel, lineText } from '../src/components/sales/TargetsPanel.tsx';

let failed = 0;
function check(ok: boolean, message: string) {
  if (!ok) { failed += 1; console.error('FAIL:', message); } else console.log('ok:', message);
}
const src = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const TODAY = '2026-12-15';
const gary = resolvePortalAccess({ email: 'gary@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
const nick = resolvePortalAccess({ email: 'nick@cedargrowthco.com', emailConfirmed: true, userId: 'u-nick', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
const rep1 = resolvePortalAccess({ email: 'rep1@cedargrowthco.com', emailConfirmed: true, userId: 'u-rep1', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
const buyer = resolvePortalAccess({ email: 'ben@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });

const acct = (id: string, rep: string | null, createdAt: string, extra: Partial<Account> = {}): Account => ({ id, publicId: id, brand: 'cedargrowth', displayName: `TEST ${id}`, status: 'active', city: null, county: null, notes: '', licenseRef: null, facilityRef: null, licenseJurisdiction: null, licenseExpiry: null, assignedRep: rep, accountType: null, leadSource: null, distributor: null, distributorAccountRef: null, createdAt, updatedAt: createdAt, createdBy: 'x', updatedBy: 'x', ...extra } as Account);
const opp = (id: string, accountId: string, stage: Opportunity['stage'], forecastCents: number | null, expectedCloseOn: string | null, updatedAt: string, brand: 'cedargrowth' | 'bond' = 'cedargrowth'): Opportunity => ({ id, publicId: id, brand, accountId, name: id, stage, forecastCents, amountKind: 'forecast', invoicedCents: null, paidCents: null, expectedCloseOn, notes: '', lossReason: null, nextAction: null, nextActionOn: null, productLine: null, quantityUnits: null, updatedAt } as Opportunity);
const act = (id: string, actor: string, createdAt: string, brand: 'cedargrowth' | 'bond' = 'cedargrowth'): Activity => ({ id, publicId: id, brand, accountId: null, kind: 'note', summary: '', actor, createdAt } as Activity);
const smp = (id: string, accountId: string, leftOn: string): Sample => ({ id, publicId: id, brand: 'cedargrowth', accountId, visitId: null, productLine: 'vape', quantityUnits: 2, leftOn, followUpOn: leftOn, notes: '' } as Sample);

const ACCOUNTS = [
  acct('a1', 'Rep1@CedarGrowthCo.com', '2026-12-02T10:00:00Z'),
  acct('a2', 'rep1@cedargrowthco.com', '2026-11-20T10:00:00Z'),
  acct('a3', 'rep2@cedargrowthco.com', '2026-12-05T10:00:00Z'),
  acct('t1', 'rep1@cedargrowthco.com', '2026-12-03T10:00:00Z', { recordMarker: 'test' }),
  acct('b1', 'rep1@cedargrowthco.com', '2026-12-03T10:00:00Z', { brand: 'bond' as Account['brand'] }),
];
const OPPS = [
  opp('o1', 'a1', 'won', 500000, '2026-12-20', '2026-12-10T10:00:00Z'),
  opp('o2', 'a2', 'proposal', 250000, '2026-12-28', '2026-12-01T10:00:00Z'),
  opp('o3', 'a2', 'lost', 900000, '2026-12-28', '2026-12-01T10:00:00Z'),
  opp('o4', 'a2', 'won', 100000, '2027-01-05', '2026-11-30T10:00:00Z'),
  opp('o5', 'a3', 'won', 700000, '2026-12-10', '2026-12-10T10:00:00Z'),
  opp('o6', 't1', 'won', 700000, '2026-12-10', '2026-12-10T10:00:00Z'),
];
const ACTS = [act('x1', 'rep1@cedargrowthco.com', '2026-12-01T09:00:00Z'), act('x2', 'REP1@cedargrowthco.com', '2026-12-31T23:00:00Z'), act('x3', 'rep1@cedargrowthco.com', '2027-01-01T00:00:00Z'), act('x4', 'rep2@cedargrowthco.com', '2026-12-02T00:00:00Z'), act('x5', 'rep1@cedargrowthco.com', '2026-12-02T00:00:00Z', 'bond')];
const SAMPLES = [smp('s1', 'a1', '2026-12-04'), smp('s2', 'a2', '2026-11-04'), smp('s3', 'a3', '2026-12-04')];
const input = { accounts: ACCOUNTS, opportunities: OPPS, activity: ACTS, samples: SAMPLES };
const dec = periodBounds('month', '2026-12-01')!;

// ---- registry and actuals
check(TARGET_METRIC_REGISTRY.length === 6 && TARGET_METRIC_REGISTRY.filter((m) => !m.hasSource).map((m) => m.id).join() === 'invoiced_revenue', 'six candidate metrics; only invoiced revenue (Nabis) has no data source');
check(metricDef('invoiced_revenue')?.source.includes('Nabis') === true && formatMetricValue('invoiced_revenue', null) === NO_DATA_SOURCE, 'a metric without a source reads "No data source yet"');
check(periodBounds('quarter', '2026-11-01') === null && periodBounds('month', '2026-12-02') === null && periodBounds('quarter', '2026-10-01')?.end === '2027-01-01' && dec.end === '2027-01-01', 'periods are months or calendar quarters with an exclusive end');
check(currentPeriodStart('month', TODAY) === '2026-12-01' && currentPeriodStart('quarter', TODAY) === '2026-10-01' && currentPeriodStart('quarter', '2026-02-10') === '2026-01-01', 'current period start');
check(actualFor('forecast_cents', 'rep1@cedargrowthco.com', dec, input) === 750000, 'forecast: open and won deals closing in the period on the rep\'s accounts; lost, next-period, other-rep and test deals left out');
check(actualFor('deals_won', 'rep1@cedargrowthco.com', dec, input) === 1, 'deals won: won deals updated in the period');
check(actualFor('new_accounts', 'rep1@cedargrowthco.com', dec, input) === 1, 'new accounts: created in the period and assigned to the rep; test and Bond rows excluded');
check(actualFor('activities', 'rep1@cedargrowthco.com', dec, input) === 3, 'activities: entries the rep logged in the New York month, any case; Bond excluded. Jan 1 00:00 UTC is still Dec 31 in New York');
check(actualFor('samples', 'rep1@cedargrowthco.com', dec, input) === 1 && actualFor('samples', 'rep1@cedargrowthco.com', dec, { ...input, samples: null }) === null, 'samples counted in the period; unreadable samples are unknown, not zero');
check(actualFor('invoiced_revenue', 'rep1@cedargrowthco.com', dec, input) === null, 'invoiced revenue has no actual');
const noSourceLine = lineFor('invoiced_revenue', true, { id: 'r', repEmail: 'rep1@cedargrowthco.com', metricId: 'invoiced_revenue', period: 'month', periodStart: '2026-12-01', targetValue: 1000000, setBy: 'n', setAt: '', updatedBy: 'n', updatedAt: '' }, 12345, 'month', '2026-12-01', TODAY, true);
check(noSourceLine.status === 'no_source' && noSourceLine.actual === null && noSourceLine.percent === null && lineText(noSourceLine, 'cents').includes('No data source yet'), 'a target under a no-source metric never shows an actual or percent');

// ---- fakes
class FakeTargets implements TargetsStore {
  active: MetricChoice | null; choices: MetricChoice[]; rows: TargetRow[]; absent: boolean; n: number;
  constructor(absent = false) { this.active = null; this.choices = []; this.rows = []; this.absent = absent; this.n = 0; }
  async state(period: TargetPeriodKind, start: string) {
    if (this.absent) return { state: 'absent' as const };
    return { state: 'ok' as const, value: { active: this.active, choices: [...this.choices], targets: this.rows.filter((r) => r.period === period && r.periodStart === start) } };
  }
  async chooseMetric(metric: TargetMetricId, actor: string) {
    if (this.absent) return { state: 'absent' as const };
    this.active = { metricId: metric, chosenBy: actor, chosenAt: `2026-12-15T12:00:0${this.n++}Z` };
    this.choices.unshift(this.active);
    return { state: 'ok' as const, value: true };
  }
  async setTarget(row: { rep: string; metric: TargetMetricId; period: TargetPeriodKind; start: string; value: number }, actor: string) {
    if (this.absent) return { state: 'absent' as const };
    const existing = this.rows.find((r) => r.repEmail === row.rep && r.metricId === row.metric && r.period === row.period && r.periodStart === row.start);
    if (existing) { existing.targetValue = row.value; existing.updatedBy = actor; return { state: 'ok' as const, value: existing }; }
    const t: TargetRow = { id: `t${this.rows.length}`, repEmail: row.rep, metricId: row.metric, period: row.period, periodStart: row.start, targetValue: row.value, setBy: actor, setAt: '', updatedBy: actor, updatedAt: '' };
    this.rows.push(t);
    return { state: 'ok' as const, value: t };
  }
}
const crm = new Proxy({
  exportBrand: async () => ({ state: 'ok' as const, value: { accounts: ACCOUNTS, contacts: [], opportunities: OPPS, tasks: [], activity: ACTS, truncated: false } }),
  listSamples: async () => ({ state: 'ok' as const, value: SAMPLES }),
} as unknown as CrmStore, { get: (t, p) => (t as unknown as Record<string | symbol, unknown>)[p] ?? (async () => ({ state: 'unavailable' as const })) });
const salesStore = new Proxy({} as SalesStore, { get: () => async () => ({ state: 'unavailable' as const }) });
const ORIGIN = { 'x-cedargrowth-portal': '1', origin: 'https://cedargrowth.vercel.app' };
function req(method: string, path: string, body?: unknown, headers: Record<string, string> = ORIGIN) {
  return new Request(`https://cedargrowth.vercel.app${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
}
function ctx(access: PortalAccess, request: Request, targets: TargetsStore, enabled = true): TargetsCtx {
  return { enabled, access, identity: { email: access.email, userId: access.userId }, request, store: salesStore, today: TODAY, env: {}, crm, targets };
}

const ts = new FakeTargets();
check((await handleTargets(ctx(buyer, req('GET', '/api/sales/targets'), ts), 'GET')).status === 403 && (await handleTargets(ctx(gary, req('GET', '/api/sales/targets'), ts, false), 'GET')).status === 404, 'purchasing-only users get 403 and flag-off gets 404');
const g0 = await handleTargets(ctx(gary, req('GET', '/api/sales/targets'), ts), 'GET');
check(g0.status === 200 && g0.body.active === null && g0.body.start === '2026-12-01' && (g0.body.reps as { rep: string }[]).map((r) => r.rep).join() === 'rep1@cedargrowthco.com,rep2@cedargrowthco.com', 'admin view: no metric active yet, current month, every rep with CedarGrowth accounts');
check((await handleTargets(ctx(nick, req('POST', '/api/sales/targets', { action: 'choose_metric', metric: 'deals_won' }), ts), 'POST')).status === 403, 'the sales manager cannot choose the metric (admins only)');
check((await handleTargets(ctx(gary, req('POST', '/api/sales/targets', { action: 'choose_metric', metric: 'gross_margin' }), ts), 'POST')).status === 400, 'unknown metrics are refused');
check((await handleTargets(ctx(gary, req('POST', '/api/sales/targets', { action: 'choose_metric', metric: 'deals_won' }, {}), ts), 'POST')).status === 403, 'writes need the same-origin marker');
check((await handleTargets(ctx(gary, req('POST', '/api/sales/targets', { action: 'choose_metric', metric: 'deals_won' }), ts), 'POST')).status === 200 && ts.active?.metricId === 'deals_won' && ts.active.chosenBy === 'gary@cedargrowthco.com', 'an admin makes deals won the active metric, recorded with who');
check((await handleTargets(ctx(rep1, req('POST', '/api/sales/targets', { action: 'set_target', rep: 'rep1@cedargrowthco.com', metric: 'deals_won', period: 'month', start: '2026-12-01', value: 3 }), ts), 'POST')).status === 403, 'a salesperson cannot set targets');
check((await handleTargets(ctx(nick, req('POST', '/api/sales/targets', { action: 'set_target', rep: 'rep1@cedargrowthco.com', metric: 'deals_won', period: 'quarter', start: '2026-11-01', value: 3 }), ts), 'POST')).status === 400, 'a quarter must start Jan/Apr/Jul/Oct');
check((await handleTargets(ctx(nick, req('POST', '/api/sales/targets', { action: 'set_target', rep: 'stranger@cedargrowthco.com', metric: 'deals_won', period: 'month', start: '2026-12-01', value: 3 }), ts), 'POST')).status === 400, 'a target needs a rep with CedarGrowth accounts');
check((await handleTargets(ctx(nick, req('POST', '/api/sales/targets', { action: 'set_target', rep: 'rep1@cedargrowthco.com', metric: 'deals_won', period: 'month', start: '2026-12-01', value: 2.5 }), ts), 'POST')).status === 400, 'count targets are whole numbers');
check((await handleTargets(ctx(nick, req('POST', '/api/sales/targets', { action: 'set_target', rep: 'Rep1@CedarGrowthCo.com', metric: 'deals_won', period: 'month', start: '2026-12-01', value: 4 }), ts), 'POST')).status === 200 && ts.rows[0].setBy === 'nick@cedargrowthco.com' && ts.rows[0].repEmail === 'rep1@cedargrowthco.com', 'Nick sets rep1\'s December deals-won target');
await handleTargets(ctx(gary, req('POST', '/api/sales/targets', { action: 'set_target', rep: 'rep1@cedargrowthco.com', metric: 'forecast_cents', period: 'month', start: '2026-12-01', value: '15000' }), ts), 'POST');
check(ts.rows[1].targetValue === 1500000, 'dollar targets are entered in dollars and stored in cents');
await handleTargets(ctx(gary, req('POST', '/api/sales/targets', { action: 'set_target', rep: 'rep2@cedargrowthco.com', metric: 'invoiced_revenue', period: 'month', start: '2026-12-01', value: 10000 }), ts), 'POST');
await handleTargets(ctx(gary, req('POST', '/api/sales/targets', { action: 'choose_metric', metric: 'activities' }), ts), 'POST');
const g1 = await handleTargets(ctx(gary, req('GET', '/api/sales/targets'), ts), 'GET');
const repRows = g1.body.reps as { rep: string; lines: { metricId: string; active: boolean; status: string; actual: number | null; percent: number | null; target: number | null }[] }[];
const r1 = repRows.find((r) => r.rep === 'rep1@cedargrowthco.com')!;
check(r1.lines[0].metricId === 'activities' && r1.lines[0].active && r1.lines[0].status === 'no_target', 'after the metric changes, the new active metric leads and shows "not set" for the rep');
const won = r1.lines.find((l) => l.metricId === 'deals_won')!;
check(won && !won.active && won.target === 4 && won.actual === 1 && won.percent === 25, 'the earlier deals-won target stays, labelled with its metric, with its attainment (1 of 4, 25%)');
const fc = r1.lines.find((l) => l.metricId === 'forecast_cents')!;
check(fc.actual === 750000 && fc.percent === 50, 'forecast attainment computed from CRM deals (7,500 of 15,000 dollars)');
const r2 = repRows.find((r) => r.rep === 'rep2@cedargrowthco.com')!;
const inv = r2.lines.find((l) => l.metricId === 'invoiced_revenue')!;
check(inv.status === 'no_source' && inv.actual === null && inv.percent === null, 'an invoiced-revenue target shows no data source yet, never a number');
check((g1.body.choices as unknown[]).length === 2, 'admins see the metric history');
const mine = await handleTargets(ctx(rep1, req('GET', '/api/sales/targets'), ts), 'GET');
const mineJson = JSON.stringify(mine.body);
check(mine.status === 200 && (mine.body.reps as { rep: string }[]).length === 1 && (mine.body.reps as { rep: string }[])[0].rep === 'rep1@cedargrowthco.com' && !mineJson.includes('rep2@') && (mine.body.choices as unknown[]).length === 0 && mine.body.canSetTargets === false && mine.body.canChooseMetric === false, 'a rep sees only their own targets and attainment, no other rep and no history');
const q = await handleTargets(ctx(gary, req('GET', '/api/sales/targets?period=quarter'), ts), 'GET');
check(q.body.start === '2026-10-01' && q.body.end === '2027-01-01', 'quarter view');
check((await handleTargets(ctx(gary, req('GET', '/api/sales/targets?period=month&start=2026-12-05'), ts), 'GET')).status === 400, 'a bad period start is refused');
const absent = await handleTargets(ctx(gary, req('GET', '/api/sales/targets'), new FakeTargets(true)), 'GET');
check(absent.status === 503 && String(absent.body.reason).includes('0154'), 'without 0154 the panel says targets are not set up');
check(mapTargetsState({ active: { metric_id: 'bogus' }, choices: [], targets: [{ id: 'x', rep_email: 'a@b.c', metric_id: 'deals_won', period: 'week', target_value: 1 }] })?.targets.length === 0, 'rows with unknown metrics or periods are dropped');

// ---- screens and guards
const html = renderToStaticMarkup(createElement(TargetsPanel));
check(html.includes('Loading targets'), 'the panel renders a loading state first');
const dash = src('src/components/admin/AdminDashboard.tsx');
const ws = src('src/components/sales/SalesWorkspace.tsx');
check(dash.includes('<TargetsPanel modern />') && dash.includes("targets: 'Targets'"), 'Admin has a Targets tab');
check(ws.includes("tab === 'targets' ? <TargetsPanel modern />") && ws.includes("'My target'"), 'the old desk file still has Targets so it can be mounted again');
check(!src('src/app/sales/page.tsx').includes('SalesWorkspace') && !src('src/app/sales/page.tsx').includes('TargetsPanel'), 'the sales page does not mount the old Targets tab');
const code = ['src/lib/sales/targets.ts', 'src/lib/sales/targetMetrics.ts', 'src/lib/sales/targetsStore.ts', 'src/components/sales/TargetsPanel.tsx'].map(src).join('\n');
check(!/invoicedCents\s*[+*]|paidCents\s*[+*]|resend|nodemailer|gmail|canix/i.test(code), 'no invoiced or paid amounts are summed; no email, Gmail or Canix code');
const mig = src('supabase/migrations/0154_crm_sales_targets.sql').replace(/--.*$/gm, '');
check(!/insert into public\.crm_(sales_targets|target_metric_choices)[^;]*values \('/i.test(mig) && !/bond/i.test(mig), '0154 seeds no metric or target and has no Bond objects');
const ids = TARGET_METRIC_REGISTRY.map((m) => `'${m.id}'`).join(', ');
check((mig.match(new RegExp(ids.replace(/[()]/g, '\\$&'), 'g')) ?? []).length === 2, 'the database metric list matches the registry exactly (both tables)');

if (failed > 0) { console.error(`\n${failed} target self-test(s) failed.`); process.exit(1); }
console.log('\nAll target self-tests passed.');
