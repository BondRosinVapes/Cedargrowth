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

export function portalRequestStore(token: string | undefined): RequestStore {
  const client = clientFor(token);
  if (!client) return absentStore();
  return {
    async insert(row: PortalRequestInput) {
      const { error } = await client.from('crm_portal_requests').insert({
        kind: row.kind,
        area: row.area,
        title: row.title,
        body: row.description,
        created_by_email: row.email,
        status: 'new',
      });
      if (!error) return 'ok';
      if (requestsTableMissing(error)) return 'absent';
      return 'failed';
    },
    async insertWithId(row: PortalRequestInput) {
      const { data, error } = await client
        .from('crm_portal_requests')
        .insert({
          kind: row.kind,
          area: row.area,
          title: row.title,
          body: row.description,
          created_by_email: row.email,
          status: 'new',
        })
        .select('id')
        .single();
      if (!error && data && typeof data.id === 'string') return { state: 'ok' as const, id: data.id };
      if (error && requestsTableMissing(error)) return { state: 'absent' as const };
      return { state: 'failed' as const };
    },
    async list() {
      const { data, error } = await client
        .from('crm_portal_requests')
        .select('id, created_at, created_by_email, kind, area, title, body, status')
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) return { state: requestsTableMissing(error) ? 'absent' : 'failed' };
      const rows: StoredRequest[] = (data ?? []).map((row) => ({
        id: String(row.id),
        kind: row.kind === 'search' ? 'search' : 'upgrade',
        title: String(row.title ?? ''),
        description: String(row.body ?? ''),
        area: row.area ? String(row.area) : null,
        email: String(row.created_by_email ?? ''),
        createdAt: String(row.created_at ?? ''),
        status: String(row.status ?? 'new'),
        createdByEmail: String(row.created_by_email ?? ''),
      }));
      return { state: 'ok', rows };
    },
  };
}
