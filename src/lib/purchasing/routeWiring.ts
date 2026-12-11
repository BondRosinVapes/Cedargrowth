// Request wiring for the Purchasing routes and farms endpoints. Server only.
import { NextResponse } from 'next/server';
import { isPortalsEnabled } from '@/lib/flags';
import { MUST_CHANGE_REASON } from '@/lib/portals/mustChange';
import { resolvePortalSession } from '@/lib/portals/session';
import { getPortalStore } from '@/lib/sales/portalStore';
import { nyToday } from '@/lib/sales/route';
import { getProducerStore } from './producers';
import type { PurchasingRouteCtx } from './routes';

const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };

export async function runPurchasingRoute(request: Request, handle: (ctx: PurchasingRouteCtx) => Promise<{ status: number; body: Record<string, unknown> }>) {
  const enabled = isPortalsEnabled();
  if (!enabled) return NextResponse.json({ ok: false, reason: 'Not found' }, { status: 404, headers });
  const session = await resolvePortalSession();
  if (session.mustChangePassword) return NextResponse.json({ ok: false, mustChangePassword: true, reason: MUST_CHANGE_REASON }, { status: 403, headers });
  const result = await handle({ enabled, access: session.access, identity: session.identity, request, portal: getPortalStore(), producers: getProducerStore(), today: nyToday() });
  return NextResponse.json(result.body, { status: result.status, headers });
}
