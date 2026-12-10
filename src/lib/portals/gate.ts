// Page gate for portal routes. Flag off: 404, as if the route did not exist.
// Not signed in: 404 (the repo's pattern, so portals do not advertise
// themselves). Signed in without this portal: 404 as well. A signed-in person
// with no portal at all never reaches a portal page (sign-in refuses them).

import { notFound, redirect } from 'next/navigation';
import { isPortalsEnabled } from '@/lib/flags';
import { canOpenPortal } from './access';
import { MUST_CHANGE_PATH } from './mustChange';
import { isBuiltPortal } from './model';
import { resolvePortalSession, type PortalSession } from './session';
import type { Portal } from './model';

export async function requirePortalFlag(): Promise<void> {
  if (!isPortalsEnabled()) notFound();
}

export async function requirePortal(portal: Portal): Promise<PortalSession> {
  await requirePortalFlag();
  if (!isBuiltPortal(portal)) notFound();
  const session = await resolvePortalSession();
  if (!session.signedIn) notFound();
  if (!canOpenPortal(session.access, portal)) notFound();
  if (session.mustChangePassword) redirect(MUST_CHANGE_PATH);
  return session;
}
