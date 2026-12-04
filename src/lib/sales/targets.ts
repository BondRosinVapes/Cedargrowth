// Target sales (B8/C4). An admin picks the active metric from the registry; the
// sales manager or an admin sets per-rep targets per month or quarter. Each
// target keeps its own metric, so changing the active metric leaves older
// targets labelled with theirs. Attainment comes only from metrics with a real
// CRM source; the rest say "no data source yet". Reps see only their own.

import { accountScopeFor, canSetTargets } from '@/lib/portals/access';
import { normalizeEmail } from '@/lib/portals/model';
import { attainment, pacedTarget } from '@/lib/portals/targets';
import type { CrmStore } from '@/lib/crm/store';
import { isResult, me, readJson, salesGate, writeCheck, type SalesCtx, type SalesResult } from './handlers';
import { NO_DATA_SOURCE, TARGET_METRIC_REGISTRY, actualFor, currentPeriodStart, metricDef, periodBounds, type ActualsInput, type TargetMetricId, type TargetPeriodKind } from './targetMetrics';
import type { TargetRow, TargetsStore } from './targetsStore';

export type TargetsCtx = SalesCtx & { crm: CrmStore; targets: TargetsStore };

const ABSENT_REASON = 'Targets are not set up yet (migration 0154 is not applied).';

export type TargetLine = {
  metricId: TargetMetricId;
  label: string;
  active: boolean;
  hasSource: boolean;
  target: number | null;
  actual: number | null;
  percent: number | null;
  paced: number | null;
  status: 'no_target' | 'no_source' | 'not_read' | 'ok';
  setBy: string | null;
  updatedAt: string | null;
};

export function lineFor(metricId: TargetMetricId, active: boolean, row: TargetRow | null, actual: number | null, period: TargetPeriodKind, start: string, today: string, crmRead: boolean): TargetLine {
  const def = metricDef(metricId)!;
  const target = row ? row.targetValue : null;
  const a = attainment(target, def.hasSource ? actual : null);
  const status: TargetLine['status'] = !row ? 'no_target' : !def.hasSource ? 'no_source' : !crmRead || actual === null ? 'not_read' : 'ok';
  return {
    metricId,
    label: def.label,
    active,
    hasSource: def.hasSource,
    target,
    actual: def.hasSource && crmRead ? actual : null,
    percent: a.state === 'ok' ? a.percent : null,
    paced: target !== null && def.hasSource ? pacedTarget(period, start, target, today) : null,
    status,
    setBy: row?.updatedBy ?? null,
    updatedAt: row?.updatedAt ?? null,
  };
}

function parsePeriod(url: URL, today: string): { period: TargetPeriodKind; start: string; end: string } | null {
  const period: TargetPeriodKind = url.searchParams.get('period') === 'quarter' ? 'quarter' : 'month';
  const start = url.searchParams.get('start') || currentPeriodStart(period, today);
  const b = periodBounds(period, start);
  return b ? { period, ...b } : null;
}

export async function handleTargets(ctx: TargetsCtx, method: 'GET' | 'POST'): Promise<SalesResult> {
  const gate = salesGate(ctx);
  if (gate) return gate;
  const scope = accountScopeFor(ctx.access);
  if (scope === 'none') return { status: 404, body: { ok: false, reason: 'Not found' } };
  const actor = me(ctx);

  if (method === 'POST') {
    const bad = writeCheck(ctx.request);
    if (bad) return bad;
    const body = await readJson(ctx.request);
    if (isResult(body)) return body;
    if (body.action === 'choose_metric') {
      if (!ctx.access.isAdmin) return { status: 403, body: { ok: false, reason: 'Only an admin chooses the target metric.' } };
      const def = metricDef(body.metric);
      if (!def) return { status: 400, body: { ok: false, reason: 'Pick a metric from the list.' } };
      const res = await ctx.targets.chooseMetric(def.id, actor);
      if (res.state === 'absent') return { status: 503, body: { ok: false, reason: ABSENT_REASON, detail: 'schema_absent' } };
      if (res.state !== 'ok') return { status: res.state === 'rejected' ? 400 : 503, body: { ok: false, reason: 'The metric could not be saved.' } };
      return { status: 200, body: { ok: true, message: `Active metric is now ${def.label}. Targets set under other metrics keep their own label.${def.hasSource ? '' : ` ${def.label} has no data source yet, so attainment will not show a number.`}` } };
    }
    if (body.action === 'set_target') {
      if (!canSetTargets(ctx.access)) return { status: 403, body: { ok: false, reason: 'Only the sales manager or an admin sets targets.' } };
      const def = metricDef(body.metric);
      if (!def) return { status: 400, body: { ok: false, reason: 'Pick a metric from the list.' } };
      const period: TargetPeriodKind | null = body.period === 'month' || body.period === 'quarter' ? body.period : null;
      const b = period && typeof body.start === 'string' ? periodBounds(period, body.start) : null;
      if (!period || !b) return { status: 400, body: { ok: false, reason: 'Pick a month, or a quarter starting January, April, July or October.' } };
      const rep = normalizeEmail(typeof body.rep === 'string' ? body.rep : null);
      if (!rep) return { status: 400, body: { ok: false, reason: 'A target belongs to one rep.' } };
      const raw = typeof body.value === 'string' && body.value.trim() !== '' ? Number(body.value) : body.value;
      if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > 10_000_000_000) return { status: 400, body: { ok: false, reason: 'Target must be a number, zero or more.' } };
      if (def.unit === 'count' && !Number.isInteger(raw)) return { status: 400, body: { ok: false, reason: 'This target is a whole number.' } };
      const value = def.unit === 'cents' ? Math.round(raw * 100) : raw;
      const known = await knownReps(ctx);
      if (known && !known.has(rep)) return { status: 400, body: { ok: false, reason: 'That address has no CedarGrowth accounts assigned. Assign accounts first.' } };
      const res = await ctx.targets.setTarget({ rep, metric: def.id, period, start: b.start, value }, actor);
      if (res.state === 'absent') return { status: 503, body: { ok: false, reason: ABSENT_REASON, detail: 'schema_absent' } };
      if (res.state !== 'ok') return { status: res.state === 'rejected' ? 400 : 503, body: { ok: false, reason: 'The target could not be saved.' } };
      return { status: 200, body: { ok: true, message: 'Target saved.' } };
    }
    return { status: 400, body: { ok: false, reason: 'Unknown action.' } };
  }

  const p = parsePeriod(new URL(ctx.request.url), ctx.today);
  if (!p) return { status: 400, body: { ok: false, reason: 'Pick a month, or a quarter starting January, April, July or October.' } };
  const [stateRes, exported, samples] = await Promise.all([ctx.targets.state(p.period, p.start), ctx.crm.exportBrand('cedargrowth'), ctx.crm.listSamples('cedargrowth')]);
  if (stateRes.state === 'absent') return { status: 503, body: { ok: false, configured: false, reason: ABSENT_REASON, detail: 'schema_absent', registry: TARGET_METRIC_REGISTRY } };
  if (stateRes.state !== 'ok') return { status: 503, body: { ok: false, reason: 'Targets could not be read.' } };
  const state = stateRes.value;
  const crmRead = exported.state === 'ok';
  const input: ActualsInput = crmRead
    ? { accounts: exported.value.accounts, opportunities: exported.value.opportunities, activity: exported.value.activity, samples: samples.state === 'ok' ? samples.value : null }
    : { accounts: [], opportunities: [], activity: [], samples: null };
  const activeId = state.active?.metricId ?? null;

  let reps: string[];
  if (scope === 'own') reps = [actor];
  else {
    const set = new Set<string>();
    for (const a of input.accounts) {
      const r = a.brand === 'cedargrowth' && a.recordMarker !== 'test' ? normalizeEmail(a.assignedRep) : null;
      if (r) set.add(r);
    }
    for (const t of state.targets) set.add(t.repEmail);
    reps = [...set].sort();
  }
  const rows = reps.map((rep) => {
    const mine = state.targets.filter((t) => t.repEmail === rep);
    const metrics = new Set<TargetMetricId>(mine.map((t) => t.metricId));
    if (activeId) metrics.add(activeId);
    const lines = [...metrics]
      .sort((a, b) => (a === activeId ? -1 : b === activeId ? 1 : a.localeCompare(b)))
      .map((m) => lineFor(m, m === activeId, mine.find((t) => t.metricId === m) ?? null, actualFor(m, rep, p, input), p.period, p.start, ctx.today, crmRead));
    return { rep, lines };
  });
  return {
    status: 200,
    body: {
      ok: true,
      scope,
      period: p.period,
      start: p.start,
      end: p.end,
      active: state.active,
      choices: scope === 'all' ? state.choices : [],
      registry: TARGET_METRIC_REGISTRY,
      canChooseMetric: ctx.access.isAdmin,
      canSetTargets: canSetTargets(ctx.access),
      reps: rows,
      crmRead,
      truncated: crmRead ? exported.value.truncated : false,
      samplesRead: samples.state === 'ok',
      noSource: NO_DATA_SOURCE,
      note: activeId ? 'Accounts count for the rep they are assigned to now. Forecast is not invoiced revenue.' : 'No target metric is active yet. An admin picks one; until then targets can still be set under any listed metric.',
    },
  };
}

async function knownReps(ctx: TargetsCtx): Promise<Set<string> | null> {
  const res = await ctx.crm.exportBrand('cedargrowth');
  if (res.state !== 'ok') return null;
  const set = new Set<string>();
  for (const a of res.value.accounts) {
    const r = a.brand === 'cedargrowth' && a.recordMarker !== 'test' ? normalizeEmail(a.assignedRep) : null;
    if (r) set.add(r);
  }
  return set;
}
