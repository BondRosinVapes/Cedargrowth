// Database access for the Sales portal slice 1. Every write goes through a
// SECURITY DEFINER function from migration 0150; reads use explicit columns.
// When the schema is not there yet (0150 not applied) every call returns
// 'absent' and the pages say so instead of showing zeros.

import type { SupabaseClient } from '@supabase/supabase-js';
import { crmStorageDetail } from '@/lib/crm/engine';
import type { StoreResult } from '@/lib/crm/store';
import { getSupabaseServerClient } from '@/lib/supabase';
import { PAGE_SIZE, pageAll } from '@/lib/crm/paging';
import { isAccountStage, type AccountStage } from './stages';
import { e2eEnabled, e2eSalesStore } from './e2eWorld';

const ACCOUNT_LIST_BOUND = 20_000;
import type { PortalAccount } from './today';
import type { MarketSeries, StoreMetrics, StorePreroll } from './market';
import type { CrossoverAlert } from './crossover';
import type { SeedKind } from './seedParsers';

export type SalesUpdateCall = {
  accountId: string;
  actorId: string;
  actorEmail: string;
  enforceOwner: boolean;
  detectCrossover: boolean;
  channel: string;
  outcome: string;
  summary: string;
  note: string;
  accountStage: string | null;
  followUpOn: string | null;
  nextStep: string | null;
  recipients: string[];
};

export type SalesUpdateResult = { ok: true; taskId: string | null; crossover: { otherRep: string; alertId: string | null } | null } | { ok: false; reason: 'not_found' | 'not_owner' };

export type SeedRun = {
  id: string;
  kind: SeedKind;
  sourceTag: string;
  provenance: string;
  provenanceConfirmedBy: string | null;
  fileName: string;
  rowCount: number;
  status: 'staged' | 'published' | 'rejected';
  uploadedBy: string;
  uploadedAt: string;
  approvedBy: string | null;
  publishedCounts: Record<string, number> | null;
};

export type ReviewItem = {
  id: string;
  runId: string;
  kind: 'target_list' | 'contacts';
  reason: string;
  candidateAccountIds: string[];
  label: string | null;
  company: string | null;
  license: string | null;
};

export interface SalesStore {
  listAccounts(): Promise<StoreResult<PortalAccount[]>>;
  // One account, including closed. Used so a manager update cannot reopen a closed store by changing its stage.
  accountCore?(accountId: string): Promise<StoreResult<{ status: string; accountStage: AccountStage | null } | null>>;
  salesUpdate(call: SalesUpdateCall): Promise<StoreResult<SalesUpdateResult>>;
  findByLicense(license: string): Promise<StoreResult<{ id: string; displayName: string; assignedRep: string | null } | null>>;
  recordContactAttempt(accountId: string, actorEmail: string, recipients: string[]): Promise<StoreResult<{ otherRep: string | null; alertId: string | null }>>;
  listAlerts(limit: number): Promise<StoreResult<CrossoverAlert[]>>;
  ackAlert(id: string, actor: string): Promise<StoreResult<boolean>>;
  setPriority(accountId: string, wave: 1 | 2 | 3 | null, priority: string | null, actor: string): Promise<StoreResult<boolean>>;
  latestMetrics(): Promise<StoreResult<StoreMetrics[]>>;
  // 0161. Optional so older stores and test fakes keep working without them.
  latestPrerolls?(): Promise<StoreResult<StorePreroll[]>>;
  latestMarket?(): Promise<StoreResult<MarketSeries | null>>;
  stageSeed(input: { kind: SeedKind; sourceTag: string; provenance: string; sha256: string; fileName: string; uploadedBy: string; stats: Record<string, unknown>; rows: Record<string, unknown>[] }): Promise<StoreResult<string>>;
  confirmProvenance(runId: string, provenance: 'hoodie_share' | 'hoodie_mcp', actor: string): Promise<StoreResult<boolean>>;
  publishSeed(runId: string, approver: string): Promise<StoreResult<{ applied: number; queued: number; skipped: number }>>;
  rejectSeed(runId: string, actor: string): Promise<StoreResult<boolean>>;
  listSeedRuns(limit: number): Promise<StoreResult<SeedRun[]>>;
  reviewOpen(limit: number): Promise<StoreResult<ReviewItem[]>>;
  resolveReview(id: string, accountId: string | null, actor: string): Promise<StoreResult<string>>;
}

type DbError = { code?: string; message?: string } | null;

function failed<T>(error: DbError): StoreResult<T> {
  return crmStorageDetail(error) === 'schema_absent' ? { state: 'absent' } : { state: 'unavailable' };
}

// A refusal raised inside a function (uploader approving, provenance not
// confirmed) comes back as P0001. That is a rejected request, not an outage.
function refusedOr<T>(error: DbError): StoreResult<T> {
  if (error && error.code === 'P0001') return { state: 'rejected' };
  if (error && (error.code === '23514' || error.code === '23505')) return { state: 'rejected' };
  return failed(error);
}

export function refusalMessage(error: DbError): string | null {
  return error && error.code === 'P0001' && typeof error.message === 'string' ? error.message.slice(0, 200) : null;
}

// Closed accounts (status 'closed') are left out of Sales: duplicates and
// stores the team is not targeting. Set status back to 'prospect' to restore.
const ACCOUNT_COLS = 'id,brand,display_name,city,county,street,postal_code,latitude,longitude,notes,license_ref,assigned_rep,account_stage,wave,priority,priority_source,next_step,follow_up_on,stage_changed_at,last_touch_at,last_touch_by';

function str(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}
function numOrNull(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}

export function mapAccount(row: Record<string, unknown>): PortalAccount | null {
  if (typeof row.id !== 'string' || row.brand !== 'cedargrowth') return null;
  const wave = numOrNull(row.wave);
  const pr = row.priority;
  return {
    id: row.id,
    displayName: typeof row.display_name === 'string' ? row.display_name : '',
    city: str(row.city),
    licenseRef: str(row.license_ref),
    assignedRep: str(row.assigned_rep),
    accountStage: isAccountStage(row.account_stage) ? row.account_stage : null,
    wave: wave === 1 || wave === 2 || wave === 3 ? wave : null,
    priority: pr === 'A' || pr === 'B' || pr === 'C' || pr === 'verify_open' ? pr : null,
    prioritySource: str(row.priority_source),
    nextStep: str(row.next_step),
    followUpOn: str(row.follow_up_on),
    stageChangedAt: str(row.stage_changed_at),
    lastTouchAt: str(row.last_touch_at),
    lastTouchBy: str(row.last_touch_by),
    street: str(row.street),
    county: str(row.county),
    postalCode: str(row.postal_code),
    latitude: numOrNull(row.latitude),
    longitude: numOrNull(row.longitude),
    notes: typeof row.notes === 'string' ? row.notes : '',
  };
}

export function mapMetrics(row: Record<string, unknown>): StoreMetrics | null {
  if (typeof row.license !== 'string') return null;
  return {
    license: row.license,
    storeName: str(row.store_name),
    periodEndMonth: str(row.period_end_month),
    lookbackMonths: numOrNull(row.lookback_months) ?? 12,
    storesInState: numOrNull(row.stores_in_state),
    totalLookbackK: numOrNull(row.total_lookback_k),
    totalRank: numOrNull(row.total_rank),
    vapeLookbackK: numOrNull(row.vape_lookback_k),
    vapeRank: numOrNull(row.vape_rank),
    vapeLastMonthK: numOrNull(row.vape_last_month_k),
    vapeLast3K: numOrNull(row.vape_last3_k),
    vapePrior3K: numOrNull(row.vape_prior3_k),
    vapeSharePct: numOrNull(row.vape_share_pct),
    rosinLookbackK: numOrNull(row.rosin_lookback_k),
    rosinRank: numOrNull(row.rosin_rank),
    rosinLastMonthK: numOrNull(row.rosin_last_month_k),
    rosinLast3K: numOrNull(row.rosin_last3_k),
    rosinPrior3K: numOrNull(row.rosin_prior3_k),
    topBrands: brandPairs(row.top_brands),
  };
}

// [[name, value], ...] or [{brand|b, k|v|t}, ...] -> [name, value][]
export function brandPairs(value: unknown): [string, number][] {
  if (!Array.isArray(value)) return [];
  const out: [string, number][] = [];
  for (const item of value) {
    if (Array.isArray(item) && typeof item[0] === 'string') {
      const n = Number(item[1]);
      out.push([item[0], Number.isFinite(n) ? n : 0]);
    } else if (item && typeof item === 'object') {
      const o = item as Record<string, unknown>;
      const name = typeof o.brand === 'string' ? o.brand : typeof o.b === 'string' ? o.b : null;
      const n = Number(o.k ?? o.v ?? o.t ?? o.skus ?? 0);
      if (name) out.push([name, Number.isFinite(n) ? n : 0]);
    }
  }
  return out;
}

export function mapPreroll(row: Record<string, unknown>): StorePreroll | null {
  if (typeof row.license !== 'string') return null;
  return { license: row.license, menuWeek: String(row.menu_week ?? ''), skus: numOrNull(row.skus) ?? 0, brands: brandPairs(row.brands) };
}

function numArr(value: unknown): number[] {
  return Array.isArray(value) ? value.map((n) => (Number.isFinite(Number(n)) ? Number(n) : 0)) : [];
}

export function mapMarket(value: unknown): MarketSeries | null {
  if (!value || typeof value !== 'object') return null;
  const wrap = value as Record<string, unknown>;
  const m = wrap.market as Record<string, unknown> | null | undefined;
  if (!m || typeof m !== 'object') return null;
  const months = Array.isArray(m.months) ? m.months.map(String) : [];
  const monthly = (m.monthly ?? {}) as Record<string, Record<string, unknown>>;
  const series = (key: string): Record<string, number[]> => Object.fromEntries(Object.entries(monthly[key] ?? {}).map(([k, v]) => [k, numArr(v)]));
  const brandsIn = (m.brands ?? {}) as Record<string, unknown>;
  const brands = Object.fromEntries(Object.entries(brandsIn).map(([k, list]) => [k, Array.isArray(list) ? list.map((b) => {
    const o = (b ?? {}) as Record<string, unknown>;
    return { b: String(o.b ?? ''), t: Number(o.t ?? 0) || 0, o: Number(o.o ?? 0) || 0, l3: Number(o.l3 ?? 0) || 0, p3: Number(o.p3 ?? 0) || 0, n: Number(o.n ?? 0) || 0 };
  }).filter((b) => b.b) : []]));
  return {
    months,
    monthly: { rosin: series('rosin'), vape: series('vape') },
    brands,
    prerollBrands: Array.isArray(m.prerollBrands) ? m.prerollBrands.map(String) : [],
    prerollKief: Array.isArray(m.prerollKief) ? m.prerollKief.map(String) : [],
    updated: typeof wrap.approvedAt === 'string' ? wrap.approvedAt : null,
  };
}

function mapAlert(row: Record<string, unknown>): CrossoverAlert | null {
  if (typeof row.id !== 'string' || typeof row.account_id !== 'string') return null;
  return {
    id: row.id,
    accountId: row.account_id,
    accountLabel: String(row.account_label ?? ''),
    workingRep: String(row.working_rep ?? ''),
    otherRep: String(row.other_rep ?? ''),
    reason: row.reason === 'contact_attempt_on_other_rep_account' ? 'contact_attempt_on_other_rep_account' : 'recent_touch_by_other',
    recipients: Array.isArray(row.recipients) ? row.recipients.map(String) : [],
    delivery: row.delivery === 'acknowledged' ? 'acknowledged' : 'queued_email_not_configured',
    detectedOn: String(row.detected_on ?? ''),
    createdAt: String(row.detected_at ?? ''),
  };
}

function mapRun(row: Record<string, unknown>): SeedRun {
  return {
    id: String(row.id),
    kind: row.kind as SeedKind,
    sourceTag: String(row.source_tag ?? ''),
    provenance: String(row.provenance ?? ''),
    provenanceConfirmedBy: str(row.provenance_confirmed_by),
    fileName: String(row.file_name ?? ''),
    rowCount: numOrNull(row.row_count) ?? 0,
    status: (row.status as SeedRun['status']) ?? 'staged',
    uploadedBy: String(row.uploaded_by ?? ''),
    uploadedAt: String(row.created_at ?? ''),
    approvedBy: str(row.approved_by),
    publishedCounts: row.published_counts && typeof row.published_counts === 'object' ? (row.published_counts as Record<string, number>) : null,
  };
}

export class SupabaseSalesStore implements SalesStore {
  private readonly db: SupabaseClient;

  constructor(db: SupabaseClient) {
    this.db = db;
  }

  // Paged explicitly. A server row cap lower than the page size is handled by
  // the pager (it advances by the rows it received). The bound is far above the
  // current book; if it is ever hit, that is logged rather than hidden.
  async listAccounts(): Promise<StoreResult<PortalAccount[]>> {
    const paged = await pageAll<Record<string, unknown>>(async (from, to) => {
      const { data, error, count } = await this.db.from('crm_accounts').select(ACCOUNT_COLS, { count: 'exact' }).eq('brand', 'cedargrowth').neq('status', 'closed').order('display_name').order('id').range(from, to);
      if (error && error.code === 'PGRST103') return { rows: [], count: null, error: null };
      return { rows: Array.isArray(data) ? (data as unknown as Record<string, unknown>[]) : [], count: typeof count === 'number' ? count : null, error };
    }, ACCOUNT_LIST_BOUND, PAGE_SIZE);
    if (!paged.ok) return failed(paged.error as { code?: string; message?: string } | null);
    if (paged.value.truncated) console.error('sales account list was cut at its bound', { shown: paged.value.rows.length, total: paged.value.total });
    return { state: 'ok', value: paged.value.rows.map(mapAccount).filter((row): row is PortalAccount => row !== null) };
  }

  async accountCore(accountId: string): Promise<StoreResult<{ status: string; accountStage: AccountStage | null } | null>> {
    const { data, error } = await this.db.from('crm_accounts').select('status,account_stage').eq('id', accountId).eq('brand', 'cedargrowth').maybeSingle();
    if (error || !data) return error ? failed(error) : { state: 'ok', value: null };
    const row = data as Record<string, unknown>;
    return { state: 'ok', value: { status: String(row.status ?? ''), accountStage: isAccountStage(row.account_stage) ? row.account_stage : null } };
  }

  async salesUpdate(call: SalesUpdateCall): Promise<StoreResult<SalesUpdateResult>> {
    const { data, error } = await this.db.rpc('crm_sales_update', {
      p_account_id: call.accountId,
      p_actor_id: call.actorId,
      p_actor_email: call.actorEmail,
      p_enforce_owner: call.enforceOwner,
      p_detect_crossover: call.detectCrossover,
      p_channel: call.channel,
      p_outcome: call.outcome,
      p_summary: call.summary,
      p_note: call.note,
      p_account_stage: call.accountStage,
      p_follow_up_on: call.followUpOn,
      p_next_step: call.nextStep,
      p_recipients: call.recipients,
    });
    if (error || !data || typeof data !== 'object') return refusedOr(error);
    const body = data as Record<string, unknown>;
    if (body.ok !== true) return { state: 'ok', value: { ok: false, reason: body.reason === 'not_owner' ? 'not_owner' : 'not_found' } };
    const crossover = body.crossover && typeof body.crossover === 'object' ? (body.crossover as Record<string, unknown>) : null;
    return {
      state: 'ok',
      value: {
        ok: true,
        taskId: str(body.taskId),
        crossover: crossover && typeof crossover.otherRep === 'string' ? { otherRep: crossover.otherRep, alertId: str(crossover.alertId) } : null,
      },
    };
  }

  async findByLicense(license: string): Promise<StoreResult<{ id: string; displayName: string; assignedRep: string | null } | null>> {
    const { data, error } = await this.db.from('crm_accounts').select('id,display_name,assigned_rep,license_ref').eq('brand', 'cedargrowth').ilike('license_ref', license).limit(2);
    if (error || !data) return failed(error);
    if (data.length !== 1) return { state: 'ok', value: null };
    const row = data[0] as Record<string, unknown>;
    return { state: 'ok', value: { id: String(row.id), displayName: String(row.display_name ?? ''), assignedRep: str(row.assigned_rep) } };
  }

  async recordContactAttempt(accountId: string, actorEmail: string, recipients: string[]) {
    const { data, error } = await this.db.rpc('crm_record_contact_attempt', { p_account_id: accountId, p_actor_email: actorEmail, p_recipients: recipients });
    if (error || !data || typeof data !== 'object') return refusedOr<{ otherRep: string | null; alertId: string | null }>(error);
    const body = data as Record<string, unknown>;
    if (body.ok === false) return { state: 'missing' as const };
    return { state: 'ok' as const, value: { otherRep: str(body.otherRep), alertId: str(body.alertId) } };
  }

  async listAlerts(limit: number): Promise<StoreResult<CrossoverAlert[]>> {
    const { data, error } = await this.db
      .from('crm_crossover_alerts')
      .select('id,account_id,account_label,working_rep,other_rep,reason,recipients,delivery,detected_on,detected_at')
      .order('detected_at', { ascending: false })
      .limit(limit);
    if (error || !data) return failed(error);
    return { state: 'ok', value: (data as Record<string, unknown>[]).map(mapAlert).filter((row): row is CrossoverAlert => row !== null) };
  }

  async ackAlert(id: string, actor: string): Promise<StoreResult<boolean>> {
    const { data, error } = await this.db.rpc('crm_ack_crossover', { p_alert_id: id, p_actor: actor });
    if (error) return refusedOr(error);
    return { state: 'ok', value: data === true };
  }

  async setPriority(accountId: string, wave: 1 | 2 | 3 | null, priority: string | null, actor: string): Promise<StoreResult<boolean>> {
    const { data, error } = await this.db.rpc('crm_set_priority', { p_account_id: accountId, p_wave: wave, p_priority: priority, p_actor: actor });
    if (error) return refusedOr(error);
    return { state: 'ok', value: data === true };
  }

  async latestMetrics(): Promise<StoreResult<StoreMetrics[]>> {
    const { data, error } = await this.db.rpc('crm_store_metrics_latest');
    if (error || !Array.isArray(data)) return failed(error);
    return { state: 'ok', value: (data as Record<string, unknown>[]).map(mapMetrics).filter((row): row is StoreMetrics => row !== null) };
  }

  async latestPrerolls(): Promise<StoreResult<StorePreroll[]>> {
    const { data, error } = await this.db.rpc('crm_store_prerolls_latest');
    if (error || !Array.isArray(data)) return failed(error);
    return { state: 'ok', value: (data as Record<string, unknown>[]).map(mapPreroll).filter((row): row is StorePreroll => row !== null) };
  }

  async latestMarket(): Promise<StoreResult<MarketSeries | null>> {
    const { data, error } = await this.db.rpc('crm_store_market_latest');
    if (error) return failed(error);
    return { state: 'ok', value: mapMarket(data) };
  }

  async stageSeed(input: { kind: SeedKind; sourceTag: string; provenance: string; sha256: string; fileName: string; uploadedBy: string; stats: Record<string, unknown>; rows: Record<string, unknown>[] }): Promise<StoreResult<string>> {
    const { data, error } = await this.db.rpc('crm_seed_stage', {
      p_kind: input.kind,
      p_source_tag: input.sourceTag,
      p_provenance: input.provenance,
      p_sha256: input.sha256,
      p_file_name: input.fileName,
      p_uploaded_by: input.uploadedBy,
      p_stats: input.stats,
      p_rows: input.rows,
    });
    if (error || typeof data !== 'string') return refusedOr(error);
    return { state: 'ok', value: data };
  }

  async confirmProvenance(runId: string, provenance: 'hoodie_share' | 'hoodie_mcp', actor: string): Promise<StoreResult<boolean>> {
    const { data, error } = await this.db.rpc('crm_seed_confirm_provenance', { p_run_id: runId, p_provenance: provenance, p_actor: actor });
    if (error) return refusedOr(error);
    return { state: 'ok', value: data === true };
  }

  async publishSeed(runId: string, approver: string): Promise<StoreResult<{ applied: number; queued: number; skipped: number }>> {
    const { data, error } = await this.db.rpc('crm_seed_publish', { p_run_id: runId, p_approver: approver });
    if (error || !data || typeof data !== 'object') return refusedOr(error);
    const body = data as Record<string, unknown>;
    return { state: 'ok', value: { applied: numOrNull(body.applied) ?? 0, queued: numOrNull(body.queued) ?? 0, skipped: numOrNull(body.skipped) ?? 0 } };
  }

  async rejectSeed(runId: string, actor: string): Promise<StoreResult<boolean>> {
    const { data, error } = await this.db.rpc('crm_seed_reject', { p_run_id: runId, p_actor: actor });
    if (error) return refusedOr(error);
    return { state: 'ok', value: data === true };
  }

  async listSeedRuns(limit: number): Promise<StoreResult<SeedRun[]>> {
    const { data, error } = await this.db
      .from('crm_seed_runs')
      .select('id,kind,source_tag,provenance,provenance_confirmed_by,file_name,row_count,status,uploaded_by,created_at,approved_by,published_counts')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error || !data) return failed(error);
    return { state: 'ok', value: (data as Record<string, unknown>[]).map(mapRun) };
  }

  async reviewOpen(limit: number): Promise<StoreResult<ReviewItem[]>> {
    const { data, error } = await this.db.rpc('crm_seed_review_open', { p_limit: limit });
    if (error || !Array.isArray(data)) return failed(error);
    return {
      state: 'ok',
      value: (data as Record<string, unknown>[]).map((row) => ({
        id: String(row.id),
        runId: String(row.run_id),
        kind: row.kind === 'contacts' ? 'contacts' : 'target_list',
        reason: String(row.reason ?? ''),
        candidateAccountIds: Array.isArray(row.candidate_account_ids) ? row.candidate_account_ids.map(String) : [],
        label: str(row.label),
        company: str(row.company),
        license: str(row.license),
      })),
    };
  }

  async resolveReview(id: string, accountId: string | null, actor: string): Promise<StoreResult<string>> {
    const { data, error } = await this.db.rpc('crm_seed_resolve', { p_review_id: id, p_account_id: accountId, p_actor: actor });
    if (error || typeof data !== 'string') return refusedOr(error);
    return { state: 'ok', value: data };
  }
}

const ABSENT: SalesStore = new Proxy({} as SalesStore, {
  get: () => async () => ({ state: 'absent' as const }),
});

export function getSalesStore(): SalesStore {
  if (e2eEnabled()) return e2eSalesStore();
  const client = getSupabaseServerClient();
  if (!client) return ABSENT;
  return new SupabaseSalesStore(client);
}
