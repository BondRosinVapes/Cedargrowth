// Database access for sales targets (migration 0154). Every call goes through a
// SECURITY DEFINER function executable by service_role only. When 0154 is not
// applied every call returns 'absent' and the screens say so.

import type { SupabaseClient } from '@supabase/supabase-js';
import { crmStorageDetail } from '@/lib/crm/engine';
import type { StoreResult } from '@/lib/crm/store';
import { getSupabaseServerClient } from '@/lib/supabase';
import { metricDef, type TargetMetricId, type TargetPeriodKind } from './targetMetrics';

export type MetricChoice = { metricId: TargetMetricId; chosenBy: string; chosenAt: string };
export type TargetRow = { id: string; repEmail: string; metricId: TargetMetricId; period: TargetPeriodKind; periodStart: string; targetValue: number; setBy: string; setAt: string; updatedBy: string; updatedAt: string };
export type TargetsState = { active: MetricChoice | null; choices: MetricChoice[]; targets: TargetRow[] };

export interface TargetsStore {
  state(period: TargetPeriodKind, start: string): Promise<StoreResult<TargetsState>>;
  chooseMetric(metric: TargetMetricId, actor: string): Promise<StoreResult<boolean>>;
  setTarget(row: { rep: string; metric: TargetMetricId; period: TargetPeriodKind; start: string; value: number }, actor: string): Promise<StoreResult<TargetRow>>;
}

type DbError = { code?: string; message?: string } | null;
function failed<T>(error: DbError): StoreResult<T> {
  return crmStorageDetail(error) === 'schema_absent' ? { state: 'absent' } : { state: 'unavailable' };
}
function refusedOr<T>(error: DbError): StoreResult<T> {
  if (error && (error.code === 'P0001' || error.code === '23514' || error.code === '23505')) return { state: 'rejected' };
  return failed(error);
}

function mapChoice(v: unknown): MetricChoice | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const def = metricDef(r.metric_id);
  return def ? { metricId: def.id, chosenBy: String(r.chosen_by ?? ''), chosenAt: String(r.chosen_at ?? '') } : null;
}

export function mapTarget(v: unknown): TargetRow | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const def = metricDef(r.metric_id);
  const value = typeof r.target_value === 'number' ? r.target_value : Number(r.target_value);
  if (!def || typeof r.id !== 'string' || typeof r.rep_email !== 'string' || (r.period !== 'month' && r.period !== 'quarter') || !Number.isFinite(value)) return null;
  return { id: r.id, repEmail: r.rep_email, metricId: def.id, period: r.period, periodStart: String(r.period_start ?? ''), targetValue: value, setBy: String(r.set_by ?? ''), setAt: String(r.set_at ?? ''), updatedBy: String(r.updated_by ?? ''), updatedAt: String(r.updated_at ?? '') };
}

export function mapTargetsState(v: unknown): TargetsState | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  return {
    active: mapChoice(r.active),
    choices: (Array.isArray(r.choices) ? r.choices : []).map(mapChoice).filter((c): c is MetricChoice => !!c),
    targets: (Array.isArray(r.targets) ? r.targets : []).map(mapTarget).filter((t): t is TargetRow => !!t),
  };
}

export class SupabaseTargetsStore implements TargetsStore {
  private readonly db: SupabaseClient;
  constructor(db: SupabaseClient) {
    this.db = db;
  }
  async state(period: TargetPeriodKind, start: string): Promise<StoreResult<TargetsState>> {
    const { data, error } = await this.db.rpc('crm_targets_state', { p_period: period, p_start: start });
    if (error) return failed(error);
    const s = mapTargetsState(data);
    return s ? { state: 'ok', value: s } : { state: 'unavailable' };
  }
  async chooseMetric(metric: TargetMetricId, actor: string): Promise<StoreResult<boolean>> {
    const { data, error } = await this.db.rpc('crm_target_choose_metric', { p_metric: metric, p_actor: actor });
    if (error) return refusedOr(error);
    return { state: 'ok', value: data === true };
  }
  async setTarget(row: { rep: string; metric: TargetMetricId; period: TargetPeriodKind; start: string; value: number }, actor: string): Promise<StoreResult<TargetRow>> {
    const { data, error } = await this.db.rpc('crm_target_set', { p_rep: row.rep, p_metric: row.metric, p_period: row.period, p_start: row.start, p_value: row.value, p_actor: actor });
    if (error) return refusedOr(error);
    const t = mapTarget(data);
    return t ? { state: 'ok', value: t } : { state: 'unavailable' };
  }
}

const ABSENT: TargetsStore = new Proxy({} as TargetsStore, { get: () => async () => ({ state: 'absent' as const }) });

export function getTargetsStore(): TargetsStore {
  const client = getSupabaseServerClient();
  return client ? new SupabaseTargetsStore(client) : ABSENT;
}
