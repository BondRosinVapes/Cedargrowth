// Employees tab: a roster built from data that already exists, namely the
// portal allowlists in code and CedarGrowth rows in crm_sales_memberships.
// Shows name, email, role, portal access, status (active/revoked), last
// sign-in and the number of CedarGrowth accounts assigned. No passwords,
// tokens, auth metadata beyond address, display name and last sign-in time,
// no genomics or training detail, and nothing Bond.

import type { SupabaseClient } from '@supabase/supabase-js';
import { resolvePortalAccess } from '@/lib/portals/access';
import { denyUnlessAdmin } from '@/lib/portals/adminOnly';
import { ADMIN_EMAILS, BUILT_PORTALS, MARKETING_COORDINATOR_EMAILS, PORTAL_BRAND, PORTAL_LABEL, PORTALS, PURCHASING_EMAILS, SALES_MANAGER_EMAILS, isPortal, normalizeEmail, type Portal } from '@/lib/portals/model';
import type { SalesCtx, SalesResult } from '@/lib/sales/handlers';

export type RosterMembership = { authUserId: string; brand: string; deskRole: string; revokedAt: string | null };
export type RosterUser = { email: string | null; name: string | null; lastSignInAt?: string | null };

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
  status: 'active' | 'revoked';
  lastSignInAt: string | null; // null: not recorded (allowlist-only or never signed in)
  accounts: number | null; // CedarGrowth accounts assigned; null when accounts could not be read
};

const ROLE_LABEL: Record<string, string> = { admin: 'Admin', sales_manager: 'Sales manager', salesperson: 'Salesperson', purchasing: 'Purchasing', marketing: 'Marketing coordinator', administrator: 'CRM administrator' };

export async function buildRoster(source: RosterSource, accountCounts: Map<string, number> | null = null): Promise<{ employees: Employee[]; membershipsRead: boolean }> {
  const byKey = new Map<string, { email: string | null; name: string | null; userId: string | null; deskRoles: Set<string>; revokedRoles: Set<string>; lastSignInAt: string | null; allowlisted: boolean; source: Set<'allowlist' | 'membership'> }>();
  const entry = (key: string, email: string | null, userId: string | null) => {
    if (!byKey.has(key)) byKey.set(key, { email, name: null, userId, deskRoles: new Set(), revokedRoles: new Set(), lastSignInAt: null, allowlisted: false, source: new Set() });
    return byKey.get(key)!;
  };
  for (const email of [...ADMIN_EMAILS, ...SALES_MANAGER_EMAILS, ...PURCHASING_EMAILS, ...MARKETING_COORDINATOR_EMAILS]) {
    const e = normalizeEmail(email);
    if (e) { const row = entry(e, e, null); row.source.add('allowlist'); row.allowlisted = true; }
  }
  const rows = await source.listMemberships();
  const memberships = (rows ?? []).filter((row) => row.brand === PORTAL_BRAND);
  const users = new Map<string, RosterUser | null>();
  for (const row of memberships) {
    if (!users.has(row.authUserId)) users.set(row.authUserId, await source.userFor(row.authUserId).catch(() => null));
    const user = users.get(row.authUserId) ?? null;
    const email = normalizeEmail(user?.email ?? null);
    const e = entry(email ?? `user:${row.authUserId}`, email, row.authUserId);
    e.userId = row.authUserId;
    e.name = e.name ?? (user?.name?.trim() || null);
    e.lastSignInAt = e.lastSignInAt ?? (typeof user?.lastSignInAt === 'string' && user.lastSignInAt ? user.lastSignInAt : null);
    if (row.revokedAt) e.revokedRoles.add(row.deskRole);
    else e.deskRoles.add(row.deskRole);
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
    // Active wins: anyone allowlisted or holding any live membership is active.
    const active = e.allowlisted || e.deskRoles.size > 0;
    if (!active) for (const r of e.revokedRoles) roles.push(`${ROLE_LABEL[r] ?? r} (revoked)`);
    return {
      name: e.name,
      email: e.email,
      roles: [...new Set(roles)],
      portals: access.portals.map((portal) => ({ portal, label: PORTAL_LABEL[portal], built: BUILT_PORTALS.includes(portal) })),
      source: [...e.source],
      status: active ? 'active' : 'revoked',
      lastSignInAt: e.lastSignInAt,
      accounts: accountCounts ? (e.email ? accountCounts.get(e.email) ?? 0 : 0) : null,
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
      // Server-side admin read of one user: address, display name and last
      // sign-in time only. Nothing else from auth is kept.
      const { data, error } = await client.auth.admin.getUserById(authUserId);
      if (error || !data?.user) return null;
      const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
      const name = typeof meta.full_name === 'string' ? meta.full_name : typeof meta.name === 'string' ? meta.name : null;
      const last = data.user.last_sign_in_at;
      return { email: data.user.email ?? null, name, lastSignInAt: typeof last === 'string' && last ? last : null };
    },
  };
}

export function employeesForPortal(employees: readonly Employee[], portal: Portal): Employee[] {
  return employees.filter((row) => row.status === 'active' && row.portals.some((item) => item.portal === portal));
}

export async function handleEmployees(ctx: SalesCtx & { roster: RosterSource }): Promise<SalesResult> {
  const denied = denyUnlessAdmin(ctx.enabled, ctx.access);
  if (denied) return denied;
  if (!normalizeEmail(ctx.access.email ?? ctx.identity.email)) return { status: 403, body: { ok: false, reason: 'Your sign-in has no confirmed address.' } };
  const requested = new URL(ctx.request.url).searchParams.get('portal');
  if (requested && !isPortal(requested)) return { status: 400, body: { ok: false, reason: 'That portal is not one of the four.' } };
  let counts: Map<string, number> | null = null;
  const accounts = await Promise.resolve().then(() => ctx.store.listAccounts()).catch(() => ({ state: 'unavailable' as const }));
  if (accounts.state === 'ok') {
    counts = new Map();
    for (const a of accounts.value) {
      const rep = normalizeEmail(a.assignedRep);
      if (rep) counts.set(rep, (counts.get(rep) ?? 0) + 1);
    }
  }
  const built = await buildRoster(ctx.roster, counts);
  const employees = requested && isPortal(requested) ? employeesForPortal(built.employees, requested) : built.employees;
  const byPortal = Object.fromEntries(PORTALS.map((portal) => [portal, employeesForPortal(built.employees, portal).length]));
  return {
    status: 200,
    body: {
      ok: true,
      employees,
      portal: requested && isPortal(requested) ? requested : 'all',
      byPortal,
      membershipsRead: built.membershipsRead,
      accountsRead: counts !== null,
      note: `${built.membershipsRead ? 'Allowlisted staff and CedarGrowth desk memberships, including revoked ones.' : 'CRM memberships could not be read; showing allowlisted staff only.'}${MARKETING_COORDINATOR_EMAILS.length === 0 ? ' Marketing has no named coordinator yet, so only admins open that portal.' : ''}${counts === null ? ' Account counts could not be read.' : ''} No sign-in credentials, genomics or training detail.`,
    },
  };
}
