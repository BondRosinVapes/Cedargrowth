// Three-portal role model. Pure data and types, no I/O, edge safe (the
// middleware imports isPortalPath from here). Nothing in this file grants
// access by itself: access.ts decides, and the feature flag in flags.ts gates
// every portal route. CedarGrowth only. Bond has no portal, no row and no UI.

export const PORTALS = ['sales', 'purchasing', 'admin'] as const;
export type Portal = (typeof PORTALS)[number];

// salesperson: Sales portal, own accounts only.
// sales_manager: Sales portal, all CedarGrowth accounts, sets per-rep targets.
//   Nobody is assigned this role yet (Gary has not named the person). It exists
//   so targets can be modeled without a rewrite later.
// purchasing: Purchasing portal only.
// admin: all three portals.
export const PORTAL_ROLES = ['admin', 'sales_manager', 'salesperson', 'purchasing'] as const;
export type PortalRole = (typeof PORTAL_ROLES)[number];

export const PORTAL_BRAND = 'cedargrowth' as const;

// Portals that exist as pages in this build. Sales is built. Admin has one
// page (market data, priority ranking, crossover alerts and data imports;
// Gary, Dec 3 2026: market data and priority ranking on both Sales and Admin).
// Purchasing is in the role model only: no page, no screens, no data.
export const BUILT_PORTALS: readonly Portal[] = ['sales', 'admin'];

export const PORTAL_PATH: Record<Portal, string> = {
  sales: '/sales',
  purchasing: '/purchasing',
  admin: '/admin',
};

export const PORTAL_LABEL: Record<Portal, string> = {
  sales: 'Sales',
  purchasing: 'Purchasing',
  admin: 'Admin',
};

// Email allowlists. These are the ceiling: an address that is not listed here
// can never hold the portal, whatever a database row says. Changing a list is a
// reviewed code change. Compared after trim and lowercase, exact match only
// (no plus addressing, no domain wildcard).
export const ADMIN_EMAILS: readonly string[] = [
  'gary@cedargrowthco.com',
  'kevin@cedargrowthco.com',
  'ops@cedargrowthco.com',
];

// The QC and logistics manager is added here when hired.
export const PURCHASING_EMAILS: readonly string[] = [
  'thomas@cedargrowthco.com',
  'ben@cedargrowthco.com',
];

// Sales manager (Gary, Dec 3 2026: Nick is the sales manager; he sets rep
// targets and Wave/priority). Sales portal, every CedarGrowth account. Not an
// admin. Until a grants table exists this allowlist is the source.
export const SALES_MANAGER_EMAILS: readonly string[] = [
  'nick@cedargrowthco.com',
];

export type PortalConfig = {
  adminEmails: readonly string[];
  purchasingEmails: readonly string[];
  salesManagerEmails?: readonly string[];
};

export const DEFAULT_PORTAL_CONFIG: PortalConfig = {
  adminEmails: ADMIN_EMAILS,
  purchasingEmails: PURCHASING_EMAILS,
  salesManagerEmails: SALES_MANAGER_EMAILS,
};

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length < 3 || email.length > 200 || !/^[^\s@]+@[^\s@]+$/.test(email)) return null;
  return email;
}

// Portal route detection for the middleware (cache headers only). It never
// authorizes. /sales/signin and /sales/field are existing routes and are not
// portal pages. /admin/crm and /admin/kelvin keep their own gates. The Sales
// home and the Admin home are the portal pages in this build.
export function isPortalPath(pathname: string): boolean {
  return pathname === '/sales' || pathname === '/admin';
}

export function isBuiltPortal(portal: Portal): boolean {
  return BUILT_PORTALS.includes(portal);
}

export function isPortal(value: unknown): value is Portal {
  return typeof value === 'string' && (PORTALS as readonly string[]).indexOf(value) >= 0;
}
