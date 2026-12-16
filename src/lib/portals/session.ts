// Server-side session resolution for the portals. Reads the same two doors as
// the CRM desk (KELVIN owner cookie, Supabase sales cookie) and hands a
// verified identity to the pure resolver. No writes, no new cookies, no
// database writes. Node runtime only (uses cookies()).

import { cache } from 'react';
import { isPortalsEnabled } from '@/lib/flags';
import { currentAdmin } from '@/lib/kelvinSession';
import { resolveSalesAccess } from '@/lib/crm/salesSession';
import { mergeAccess, resolvePortalAccess, NO_ACCESS, type PortalAccess } from './access';
import { isSiteOwner, readMustChangePassword } from './inviteAuth';
import { E2E_COOKIE, e2eSession } from '@/lib/sales/e2eWorld';
import type { RepIdentity } from './ownership';

export type PortalSession = {
  access: PortalAccess;
  identity: RepIdentity;
  // true when there is a signed-in person at all, even with no portal.
  signedIn: boolean;
  // True while a temporary password row exists. Existing accounts have none.
  mustChangePassword: boolean;
};

// Cached per request. A single page can reach this through requirePortal(),
// a Google helper, and a data route all in one render; the cache makes that
// one cookie read and one Supabase round trip instead of several.
export const resolvePortalSession = cache(async (): Promise<PortalSession> => {
  try {
    const { cookies } = await import('next/headers');
    const e2e = e2eSession(cookies().get(E2E_COOKIE)?.value);
    if (e2e) return { ...e2e, mustChangePassword: false };
  } catch {
    // cookies() is unavailable outside a request.
  }
  // Independent cookies, independent services: run them together instead of
  // paying for two round trips back to back.
  const [kelvinEmail, sales] = await Promise.all([currentAdmin(), resolveSalesAccess()]);

  let access: PortalAccess = NO_ACCESS;
  if (kelvinEmail) {
    // The KELVIN session is only issued after the access code check, so its
    // address counts as confirmed. It still has to be on the admin allowlist.
    access = mergeAccess(
      access,
      resolvePortalAccess({ email: kelvinEmail, emailConfirmed: true, userId: null, memberships: [] }),
    );
  }
  if (sales.userId) {
    access = mergeAccess(
      access,
      resolvePortalAccess({
        email: sales.email,
        emailConfirmed: sales.emailConfirmed,
        userId: sales.userId,
        memberships: sales.memberships.map((row) => ({ brand: row.brand, deskRole: row.deskRole, revokedAt: row.revokedAt })),
      }),
    );
  }
  const email = kelvinEmail ?? sales.email;
  const mustChangePassword = isPortalsEnabled() && sales.userId && !isSiteOwner(sales.email) ? await readMustChangePassword(sales.userId) : false;
  return {
    access,
    identity: { email: email ?? null, userId: sales.userId },
    signedIn: !!kelvinEmail || !!sales.userId,
    mustChangePassword,
  };
});
