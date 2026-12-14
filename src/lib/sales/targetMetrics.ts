// Sales target metrics. Gary has not chosen the metric, so an admin picks the
// active one from this registry (stored in crm_target_metric_choices, 0154).
// Attainment is computed only for metrics with a real data source in the CRM.
// A metric without one (invoiced revenue: Nabis invoices, not connected) shows
// "no data source yet", never a number. Pure: no database calls here.

import type { Account, Activity, Opportunity, Sample } from '@/lib/crm/store';
import { normalizeEmail } from '@/lib/portals/model';
import { nyDay } from './nyDate';

export type TargetMetricId = 'forecast_cents' | 'deals_won' | 'new_accounts' | 'activities' | 'samples' | 'invoiced_revenue';

export type TargetMetricDef = {
  id: TargetMetricId;
  label: string;
  unit: 'cents' | 'count';
  hasSource: boolean;
  source: string; // how the actual is counted, or why there is none
};

export const NO_DATA_SOURCE = 'No data source yet';

export const TARGET_METRIC_REGISTRY: readonly TargetMetricDef[] = [
  { id: 'forecast_cents', label: 'Pipeline forecast ($)', unit: 'cents', hasSource: true, source: 'Forecast on the rep\'s open and won deals expected to close in the period. A forecast, not invoiced revenue.' },
  { id: 'deals_won', label: 'Deals won', unit: 'count', hasSource: true, source: 'Deals on the rep\'s accounts marked won, by the date the deal was last updated.' },
  { id: 'new_accounts', label: 'New accounts', unit: 'count', hasSource: true, source: 'Accounts added to the CRM in the period and assigned to the rep.' },
  { id: 'activities', label: 'Accounts contacted (activities logged)', unit: 'count', hasSource: true, source: 'CRM activity entries the rep logged in the period (visits, calls, texts, emails, updates).' },
  { id: 'samples', label: 'Samples left', unit: 'count', hasSource: true, source: 'Sample drops recorded on the rep\'s accounts in the period.' },
  { id: 'invoiced_revenue', label: 'Invoiced revenue ($)', unit: 'cents', hasSource: false, source: 'Nabis invoices; invoices are not connected to the CRM, so there is no data source yet.' },
];

export const TARGET_METRIC_IDS = TARGET_METRIC_REGISTRY.map((m) => m.id);

export function metricDef(id: unknown): TargetMetricDef | null {
  return TARGET_METRIC_REGISTRY.find((m) => m.id === id) ?? null;
}

export type TargetPeriodKind = 'month' | 'quarter';

export function periodBounds(period: TargetPeriodKind, start: string): { start: string; end: string } | null {
  if (!/^\d{4}-\d{2}-01$/.test(start)) return null;
  const d = new Date(`${start}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== start) return null;
  if (period === 'quarter' && d.getUTCMonth() % 3 !== 0) return null;
  const e = new Date(d);
  e.setUTCMonth(e.getUTCMonth() + (period === 'month' ? 1 : 3));
  return { start, end: e.toISOString().slice(0, 10) };
}

export function currentPeriodStart(period: TargetPeriodKind, today: string): string {
  const [y, m] = today.split('-').map(Number);
  const month = period === 'month' ? m : Math.floor((m - 1) / 3) * 3 + 1;
  return `${y}-${String(month).padStart(2, '0')}-01`;
}

export type ActualsInput = {
  accounts: readonly Account[];
  opportunities: readonly Opportunity[];
  activity: readonly Activity[];
  samples: readonly Sample[] | null; // null: could not be read
};

function inRange(value: string | null | undefined, b: { start: string; end: string }): boolean {
  if (!value) return false;
  const day = nyDay(value);
  if (!day) return false;
  return day >= b.start && day < b.end;
}

// The actual for one rep, metric and period. null means "not measured" (no
// source, or the source could not be read), which is not zero. Accounts count
// for the rep they are assigned to now. Bond and test rows are dropped.
export function actualFor(metric: TargetMetricId, rep: string, b: { start: string; end: string }, input: ActualsInput): number | null {
  const def = metricDef(metric);
  if (!def || !def.hasSource) return null;
  const me = normalizeEmail(rep);
  if (!me) return null;
  const accounts = input.accounts.filter((a) => a.brand === 'cedargrowth' && a.recordMarker !== 'test');
  const mine = new Set(accounts.filter((a) => normalizeEmail(a.assignedRep) === me).map((a) => a.id));
  const opps = input.opportunities.filter((o) => o.brand === 'cedargrowth' && mine.has(o.accountId));
  switch (metric) {
    case 'forecast_cents':
      return opps.filter((o) => o.stage !== 'lost' && inRange(o.expectedCloseOn, b)).reduce((sum, o) => sum + (o.forecastCents ?? 0), 0);
    case 'deals_won':
      return opps.filter((o) => o.stage === 'won' && inRange(o.updatedAt, b)).length;
    case 'new_accounts':
      return accounts.filter((a) => mine.has(a.id) && inRange(a.createdAt, b)).length;
    case 'activities':
      return input.activity.filter((a) => a.brand === 'cedargrowth' && normalizeEmail(a.actor) === me && inRange(a.createdAt, b)).length;
    case 'samples':
      if (!input.samples) return null;
      return input.samples.filter((s) => s.brand === 'cedargrowth' && mine.has(s.accountId) && inRange(s.leftOn, b)).length;
    default:
      return null;
  }
}

export function formatMetricValue(metric: TargetMetricId, value: number | null): string {
  const def = metricDef(metric);
  if (!def || value === null) return NO_DATA_SOURCE;
  return def.unit === 'cents' ? `$${Math.round(value / 100).toLocaleString('en-US')}` : value.toLocaleString('en-US');
}
