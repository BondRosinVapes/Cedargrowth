// Supabase wiring for portal invites. The service client already used by the
// server sets the Auth password (GoTrue stores its own hash) and calls the
// 0162 functions, which store only our scrypt hash. The plaintext is never
// logged. No role row is written.

import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServerClient } from '@/lib/supabase';
import { isMissingSchema } from '@/lib/crm/engine';
import { allowlistEntitled, defaultInviteMail, membershipEntitled, type InviteOps } from './invite';
import { inviteMailConfigured } from './inviteMail';
export { SITE_OWNER_EMAIL, isSiteOwner } from './siteOwner';
import type { StoredTempPassword } from './tempPassword';

const ABSENT_CODES = new Set(['42P01', 'PGRST202', 'PGRST205']);

type Row = { userId?: unknown; email?: unknown; passwordHash?: unknown; expiresAt?: unknown };

function absent(error: { code?: string } | null): boolean {
  return isMissingSchema(error) || (!!error?.code && ABSENT_CODES.has(error.code));
}

function asRow(value: unknown): StoredTempPassword | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Row;
  if (typeof row.userId !== 'string' || typeof row.email !== 'string' || typeof row.passwordHash !== 'string' || typeof row.expiresAt !== 'string') return null;
  return { userId: row.userId, email: row.email, passwordHash: row.passwordHash, expiresAt: row.expiresAt };
}

export type TempRead = { state: 'ok'; row: StoredTempPassword | null } | { state: 'absent' } | { state: 'error' };

export async function readTempPassword(userId: string, client: SupabaseClient | null = getSupabaseServerClient()): Promise<TempRead> {
  if (!client) return { state: 'absent' };
  const { data, error } = await client.rpc('crm_portal_temp_get', { p_user_id: userId });
  if (error) return absent(error) ? { state: 'absent' } : { state: 'error' };
  return { state: 'ok', row: asRow(data) };
}

export async function readMustChangePassword(userId: string, client: SupabaseClient | null = getSupabaseServerClient()): Promise<boolean> {
  try {
    const read = await readTempPassword(userId, client);
    // A missing table is "no temporary password", same as before. A database
    // error or a thrown client is not proof that the password was changed, so
    // the gate stays shut until the read succeeds.
    if (read.state === 'error') return true;
    if (read.state !== 'ok') return false;
    return !!read.row;
  } catch {
    return true;
  }
}

export function buildInviteOps(client: SupabaseClient | null = getSupabaseServerClient()): InviteOps | null {
  if (!client) return null;
  return {
    mailConfigured: () => inviteMailConfigured(),
    async entitled(email) {
      if (allowlistEntitled(email)) return true;
      const user = await this.findUser(email);
      if (!user) return false;
      const { data, error } = await client.from('crm_sales_memberships').select('brand, desk_role, revoked_at').eq('auth_user_id', user.id);
      if (error || !Array.isArray(data)) return false;
      return membershipEntitled(
        email,
        user.id,
        data.map((row) => ({
          brand: String(row.brand ?? ''),
          deskRole: String(row.desk_role ?? ''),
          revokedAt: row.revoked_at ? String(row.revoked_at) : null,
        })),
      );
    },
    async findUser(email) {
      const { data, error } = await client.rpc('crm_portal_auth_user_id', { p_email: email });
      if (error || typeof data !== 'string' || data.length === 0) return null;
      return { id: data };
    },
    async createUser(email, password) {
      try {
        const { data, error } = await client.auth.admin.createUser({ email, password, email_confirm: true });
        if (error || !data.user?.id) return null;
        return { id: data.user.id };
      } catch {
        return null;
      }
    },
    async setPassword(userId, password) {
      try {
        const { error } = await client.auth.admin.updateUserById(userId, { password, email_confirm: true });
        return !error;
      } catch {
        return false;
      }
    },
    async deleteUser(userId) {
      try {
        await client.auth.admin.deleteUser(userId);
      } catch {
        // Caller reports a generic failure. Nothing about the password is logged.
      }
    },
    async getByUserId(userId) {
      const read = await readTempPassword(userId, client);
      return read.state === 'ok' ? read.row : null;
    },
    async put(row) {
      const { error } = await client.rpc('crm_portal_temp_put', {
        p_user_id: row.userId,
        p_email: row.email,
        p_hash: row.passwordHash,
        p_expires_at: row.expiresAt,
      });
      return !error;
    },
    async clear(userId) {
      const { error } = await client.rpc('crm_portal_temp_clear', { p_user_id: userId });
      return !error;
    },
    send: (input) => defaultInviteMail(input),
    now: () => new Date(),
  };
}
