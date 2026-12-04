// Target scaffolding. The sales manager sets targets individually per rep and
// has not chosen the metrics yet (a wish list is coming), so metrics are a
// registry of ids rather than a fixed enum, and the registry ships EMPTY. No
// target, metric or number is invented here. Math is pure and does not guess:
// a missing actual is "unknown", never zero.

import { normalizeEmail } from './model';
import { canSetTargets, type PortalAccess } from './access';

export const TARGET_PERIODS = ['week', 'month', 'quarter', 'year'] as const;
export type TargetPeriod = (typeof TARGET_PERIODS)[number];

export type TargetMetric = {
  id: string; // lowercase slug, e.g. set later from the wish list
  label: string;
  unit: 'cents' | 'count' | 'units';
};

// Generic scaffold, kept empty. The live candidate list, the admin-chosen
// active metric and per-rep targets are in src/lib/sales/targetMetrics.ts,
// src/lib/sales/targets.ts and migration 0154.
export const TARGET_METRICS: readonly TargetMetric[] = [];

export type Target = {
  employeeEmail: string; // per rep, never company-wide in P1
  metricId: string;
  period: TargetPeriod;
  periodStart: string; // YYYY-MM-DD, first day of the period
  targetValue: number; // integer, in the metric's unit
  setBy: string;
};

export type TargetCheck = { ok: true; target: Target } | { ok: false; reason: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function parseDay(value: string): Date | null {
  if (!DAY.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value ? null : d;
}

export function periodStartIsValid(period: TargetPeriod, value: string): boolean {
  const d = parseDay(value);
  if (!d) return false;
  if (period === 'week') return d.getUTCDay() === 1; // Monday
  if (period === 'month') return d.getUTCDate() === 1;
  if (period === 'quarter') return d.getUTCDate() === 1 && d.getUTCMonth() % 3 === 0;
  return d.getUTCDate() === 1 && d.getUTCMonth() === 0;
}

export function periodEnd(period: TargetPeriod, start: string): string | null {
  const d = parseDay(start);
  if (!d || !periodStartIsValid(period, start)) return null;
  const next = new Date(d);
  if (period === 'week') next.setUTCDate(next.getUTCDate() + 7);
  else if (period === 'month') next.setUTCMonth(next.getUTCMonth() + 1);
  else if (period === 'quarter') next.setUTCMonth(next.getUTCMonth() + 3);
  else next.setUTCFullYear(next.getUTCFullYear() + 1);
  return next.toISOString().slice(0, 10); // exclusive end
}

// Validates a target a person wants to set. Only admin or the sales manager may
// set one. The metric must exist in the registry passed in (the shipped
// registry is empty, so nothing validates until metrics are defined).
export function validateTarget(
  actor: PortalAccess,
  input: Partial<Target>,
  metrics: readonly TargetMetric[] = TARGET_METRICS,
): TargetCheck {
  if (!canSetTargets(actor)) return { ok: false, reason: 'Only an admin or the sales manager can set targets.' };
  const email = normalizeEmail(input.employeeEmail);
  if (!email) return { ok: false, reason: 'A target belongs to one rep. Employee email is required.' };
  const metric = metrics.find((item) => item.id === input.metricId);
  if (!metric) return { ok: false, reason: 'That metric is not defined yet.' };
  if (!input.period || (TARGET_PERIODS as readonly string[]).indexOf(input.period) < 0) return { ok: false, reason: 'Period is not recognized.' };
  if (typeof input.periodStart !== 'string' || !periodStartIsValid(input.period, input.periodStart)) {
    return { ok: false, reason: 'Period start must be the first day of the period.' };
  }
  const value = input.targetValue;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return { ok: false, reason: 'Target must be a whole number, zero or more.' };
  const setBy = normalizeEmail(actor.email);
  if (!setBy) return { ok: false, reason: 'The person setting the target must be identified.' };
  return { ok: true, target: { employeeEmail: email, metricId: metric.id, period: input.period, periodStart: input.periodStart, targetValue: value, setBy } };
}

export type Attainment =
  | { state: 'unknown'; reason: 'no_actual' | 'no_target' }
  | { state: 'ok'; actual: number; target: number; percent: number | null };

// actual === null means "not measured", which is not zero. A zero target gives
// no percentage rather than a divide by zero or a made-up 100.
export function attainment(target: number | null, actual: number | null): Attainment {
  if (target === null || !Number.isFinite(target) || target < 0) return { state: 'unknown', reason: 'no_target' };
  if (actual === null || !Number.isFinite(actual)) return { state: 'unknown', reason: 'no_actual' };
  return { state: 'ok', actual, target, percent: target === 0 ? null : Math.round((actual / target) * 1000) / 10 };
}

// Pacing: where the actual should be by `today` if progress were even. Returns
// null when the period is invalid or today is outside it.
export function pacedTarget(period: TargetPeriod, periodStart: string, target: number, today: string): number | null {
  const end = periodEnd(period, periodStart);
  const s = parseDay(periodStart);
  const e = end ? parseDay(end) : null;
  const t = parseDay(today);
  if (!s || !e || !t || t < s || t >= e) return null;
  const total = (e.getTime() - s.getTime()) / 86400000;
  const elapsed = (t.getTime() - s.getTime()) / 86400000 + 1;
  return Math.round((target * elapsed) / total);
}
