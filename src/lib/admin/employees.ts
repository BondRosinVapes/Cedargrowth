// Employees tab: a roster built from data that already exists, namely the
// portal allowlists in code and CedarGrowth rows in crm_sales_memberships.
// Shows name, email, role and portal access only. No passwords, tokens, auth
// metadata beyond the address and display name, or anything Bond.
// Gary has not said what else the tab should show, so it shows nothing else.

import type { SupabaseClient } from '@supabase/supabase-js';
import { resolvePortalAccess } from '@/lib/portals/access';
import { ADMIN_EMAILS, BUILT_PORTALS, PORTAL_BRAND, PORTAL_LABEL, PURCHASING_EMAILS, SALES_MANAGER_EMAILS, normalizeEmail, type Portal } from '@/lib/portals/model';
import type { SalesCtx, SalesResult } from '@/lib/sales/handlers';

export type RosterMembership = { authUserId: string; brand: string; deskRole: string; revokedAt: string | null };
export type RosterUser = { email: string | null; name: string | null };

export interface RosterSource {
  listMemberships(): Promise<RosterMembership[] | null>; // null: could not be read
  userFor(authUserId: string): Promise<RosterUser | null>;
}

export type Employee = {
  name: string | null;
  email: string | null;
  roles: string[];
  portals: { portal: Portal; label: string; built: boolean }[];
  source: ('allowlist' | 'membership')[];
};

const ROLE_LABEL: Record<string, string> = { admin: 'Admin', sales_manager: 'Sales manager', salesperson: 'Salesperson', purchasing: 'Purchasing', administrator: 'CRM administrator' };

export async function buildRoster(source: RosterSource): Promise<{ employees: Employee[]; membershipsRead: boolean }> {
  const byKey = new Map<string, { email: string | null; name: string | null; userId: string | null; deskRoles: Set<string>; source: Set<'allowlist' | 'membership'> }>();
  const entry = (key: string, email: string | null, userId: string | null) => {
    if (!byKey.has(key)) byKey.set(key, { email, name: null, userId, deskRoles: new Set(), source: new Set() });
    return byKey.get(key)!;
  };
  for (const email of [...ADMIN_EMAILS, ...SALES_MANAGER_EMAILS, ...PURCHASING_EMAILS]) {
    const e = normalizeEmail(email);
    if (e) entry(e, e, null).source.add('allowlist');
  }
  const rows = await source.listMemberships();
  const memberships = (rows ?? []).filter((row) => row.brand === PORTAL_BRAND && !row.revokedAt);
  for (const row of memberships) {
    const user = await source.userFor(row.authUserId).catch(() => null);
    const email = normalizeEmail(user?.email ?? null);
    const e = entry(email ?? `user:${row.authUserId}`, email, row.authUserId);
    e.userId = row.authUserId;
    e.name = e.name ?? (user?.name?.trim() || null);
    e.deskRoles.add(row.deskRole);
    e.source.add('membership');
  }
  const employees: Employee[] = [...byKey.values()].map((e) => {
    const access = resolvePortalAccess({
      email: e.email,
      // The roster describes what the address is entitled to. Sign-in still
      // requires a confirmed address.
      emailConfirmed: true,
      userId: e.userId,
      memberships: [...e.deskRoles].map((deskRole) => ({ brand: PORTAL_BRAND, deskRole, revokedAt: null })),
    });
    const roles = access.roles.map((r) => ROLE_LABEL[r] ?? r);
    if (e.deskRoles.has('administrator')) roles.push(ROLE_LABEL.administrator);
    return {
      name: e.name,
      email: e.email,
      roles: [...new Set(roles)],
      portals: access.portals.map((portal) => ({ portal, label: PORTAL_LABEL[portal], built: BUILT_PORTALS.includes(portal) })),
      source: [...e.source],
    };
  });
  employees.sort((a, b) => (a.email ?? '~').localeCompare(b.email ?? '~'));
  return { employees, membershipsRead: rows !== null };
}

export function supabaseRosterSource(client: SupabaseClient | null): RosterSource {
  return {
    async listMemberships() {
      if (!client) return null;
      const { data, error } = await client.from('crm_sales_memberships').select('auth_user_id, brand, desk_role, revoked_at').eq('brand', PORTAL_BRAND);
      if (error || !Array.isArray(data)) return null;
      return data.map((row) => ({ authUserId: String(row.auth_user_id), brand: String(row.brand), deskRole: String(row.desk_role), revokedAt: row.revoked_at ? String(row.revoked_at) : null }));
    },
    async userFor(authUserId: string) {
      if (!client) return null;
      // Server-side admin read of one user: address and display name only.
      const { data, error } = await client.auth.admin.getUserById(authUserId);
      if (error || !data?.user) return null;
      const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
      const name = typeof meta.full_name === 'string' ? meta.full_name : typeof meta.name === 'string' ? meta.name : null;
      return { email: data.user.email ?? null, name };
    },
  };
}

export async function handleEmployees(ctx: SalesCtx & { roster: RosterSource }): Promise<SalesResult> {
  if (!ctx.enabled || !ctx.access.isAdmin) return { status: 404, body: { ok: false, reason: 'Not found' } };
  if (!normalizeEmail(ctx.access.email ?? ctx.identity.email)) return { status: 403, body: { ok: false, reason: 'Your sign-in has no confirmed address.' } };
  const { employees, membershipsRead } = await buildRoster(ctx.roster);
  return {
    status: 200,
    body: {
      ok: true,
      employees,
      membershipsRead,
      note: membershipsRead ? 'Allowlisted staff and CedarGrowth desk memberships. Name, email, role and portal access only.' : 'CRM memberships could not be read; showing allowlisted staff only.',
    },
  };
}
