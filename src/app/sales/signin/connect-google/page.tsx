import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { isPortalsEnabled } from '@/lib/flags';
import { landingFor } from '@/lib/portals/access';
import { MUST_CHANGE_PATH } from '@/lib/portals/mustChange';
import { resolvePortalSession } from '@/lib/portals/session';
import { googleViewFor } from '@/lib/google/route';
import { ConnectGoogleStep } from '@/components/google/ConnectGoogleStep';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Connect Google',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

// P21: the optional "Connect Google" step after setting a password or first
// sign-in. Skippable; the same Connect button is on every portal's Google
// card for later. Flag off or not signed in to a portal: 404.
export default async function ConnectGooglePage() {
  if (!isPortalsEnabled()) notFound();
  const session = await resolvePortalSession();
  if (session.mustChangePassword) redirect(MUST_CHANGE_PATH);
  const landing = session.signedIn ? landingFor(session.access) : null;
  if (!landing) notFound();
  const { status } = await googleViewFor(session);
  return <ConnectGoogleStep status={status.kind} landing={landing} email={session.access.email ?? session.identity.email} />;
}
