// Purchasing storage: the crm_purchasing_* functions from migration 0152.
// Until 0152 is applied every call reports 'absent' and the screen says so.

import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServerClient } from '@/lib/supabase';
import { inquiryFromRow, type Inquiry, type InquiryWrite } from './model';

export type PurchasingResult<T> = { state: 'ok'; value: T } | { state: 'absent' } | { state: 'missing' } | { state: 'rejected' } | { state: 'unavailable' };

export interface PurchasingStore {
  list(): Promise<PurchasingResult<Inquiry[]>>;
  get(id: string): Promise<PurchasingResult<Inquiry>>;
  create(input: InquiryWrite, actor: string): Promise<PurchasingResult<Inquiry>>;
  update(id: string, patch: InquiryWrite, actor: string): Promise<PurchasingResult<Inquiry>>;
}

type DbError = { code?: string; message?: string } | null;

function failure<T>(error: DbError): PurchasingResult<T> {
  const code = error?.code ?? '';
  const message = error?.message ?? '';
  // Undefined function or table: 0152 is not applied yet.
  if (code === '42883' || code === '42P01' || code === 'PGRST202' || /does not exist|Could not find the function/i.test(message)) return { state: 'absent' };
  // Check or not-null violation: the row was refused by the table rules.
  if (code === '23514' || code === '23502' || code === '22P02' || code === '22003') return { state: 'rejected' };
  return { state: 'unavailable' };
}

export class SupabasePurchasingStore implements PurchasingStore {
  private client: SupabaseClient;
  constructor(client: SupabaseClient) {
    this.client = client;
  }
  async list(): Promise<PurchasingResult<Inquiry[]>> {
    const { data, error } = await this.client.rpc('crm_purchasing_list');
    if (error) return failure(error);
    const rows = Array.isArray(data) ? data : [];
    return { state: 'ok', value: rows.map((row) => inquiryFromRow(row as Record<string, unknown>)).filter((row): row is Inquiry => row !== null) };
  }
  async get(id: string): Promise<PurchasingResult<Inquiry>> {
    const { data, error } = await this.client.rpc('crm_purchasing_get', { p_id: id });
    if (error) return failure(error);
    const row = data ? inquiryFromRow(data as Record<string, unknown>) : null;
    return row ? { state: 'ok', value: row } : { state: 'missing' };
  }
  async create(input: InquiryWrite, actor: string): Promise<PurchasingResult<Inquiry>> {
    const { data, error } = await this.client.rpc('crm_purchasing_create', { p_row: input, p_actor: actor });
    if (error) return failure(error);
    const row = data ? inquiryFromRow(data as Record<string, unknown>) : null;
    return row ? { state: 'ok', value: row } : { state: 'unavailable' };
  }
  async update(id: string, patch: InquiryWrite, actor: string): Promise<PurchasingResult<Inquiry>> {
    const { data, error } = await this.client.rpc('crm_purchasing_update', { p_id: id, p_patch: patch, p_actor: actor });
    if (error) return failure(error);
    const row = data ? inquiryFromRow(data as Record<string, unknown>) : null;
    return row ? { state: 'ok', value: row } : { state: 'missing' };
  }
}

const ABSENT: PurchasingStore = {
  list: async () => ({ state: 'absent' }),
  get: async () => ({ state: 'absent' }),
  create: async () => ({ state: 'absent' }),
  update: async () => ({ state: 'absent' }),
};

export function getPurchasingStore(): PurchasingStore {
  const client = getSupabaseServerClient();
  return client ? new SupabasePurchasingStore(client) : ABSENT;
}
