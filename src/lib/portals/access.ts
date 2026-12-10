// Pure access resolution for the three portals. No I/O. The server wrapper in
// session.ts feeds it a verified session; tests feed it fixtures.
//
// Rules (Gary, Dec 3 2026):
// - admins (gary@, kevin@, ops@, thomas@) can open every portal, Marketing included.
// - purchasing users (ben@) open Purchasing only.
// - the marketing coordinator (allowlist, empty until named) opens Marketing only.
// - salespeople open Sales only and see only their own accounts.
// - email and password sign-in, no MFA.
// - purchasing costs are visible to every signed-in portal user.
// - Gmail and Calendar linking at sign-up, the crossover monitor and invite
//   email are design only in this phase and are not represented here.

import {
  BUILT_PORTALS,
  DEFAULT_PORTAL_CONFIG,
  PORTAL_BRAND,
  PORTAL_PATH,
  PORTALS,
  normalizeEmail,
  type Portal,
  type PortalConfig,
  type PortalRole,
} from './model';

// An existing crm_sales_memberships row (0122). Only CedarGrowth rows count.
export type SalesMembership = {
  brand: string;
  deskRole: string;
  revokedAt: string | null;
};

// A future employee_portal_grants row (not created in P1). When grants is
// undefined the allowlist alone is enough (P1 mode, nothing in the database).
// When grants is an array, an allowlisted person also needs an active row.
// A row for an address outside the allowlist is ignored: the allowlist is the
// ceiling.
export type PortalGrantRow = {
  portal: Portal;
  role?: PortalRole;
  revokedAt: string | null;
};

export type PortalIdentity = {
  email: string | null;
  // False or unknown means the address is not proven. An unproven address
  // never gains an allowlist-based portal, so someone cannot sign up as
  // thomas@ and walk in.
  emailConfirmed: boolean;
  userId: string | null;
  memberships: readonly SalesMembership[];
  grants?: readonly PortalGrantRow[];
};

export type PortalAccess = {
  email: string | null;
  userId: string | null;
  portals: Portal[];
  roles: PortalRole[];
  isAdmin: boolean;
};

export const NO_ACCESS: PortalAccess = { email: null, userId: null, portals: [], roles: [], isAdmin: false };

function listed(list: readonly string[], email: string): boolean {
  return list.some((item) => normalizeEmail(item) === email);
}

function hasActiveGrant(grants: readonly PortalGrantRow[], portal: Portal): boolean {
  return grants.some((grant) => grant.portal === portal && !grant.revokedAt);
}

function hasSalesGrantRole(grants: readonly PortalGrantRow[] | undefined, role: PortalRole): boolean {
  return !!grants && grants.some((grant) => grant.portal === 'sales' && grant.role === role && !grant.revokedAt);
}

export function resolvePortalAccess(identity: PortalIdentity, config: PortalConfig = DEFAULT_PORTAL_CONFIG): PortalAccess {
  const email = normalizeEmail(identity.email);
  const portals = new Set<Portal>();
  const roles = new Set<PortalRole>();
  const grants = identity.grants;

  if (email && identity.emailConfirmed) {
    if (listed(config.adminEmails, email) && (grants === undefined || hasActiveGrant(grants, 'admin'))) {
      for (const portal of PORTALS) portals.add(portal);
      roles.add('admin');
    }
    if (listed(config.purchasingEmails, email) && (grants === undefined || hasActiveGrant(grants, 'purchasing'))) {
      portals.add('purchasing');
      roles.add('purchasing');
    }
    // Marketing coordinator by allowlist. Confirmed address only. Opens
    // Marketing and nothing else.
    if (listed(config.marketingEmails ?? [], email) && (grants === undefined || hasActiveGrant(grants, 'marketing'))) {
      portals.add('marketing');
      roles.add('marketing');
    }
    // Sales manager by allowlist (Nick). Confirmed address only.
    if (listed(config.salesManagerEmails ?? [], email) && (grants === undefined || hasSalesGrantRole(grants, 'sales_manager') || hasActiveGrant(grants, 'sales'))) {
      portals.add('sales');
      roles.add('sales_manager');
    }
  }

  // Sales comes from an explicit CedarGrowth membership of a signed-in user,
  // which is the door that exists today. Bond rows and revoked rows never count.
  if (identity.userId) {
    const salesMember = identity.memberships.some(
      (row) => row.brand === PORTAL_BRAND && !row.revokedAt && (row.deskRole === 'salesperson' || row.deskRole === 'administrator'),
    );
    if (salesMember) {
      portals.add('sales');
      roles.add('salesperson');
    }
  }

  // sales_manager only comes from an explicit grant row and only widens a user
  // who is already in Sales. Nobody holds it in P1.
  if (portals.has('sales') && hasSalesGrantRole(grants, 'sales_manager')) {
    roles.add('sales_manager');
  }

  const ordered = PORTALS.filter((portal) => portals.has(portal));
  return {
    email,
    userId: identity.userId,
    portals: ordered,
    roles: Array.from(roles),
    isAdmin: roles.has('admin'),
  };
}

// Merge two resolved identities of the same person (KELVIN owner session plus
// a Supabase sales session). Portals and roles are unioned.
export function mergeAccess(a: PortalAccess, b: PortalAccess): PortalAccess {
  const portals = PORTALS.filter((portal) => a.portals.includes(portal) || b.portals.includes(portal));
  const roles = Array.from(new Set<PortalRole>([...a.roles, ...b.roles]));
  return {
    email: a.email ?? b.email,
    userId: a.userId ?? b.userId,
    portals,
    roles,
    isAdmin: a.isAdmin || b.isAdmin,
  };
}

export function canOpenPortal(access: PortalAccess, portal: Portal): boolean {
  return access.portals.includes(portal);
}

// Portals this person holds that exist as pages in this build.
export function builtPortals(access: PortalAccess): Portal[] {
  return access.portals.filter((portal) => BUILT_PORTALS.includes(portal));
}

// Per-role landing: the first built portal the person holds, in the order
// Admin, Sales, Purchasing, Marketing. All are built: admins land on /admin,
// salespeople and the sales manager on /sales, purchasing staff on
// /purchasing, the marketing coordinator on /marketing. Someone who holds only an unbuilt portal has no landing: the
// caller refuses, never guesses.
export function landingFor(access: PortalAccess): string | null {
  const open = builtPortals(access);
  for (const portal of ['admin', 'sales', 'purchasing', 'marketing'] as const) {
    if (open.includes(portal)) return PORTAL_PATH[portal];
  }
  return null;
}

// Marketing portal: the coordinator and admins. Nick, reps and Purchasing never.
export function canUseMarketing(access: PortalAccess): boolean {
  return canOpenPortal(access, 'marketing');
}

// Purchasing costs are visible to every signed-in portal user (Gary, decision 8).
export function canViewPurchasingCosts(access: PortalAccess): boolean {
  return access.portals.length > 0;
}

// Sales manager sets targets individually per rep. Admin may as well.
export function canSetTargets(access: PortalAccess): boolean {
  return access.roles.includes('admin') || access.roles.includes('sales_manager');
}

// A salesperson sees only their own accounts. Admins and the sales manager see
// every CedarGrowth account. Purchasing sees no accounts.
export type AccountScope = 'all' | 'own' | 'none';

export function accountScopeFor(access: PortalAccess): AccountScope {
  if (access.roles.includes('admin') || access.roles.includes('sales_manager')) return 'all';
  if (access.roles.includes('salesperson')) return 'own';
  return 'none';
}

// Where the sign-in route should send someone. An explicit portal-local path
// the person can open is kept. The legacy default (the CRM desk) is replaced by
// the role landing when the portals flag is on, so a purchasing user does not
// land on a page they cannot open.
export function postSignInPath(access: PortalAccess, requested: string, legacyDefault: string): string {
  const landing = landingFor(access);
  if (!landing) return requested;
  // Someone without Sales or Admin cannot open the CRM desk, so any CRM path
  // is replaced by their landing.
  if (!access.portals.includes('sales') && !access.portals.includes('admin')) return landing;
  if (requested === legacyDefault) return landing;
  return requested;
}
