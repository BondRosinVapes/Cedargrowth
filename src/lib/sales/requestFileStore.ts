// Server-only store for request attachments (0163). Uses the server secret
// client because crm_portal_request_files is granted to service_role only;
// the route checks who may upload or download before calling it.

import { getSupabaseServerClient } from '@/lib/supabase';
import type { RequestFileStore } from './requestFiles';

type DbError = { code?: string; message?: string } | null;

function missing(error: DbError): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const message = (error.message ?? '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || (message.includes('crm_portal_request_files') && (message.includes('does not exist') || message.includes('schema cache')));
}

// PostgREST sends bytea as a "\x..." hex string.
function fromBytea(value: unknown): Buffer {
  if (typeof value === 'string' && value.startsWith('\\x')) return Buffer.from(value.slice(2), 'hex');
  return Buffer.alloc(0);
}

export function requestFileStore(): RequestFileStore {
  const client = getSupabaseServerClient();
  if (!client) {
    return {
      requestOwner: async () => ({ state: 'absent' }),
      countFor: async () => null,
      insert: async () => ({ state: 'absent' }),
      read: async () => ({ state: 'absent' }),
    };
  }
  return {
    async requestOwner(requestId) {
      const { data, error } = await client.from('crm_portal_requests').select('created_by_email, kind').eq('id', requestId).maybeSingle();
      if (error) return { state: 'failed' };
      const kind = data?.kind === 'upgrade' || data?.kind === 'search' ? data.kind : null;
      return { state: 'ok', email: data && typeof data.created_by_email === 'string' ? data.created_by_email : null, kind };
    },
    async countFor(requestId) {
      const { count, error } = await client.from('crm_portal_request_files').select('id', { count: 'exact', head: true }).eq('request_id', requestId);
      return error ? null : count ?? 0;
    },
    async insert(row) {
      const { data, error } = await client
        .from('crm_portal_request_files')
        .insert({
          request_id: row.requestId,
          name: row.name,
          mime: row.mime,
          size_bytes: row.data.length,
          data: `\\x${row.data.toString('hex')}`,
          uploaded_by_email: row.email,
        })
        .select('id')
        .single();
      if (!error && data && typeof data.id === 'string') return { state: 'ok', id: data.id };
      return { state: missing(error) ? 'absent' : 'failed' };
    },
    async listFor(requestIds) {
      if (!requestIds.length) return [];
      const { data, error } = await client.from('crm_portal_request_files').select('id, request_id, name, size_bytes').in('request_id', requestIds).order('created_at');
      if (error || !data) return [];
      return data.map((row) => ({ id: String(row.id), requestId: String(row.request_id), name: String(row.name), sizeBytes: Number(row.size_bytes) }));
    },
    async read(id) {
      const { data, error } = await client
        .from('crm_portal_request_files')
        .select('id, request_id, name, mime, size_bytes, uploaded_by_email, created_at, data')
        .eq('id', id)
        .maybeSingle();
      if (error) return { state: missing(error) ? 'absent' : 'failed' };
      if (!data) return { state: 'missing' };
      return {
        state: 'ok',
        file: {
          id: String(data.id),
          requestId: String(data.request_id),
          name: String(data.name),
          mime: data.mime ? String(data.mime) : null,
          sizeBytes: Number(data.size_bytes),
          uploadedByEmail: String(data.uploaded_by_email),
          createdAt: String(data.created_at),
          data: fromBytea(data.data),
        },
      };
    },
  };
}
