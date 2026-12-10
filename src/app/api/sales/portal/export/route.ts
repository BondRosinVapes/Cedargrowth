import { NextResponse } from 'next/server';
import { isPortalsEnabled } from '@/lib/flags';
import { MUST_CHANGE_REASON } from '@/lib/portals/mustChange';
import { resolvePortalSession } from '@/lib/portals/session';
import { handlePortalExport } from '@/lib/sales/portalHandlers';
import { nyToday } from '@/lib/sales/route';
import { getSalesStore } from '@/lib/sales/store';
import { getPortalStore } from '@/lib/sales/portalStore';
import { e2ePortalStore } from '@/lib/sales/e2eWorld';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };

export async function GET(request: Request) {
  const session = await resolvePortalSession();
  if (session.mustChangePassword) {
    return NextResponse.json({ ok: false, mustChangePassword: true, reason: MUST_CHANGE_REASON }, { status: 403, headers });
  }
  const result = await handlePortalExport({
    enabled: isPortalsEnabled(),
    access: session.access,
    identity: session.identity,
    request,
    store: getSalesStore(),
    today: nyToday(),
    signedIn: session.signedIn,
    portal: e2ePortalStore() ?? getPortalStore(),
  });
  if (result.csv) {
    return new NextResponse(result.csv, {
      status: 200,
      headers: {
        ...headers,
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': 'attachment; filename="cedargrowth-accounts.csv"',
      },
    });
  }
  return NextResponse.json(result.body ?? { ok: false, reason: 'Not allowed' }, { status: result.status, headers });
}
