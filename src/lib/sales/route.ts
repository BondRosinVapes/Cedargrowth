// Server wrapper for /api/sales/* routes. Resolves the portal session from the
// existing cookies and hands a context to the pure handlers.

import { NextResponse } from 'next/server';
import { isPortalsEnabled } from '@/lib/flags';
import { MUST_CHANGE_REASON } from '@/lib/portals/mustChange';
import { resolvePortalSession } from '@/lib/portals/session';
import type { SalesCtx, SalesResult } from './handlers';
import { getSalesStore } from './store';

const headers = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

// Today's date in New York, where the team works.
export function nyToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export async function runSales(request: Request, handle: (ctx: SalesCtx) => Promise<SalesResult>): Promise<NextResponse> {
  const enabled = isPortalsEnabled();
  if (!enabled) return NextResponse.json({ ok: false, reason: 'Not found' }, { status: 404, headers });
  const session = await resolvePortalSession();
  if (session.mustChangePassword) {
    return NextResponse.json({ ok: false, mustChangePassword: true, reason: MUST_CHANGE_REASON }, { status: 403, headers });
  }
  const result = await handle({
    enabled,
    access: session.access,
    identity: session.identity,
    request,
    store: getSalesStore(),
    today: nyToday(),
    signedIn: session.signedIn,
  });
  return NextResponse.json(result.body, { status: result.status, headers });
}
