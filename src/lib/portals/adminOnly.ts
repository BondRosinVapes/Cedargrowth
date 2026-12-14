// Admin API denial. Flag off or no portal identity: 404, so the route does not
// advertise itself. A signed-in person who is not an admin (salesperson, sales
// manager, purchasing, marketing) gets 403 and no payload.
// Admins are only the allowlist in model.ts: gary@, kevin@, ops@, thomas@.
// /admin/aeo is the exception: a signed-in non-admin gets 404, same as the page.

import type { PortalAccess } from './access';

const NOT_FOUND = { status: 404 as const, body: { ok: false as const, reason: 'Not found' } };
const FORBIDDEN = { status: 403 as const, body: { ok: false as const, reason: 'Not allowed' } };

export function denyUnlessAdmin(enabled: boolean, access: PortalAccess): { status: 403 | 404; body: { ok: false; reason: string } } | null {
  if (!enabled) return NOT_FOUND;
  if (access.isAdmin) return null;
  if (access.portals.length > 0 || access.roles.length > 0) return FORBIDDEN;
  return NOT_FOUND;
}

// Pages under /admin. Login stays open so an admin can sign in. Everyone else
// who is signed in and is not an admin is refused.
export const ADMIN_PAGES = ['/admin', '/admin/crm', '/admin/crm/failed-sends', '/admin/kelvin', '/admin/aeo', '/admin/aeo/seo'] as const;

function aeoPath(path: string): boolean {
  return path === '/admin/aeo' || path.startsWith('/admin/aeo/');
}

export function adminPageStatus(enabled: boolean, access: PortalAccess, signedIn: boolean, path: string): 200 | 403 | 404 {
  if (path === '/admin/kelvin/login') return enabled ? 200 : 404;
  if (!enabled || !signedIn) return 404;
  if (access.isAdmin) return 200;
  if (aeoPath(path)) return 404;
  if (access.portals.length > 0 || access.roles.length > 0) return 403;
  return 404;
}
