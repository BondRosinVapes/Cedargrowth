import { NextResponse } from 'next/server';
import { isPortalsEnabled } from '@/lib/flags';
import { MUST_CHANGE_REASON } from '@/lib/portals/mustChange';
import { resolvePortalSession } from '@/lib/portals/session';
import { handlePurchasingRead, handlePurchasingWrite, type PurchasingCtx, type PurchasingResponse } from '@/lib/purchasing/handlers';
import { getPurchasingStore } from '@/lib/purchasing/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };

async function run(request: Request, handle: (ctx: PurchasingCtx) => Promise<PurchasingResponse>) {
  const enabled = isPortalsEnabled();
  if (!enabled) return NextResponse.json({ ok: false, reason: 'Not found' }, { status: 404, headers });
  const session = await resolvePortalSession();
  if (session.mustChangePassword) {
    return NextResponse.json({ ok: false, mustChangePassword: true, reason: MUST_CHANGE_REASON }, { status: 403, headers });
  }
  const result = await handle({ enabled, access: session.access, identity: session.identity, request, store: getPurchasingStore() });
  return NextResponse.json(result.body, { status: result.status, headers });
}

// GET /api/purchasing/inquiries (list) or ?id=<uuid> (detail)
export async function GET(request: Request) {
  return run(request, handlePurchasingRead);
}

// POST { action: 'create' | 'update', ... }
export async function POST(request: Request) {
  return run(request, handlePurchasingWrite);
}
