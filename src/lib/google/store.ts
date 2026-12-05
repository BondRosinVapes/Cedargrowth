// Per-user Google connections (table from held migration 0156). The server
// reaches the table with the Supabase secret key; the browser never does. A
// missing table reads as 'absent' so the portals show "not set up yet".
// Status reads select only non-secret columns; the ciphertext column is read
// only by tokenFor(), on the server, right before a user-initiated call.

import type { SupabaseClient } from '@supabase/supabase-js';
import { crmStorageDetail } from '@/lib/crm/engine';
import type { StoreResult } from '@/lib/crm/store';
import { getSupabaseServerClient } from '@/lib/supabase';
import type { TeamConnectionRow } from './shared';

export const GOOGLE_TABLE = 'crm_google_connections';
const STATUS_COLS = 'owner_email,google_email,scopes,connected_at';

export type ConnectionStatus = { ownerEmail: string; googleEmail: string; scopes: string[]; connectedAt: string };
export type ConnectionWrite = { ownerEmail: string; ownerUserId: string | null; googleEmail: string; googleSub: string; scopes: string[]; refreshTokenCiphertext: string };

export interface GoogleStore {
  status(ownerEmail: string): Promise<StoreResult<ConnectionStatus | null>>;
  tokenFor(ownerEmail: string): Promise<StoreResult<string | null>>;
  save(row: ConnectionWrite): Promise<StoreResult<true>>;
  remove(ownerEmail: string): Promise<StoreResult<true>>;
  touchUsed(ownerEmail: string): Promise<void>;
  team(): Promise<StoreResult<TeamConnectionRow[]>>;
}

type DbError = { code?: string; message?: string } | null;
function failed<T>(error: DbError): StoreResult<T> {
  // PGRST202: the status function is not there yet (migration not applied).
  if (error?.code === 'PGRST202') return { state: 'absent' };
  return crmStorageDetail(error) === 'schema_absent' ? { state: 'absent' } : { state: 'unavailable' };
}

function mapStatus(row: Record<string, unknown>): ConnectionStatus | null {
  if (typeof row.owner_email !== 'string' || typeof row.google_email !== 'string') return null;
  return {
    ownerEmail: row.owner_email,
    googleEmail: row.google_email,
    scopes: Array.isArray(row.scopes) ? row.scopes.filter((s): s is string => typeof s === 'string') : [],
    connectedAt: typeof row.connected_at === 'string' ? row.connected_at : '',
  };
}

export class SupabaseGoogleStore implements GoogleStore {
  private readonly db: SupabaseClient;
  constructor(db: SupabaseClient) {
    this.db = db;
  }

  async status(ownerEmail: string): Promise<StoreResult<ConnectionStatus | null>> {
    const { data, error } = await this.db.from(GOOGLE_TABLE).select(STATUS_COLS).eq('owner_email', ownerEmail).maybeSingle();
    if (error) return failed(error);
    return { state: 'ok', value: data ? mapStatus(data as Record<string, unknown>) : null };
  }

  async tokenFor(ownerEmail: string): Promise<StoreResult<string | null>> {
    const { data, error } = await this.db.from(GOOGLE_TABLE).select('refresh_token_ciphertext').eq('owner_email', ownerEmail).maybeSingle();
    if (error) return failed(error);
    const value = data ? (data as Record<string, unknown>).refresh_token_ciphertext : null;
    return { state: 'ok', value: typeof value === 'string' ? value : null };
  }

  async save(row: ConnectionWrite): Promise<StoreResult<true>> {
    const { error } = await this.db.from(GOOGLE_TABLE).upsert({
      owner_email: row.ownerEmail,
      owner_user_id: row.ownerUserId,
      google_email: row.googleEmail,
      google_sub: row.googleSub,
      scopes: row.scopes,
      refresh_token_ciphertext: row.refreshTokenCiphertext,
      connected_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'owner_email' });
    if (error) return failed(error);
    return { state: 'ok', value: true };
  }

  async remove(ownerEmail: string): Promise<StoreResult<true>> {
    const { error } = await this.db.from(GOOGLE_TABLE).delete().eq('owner_email', ownerEmail);
    if (error) return failed(error);
    return { state: 'ok', value: true };
  }

  async touchUsed(ownerEmail: string): Promise<void> {
    try {
      await this.db.from(GOOGLE_TABLE).update({ last_used_at: new Date().toISOString() }).eq('owner_email', ownerEmail);
    } catch {
      // Best effort only.
    }
  }

  // Admins: who is connected, never what with. Through the status function.
  async team(): Promise<StoreResult<TeamConnectionRow[]>> {
    const { data, error } = await this.db.rpc('crm_google_connection_status');
    if (error) return failed(error);
    const rows = Array.isArray(data) ? data : [];
    return {
      state: 'ok',
      value: rows
        .map((row: Record<string, unknown>) => ({ ownerEmail: String(row.owner_email ?? ''), connected: row.connected === true, connectedAt: typeof row.connected_at === 'string' ? row.connected_at : null }))
        .filter((row) => row.ownerEmail),
    };
  }
}

export function getGoogleStore(): GoogleStore | null {
  const db = getSupabaseServerClient();
  return db ? new SupabaseGoogleStore(db) : null;
}
