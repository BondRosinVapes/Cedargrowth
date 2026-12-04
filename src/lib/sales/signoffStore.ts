// Database access for threshold sign-off and in-app opportunity
// acknowledgements (migration 0153). Every call goes through a SECURITY DEFINER
// function executable by service_role only. When 0153 is not applied every call
// returns 'absent' and the screens say so.

import type { SupabaseClient } from '@supabase/supabase-js';
import { crmStorageDetail } from '@/lib/crm/engine';
import type { StoreResult } from '@/lib/crm/store';
import { getSupabaseServerClient } from '@/lib/supabase';

export type ThresholdCuts = {
  rosinTopK: number;
  rosinStrongK: number;
  rosinMedianK: number;
  vapeGapMinK: number;
  rosinGapMaxK: number;
};

export type ThresholdVersion = { version: number; cuts: ThresholdCuts; note: string; createdBy: string; createdAt: string };
export type SignoffDecision = { approver: string; decision: 'approve' | 'changes_needed'; note: string; decidedAt: string; version: number };
export type ThresholdState = { current: ThresholdVersion | null; decisions: SignoffDecision[]; versions: number };
export type OpportunityAck = { key: string; ackedBy: string; ackedAt: string };

export interface SignoffStore {
  thresholdState(): Promise<StoreResult<ThresholdState>>;
  proposeThresholds(cuts: ThresholdCuts, note: string, actor: string): Promise<StoreResult<number>>;
  decideThresholds(version: number, decision: 'approve' | 'changes_needed', note: string, actor: string): Promise<StoreResult<boolean>>;
  opportunityAcks(keys: string[]): Promise<StoreResult<OpportunityAck[]>>;
  ackOpportunity(key: string, actor: string): Promise<StoreResult<boolean>>;
}

type DbError = { code?: string; message?: string } | null;

function failed<T>(error: DbError): StoreResult<T> {
  return crmStorageDetail(error) === 'schema_absent' ? { state: 'absent' } : { state: 'unavailable' };
}

function refusedOr<T>(error: DbError): StoreResult<T> {
  if (error && (error.code === 'P0001' || error.code === '23514' || error.code === '23505' || error.code === '23503')) return { state: 'rejected' };
  return failed(error);
}

const CUT_KEYS = ['rosinTopK', 'rosinStrongK', 'rosinMedianK', 'vapeGapMinK', 'rosinGapMaxK'] as const;

export function mapCuts(value: unknown): ThresholdCuts | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const key of CUT_KEYS) {
    if (typeof v[key] !== 'number' || !Number.isFinite(v[key])) return null;
    out[key] = v[key] as number;
  }
  return out as ThresholdCuts;
}

export function mapState(value: unknown): ThresholdState | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  let current: ThresholdVersion | null = null;
  if (v.current && typeof v.current === 'object') {
    const c = v.current as Record<string, unknown>;
    const cuts = mapCuts(c.cuts);
    if (typeof c.version !== 'number' || !cuts) return null;
    current = { version: c.version, cuts, note: typeof c.note === 'string' ? c.note : '', createdBy: String(c.created_by ?? ''), createdAt: String(c.created_at ?? '') };
  }
  const decisions: SignoffDecision[] = [];
  for (const raw of Array.isArray(v.decisions) ? v.decisions : []) {
    const d = raw as Record<string, unknown>;
    if (typeof d.approver !== 'string' || (d.decision !== 'approve' && d.decision !== 'changes_needed') || typeof d.version !== 'number') continue;
    decisions.push({ approver: d.approver, decision: d.decision, note: typeof d.note === 'string' ? d.note : '', decidedAt: String(d.decided_at ?? ''), version: d.version });
  }
  return { current, decisions, versions: typeof v.versions === 'number' ? v.versions : Number(v.versions ?? 0) || 0 };
}

export class SupabaseSignoffStore implements SignoffStore {
  private readonly db: SupabaseClient;

  constructor(db: SupabaseClient) {
    this.db = db;
  }

  async thresholdState(): Promise<StoreResult<ThresholdState>> {
    const { data, error } = await this.db.rpc('crm_threshold_state');
    if (error) return failed(error);
    const state = mapState(data);
    return state ? { state: 'ok', value: state } : { state: 'unavailable' };
  }

  async proposeThresholds(cuts: ThresholdCuts, note: string, actor: string): Promise<StoreResult<number>> {
    const { data, error } = await this.db.rpc('crm_threshold_propose', { p_cuts: cuts, p_note: note, p_actor: actor });
    if (error || typeof data !== 'number') return refusedOr(error);
    return { state: 'ok', value: data };
  }

  async decideThresholds(version: number, decision: 'approve' | 'changes_needed', note: string, actor: string): Promise<StoreResult<boolean>> {
    const { data, error } = await this.db.rpc('crm_threshold_decide', { p_version: version, p_decision: decision, p_note: note, p_actor: actor });
    if (error) return refusedOr(error);
    return { state: 'ok', value: data === true };
  }

  async opportunityAcks(keys: string[]): Promise<StoreResult<OpportunityAck[]>> {
    if (keys.length === 0) return { state: 'ok', value: [] };
    const { data, error } = await this.db.rpc('crm_opportunity_acks_for', { p_keys: keys });
    if (error || !Array.isArray(data)) return failed(error);
    return {
      state: 'ok',
      value: (data as Record<string, unknown>[])
        .filter((row) => typeof row.key === 'string')
        .map((row) => ({ key: String(row.key), ackedBy: String(row.acked_by ?? ''), ackedAt: String(row.acked_at ?? '') })),
    };
  }

  async ackOpportunity(key: string, actor: string): Promise<StoreResult<boolean>> {
    const { data, error } = await this.db.rpc('crm_opportunity_ack', { p_key: key, p_actor: actor });
    if (error) return refusedOr(error);
    return { state: 'ok', value: data === true };
  }
}

const ABSENT: SignoffStore = new Proxy({} as SignoffStore, {
  get: () => async () => ({ state: 'absent' as const }),
});

export function getSignoffStore(): SignoffStore {
  const client = getSupabaseServerClient();
  if (!client) return ABSENT;
  return new SupabaseSignoffStore(client);
}
