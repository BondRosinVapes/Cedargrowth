// Read-only database access for the Marketing portal, slice M1. Two explicit
// column reads on existing tables (crm_accounts and crm_notes), CedarGrowth
// brand only. No writes here: the only writes in this slice go through the
// existing CRM store (a contact and a note). No new tables, no migration.

import type { SupabaseClient } from '@supabase/supabase-js';
import { crmStorageDetail } from '@/lib/crm/engine';
import type { StoreResult } from '@/lib/crm/store';
import { getSupabaseServerClient } from '@/lib/supabase';
import { isAccountStage } from '@/lib/sales/stages';
import { ACCOUNT_STATUSES, MARKETING_NOTE_PREFIX, type AccountStatusValue, type TargetAccount } from './model';

export type MarketingNote = { id: string; accountId: string; body: string; actor: string; createdAt: string };

export interface MarketingStore {
  listTargets(): Promise<StoreResult<TargetAccount[]>>;
  listMarketingNotes(limit: number): Promise<StoreResult<MarketingNote[]>>;
}

type DbError = { code?: string; message?: string } | null;

function failed<T>(error: DbError): StoreResult<T> {
  return crmStorageDetail(error) === 'schema_absent' ? { state: 'absent' } : { state: 'unavailable' };
}

const TARGET_COLS = 'id,brand,display_name,status,city,county,license_ref,assigned_rep,account_stage,wave,priority,last_touch_at';

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim().length > 0 ? v : null;
}

export function mapTarget(row: Record<string, unknown>): TargetAccount | null {
  if (typeof row.id !== 'string' || row.brand !== 'cedargrowth') return null;
  const status = row.status;
  if (typeof status !== 'string' || !(ACCOUNT_STATUSES as readonly string[]).includes(status)) return null;
  const wave = typeof row.wave === 'number' ? row.wave : typeof row.wave === 'string' ? Number(row.wave) : null;
  const pr = row.priority;
  return {
    id: row.id,
    displayName: typeof row.display_name === 'string' ? row.display_name : '',
    city: str(row.city),
    county: str(row.county),
    status: status as AccountStatusValue,
    licenseRef: str(row.license_ref),
    assignedRep: str(row.assigned_rep),
    accountStage: isAccountStage(row.account_stage) ? row.account_stage : null,
    wave: wave === 1 || wave === 2 || wave === 3 ? wave : null,
    priority: pr === 'A' || pr === 'B' || pr === 'C' || pr === 'verify_open' ? pr : null,
    lastTouchAt: str(row.last_touch_at),
  };
}

export class SupabaseMarketingStore implements MarketingStore {
  private readonly db: SupabaseClient;

  constructor(db: SupabaseClient) {
    this.db = db;
  }

  async listTargets(): Promise<StoreResult<TargetAccount[]>> {
    const { data, error } = await this.db.from('crm_accounts').select(TARGET_COLS).eq('brand', 'cedargrowth').order('display_name').limit(5000);
    if (error || !data) return failed(error);
    return { state: 'ok', value: (data as Record<string, unknown>[]).map(mapTarget).filter((row): row is TargetAccount => row !== null) };
  }

  async listMarketingNotes(limit: number): Promise<StoreResult<MarketingNote[]>> {
    const { data, error } = await this.db
      .from('crm_notes')
      .select('id,account_id,body,actor,created_at')
      .eq('brand', 'cedargrowth')
      .like('body', `${MARKETING_NOTE_PREFIX}%`)
      .order('created_at', { ascending: false })
      .limit(Math.max(1, Math.min(limit, 200)));
    if (error || !data) return failed(error);
    const rows: MarketingNote[] = [];
    for (const row of data as Record<string, unknown>[]) {
      if (typeof row.id !== 'string' || typeof row.account_id !== 'string') continue;
      rows.push({ id: row.id, accountId: row.account_id, body: String(row.body ?? ''), actor: String(row.actor ?? ''), createdAt: String(row.created_at ?? '') });
    }
    return { state: 'ok', value: rows };
  }
}

const ABSENT: MarketingStore = new Proxy({} as MarketingStore, {
  get: () => async () => ({ state: 'absent' as const }),
});

export function getMarketingStore(): MarketingStore {
  const client = getSupabaseServerClient();
  if (!client) return ABSENT;
  return new SupabaseMarketingStore(client);
}
