import { NextResponse } from 'next/server';
import { isPortalsEnabled } from '@/lib/flags';
import { canOpenPortal } from '@/lib/portals/access';
import { resolvePortalSession } from '@/lib/portals/session';
import { handleBondHandoff, handoffHeaders } from '@/lib/marketing/bondHandoff';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// GET /marketing/bond-social. Existing portal session only: the auth user is
// read by resolvePortalSession (session client, not a new service-role client).
// A signed token is returned only as one hidden form field. Nothing is logged.
export async function GET(request: Request) {
  const session = await resolvePortalSession();
  const result = await handleBondHandoff({
    portalsEnabled: isPortalsEnabled(),
    signedIn: session.signedIn,
    mustChangePassword: session.mustChangePassword,
    userId: session.access.userId,
    email: session.access.email,
    roles: session.access.roles,
    canOpenMarketing: canOpenPortal(session.access, 'marketing'),
    env: process.env,
    fetchSite: request.headers.get('sec-fetch-site'),
  });
  const headers = handoffHeaders(result);
  if (result.location) headers.location = new URL(result.location, request.url).toString();
  return new NextResponse(result.body, { status: result.status, headers });
}
