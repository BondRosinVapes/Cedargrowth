// Best-effort writer for crm_portal_requests. A missing table, a missing
// session token, or a missing Supabase env is 'absent': the caller still
// sends the webhook. No request body is logged.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { PortalRequestInput, RequestStore, StoredRequest } from './portalRequests';

type DbError = { code?: string; message?: string } | null;

export function requestsTableMissing(error: DbError): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const message = (error.message ?? '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || (message.includes('crm_portal_requests') && (message.includes('does not exist') || message.includes('schema cache') || message.includes('could not find')));
}

function clientFor(token: string | undefined): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !token) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

function absentStore(): RequestStore {
  return {
    insert: async () => 'absent',
    list: async () => ({ state: 'absent' }),
  };
}

// Until 0165 is applied the table has no portal column. Then the insert is
// retried without it, and RLS still decides who may insert.
export function portalColumnMissing(error: DbError): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const message = (error.message ?? '').toLowerCase();
  return (code === '42703' || code === 'PGRST204') && message.includes('portal');
}

function rowFor(row: PortalRequestInput, withPortal: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {
    kind: row.kind,
    area: row.area,
    title: row.title,
    body: row.description,
    created_by_email: row.email,
    status: 'new',
  };
  if (withPortal && row.portal) out.portal = row.portal;
  return out;
}

function asPortal(value: unknown): StoredRequest['portal'] {
  return value === 'sales' || value === 'purchasing' || value === 'marketing' || value === 'admin' ? value : null;
}

export function portalRequestStore(token: string | undefined): RequestStore {
  const client = clientFor(token);
  if (!client) return absentStore();
  async function insertOne(row: PortalRequestInput): Promise<{ state: 'ok'; id: string | null } | { state: 'absent' | 'failed' }> {
    for (const withPortal of row.portal ? [true, false] : [false]) {
      const { data, error } = await client!.from('crm_portal_requests').insert(rowFor(row, withPortal)).select('id').single();
      if (!error) return { state: 'ok', id: data && typeof data.id === 'string' ? data.id : null };
      if (withPortal && portalColumnMissing(error)) continue;
      if (requestsTableMissing(error)) return { state: 'absent' };
      return { state: 'failed' };
    }
    return { state: 'failed' };
  }
  return {
    async insert(row: PortalRequestInput) {
      const res = await insertOne(row);
      return res.state;
    },
    async insertWithId(row: PortalRequestInput) {
      const res = await insertOne(row);
      if (res.state === 'ok' && res.id) return { state: 'ok' as const, id: res.id };
      return { state: res.state === 'absent' ? ('absent' as const) : ('failed' as const) };
    },
    async list() {
      const base = 'id, created_at, created_by_email, kind, area, title, body, status';
      let { data, error } = await client
        .from('crm_portal_requests')
        .select(`${base}, portal`)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error && portalColumnMissing(error)) {
        ({ data, error } = await client
          .from('crm_portal_requests')
          .select(base)
          .order('created_at', { ascending: false })
          .limit(50) as unknown as { data: typeof data; error: typeof error });
      }
      if (error) return { state: requestsTableMissing(error) ? 'absent' : 'failed' };
      const rows: StoredRequest[] = ((data ?? []) as Record<string, unknown>[]).map((row) => ({
        id: String(row.id),
        kind: row.kind === 'search' ? 'search' : 'upgrade',
        title: String(row.title ?? ''),
        description: String(row.body ?? ''),
        area: row.area ? String(row.area) : null,
        portal: asPortal(row.portal),
        email: String(row.created_by_email ?? ''),
        createdAt: String(row.created_at ?? ''),
        status: String(row.status ?? 'new'),
        createdByEmail: String(row.created_by_email ?? ''),
      }));
      return { state: 'ok', rows };
    },
  };
}
