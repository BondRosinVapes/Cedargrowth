// Three-portal role model. Pure data and types, no I/O, edge safe (the
// middleware imports isPortalPath from here). Nothing in this file grants
// access by itself: access.ts decides, and the feature flag in flags.ts gates
// every portal route. CedarGrowth only. Bond has no portal, no row and no UI.

export const PORTALS = ['sales', 'purchasing', 'admin', 'marketing'] as const;
export type Portal = (typeof PORTALS)[number];

// salesperson: Sales portal, own accounts only.
// sales_manager: Sales portal, all CedarGrowth accounts, sets per-rep targets.
//   Nobody is assigned this role yet (Gary has not named the person). It exists
//   so targets can be modeled without a rewrite later.
// purchasing: Purchasing portal only.
// marketing: Marketing portal only (the marketing coordinator).
// admin: all four portals.
export const PORTAL_ROLES = ['admin', 'sales_manager', 'salesperson', 'purchasing', 'marketing'] as const;
export type PortalRole = (typeof PORTAL_ROLES)[number];

export const PORTAL_BRAND = 'cedargrowth' as const;

// Portals that exist as pages in this build. Sales and Admin are built.
// Purchasing is a shell (Gary, Dec 3 2026): category list and supplier
// inquiries only; no orders, no Canix.
// Marketing slice M1 (Gary, Dec 3 2026): shell, home and target search over
// existing CRM data; no events or schedule yet.
export const BUILT_PORTALS: readonly Portal[] = ['sales', 'purchasing', 'admin', 'marketing'];

export const PORTAL_PATH: Record<Portal, string> = {
  sales: '/sales',
  purchasing: '/purchasing',
  admin: '/admin',
  marketing: '/marketing',
};

export const PORTAL_LABEL: Record<Portal, string> = {
  sales: 'Sales',
  purchasing: 'Purchasing',
  admin: 'Admin',
  marketing: 'Marketing',
};

// Email allowlists. These are the ceiling: an address that is not listed here
// can never hold the portal, whatever a database row says. Changing a list is a
// reviewed code change. Compared after trim and lowercase, exact match only
// (no plus addressing, no domain wildcard).
export const ADMIN_EMAILS: readonly string[] = [
  'gary@cedargrowthco.com',
  'kevin@cedargrowthco.com',
  'ops@cedargrowthco.com',
  'thomas@cedargrowthco.com',
];

// The QC and logistics manager is added here when hired.
export const PURCHASING_EMAILS: readonly string[] = [
  'ben@cedargrowthco.com',
];

// Sales manager (Gary, Dec 3 2026: Nick is the sales manager; he sets rep
// targets and Wave/priority). Sales portal, every CedarGrowth account. Not an
// admin. Until a grants table exists this allowlist is the source.
export const SALES_MANAGER_EMAILS: readonly string[] = [
  'nick@cedargrowthco.com',
];

// Search Requests and CRM Upgrade Requests. CRM Questions stays open to every
// signed-in Sales user. Admins plus the sales manager. Case-insensitive via
// normalizeEmail. The 0160 insert policy repeats this list.
export const REQUEST_TAB_EMAILS: readonly string[] = [
  'gary@cedargrowthco.com',
  'nick@cedargrowthco.com',
  'thomas@cedargrowthco.com',
  'kevin@cedargrowthco.com',
  'ops@cedargrowthco.com',
];

// File drop in the request box (Gary, Dec 10 2026): Gary, Nick, Kevin and ops
// can attach files to a request. A subset of REQUEST_TAB_EMAILS; the 0163
// upload route checks this list.
export const FILE_DROP_EMAILS: readonly string[] = [
  'gary@cedargrowthco.com',
  'nick@cedargrowthco.com',
  'kevin@cedargrowthco.com',
  'ops@cedargrowthco.com',
];

export function canDropFiles(email: unknown): boolean {
  const normalized = normalizeEmail(email);
  return normalized !== null && FILE_DROP_EMAILS.includes(normalized);
}

export function canUseRequestTabs(email: unknown): boolean {
  const normalized = normalizeEmail(email);
  return normalized !== null && REQUEST_TAB_EMAILS.includes(normalized);
}

// Marketing coordinator (Gary, Dec 3 2026: opens Marketing only; admins open it
// too). Her address is not known yet, so the list is empty and only admins can
// open /marketing. To add her, put her lowercase cedargrowthco.com address in
// this array: a one-line, reviewed change. Nobody else (Nick, reps, Purchasing)
// gets the portal through this list.
export const MARKETING_COORDINATOR_EMAILS: readonly string[] = [];

export type PortalConfig = {
  adminEmails: readonly string[];
  purchasingEmails: readonly string[];
  salesManagerEmails?: readonly string[];
  marketingEmails?: readonly string[];
};

export const DEFAULT_PORTAL_CONFIG: PortalConfig = {
  adminEmails: ADMIN_EMAILS,
  purchasingEmails: PURCHASING_EMAILS,
  salesManagerEmails: SALES_MANAGER_EMAILS,
  marketingEmails: MARKETING_COORDINATOR_EMAILS,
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
  return pathname === '/sales' || pathname === '/admin' || pathname === '/purchasing' || pathname === '/marketing';
}

export function isBuiltPortal(portal: Portal): boolean {
  return BUILT_PORTALS.includes(portal);
}

export function isPortal(value: unknown): value is Portal {
  return typeof value === 'string' && (PORTALS as readonly string[]).indexOf(value) >= 0;
}
