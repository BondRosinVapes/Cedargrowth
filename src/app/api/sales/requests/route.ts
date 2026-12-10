import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { isPortalsEnabled } from '@/lib/flags';
import { NO_ACCESS } from '@/lib/portals/access';
import { denyIfMustChange } from '@/lib/portals/mustChange';
import { resolvePortalSession } from '@/lib/portals/session';
import { SALES_AT_COOKIE } from '@/lib/crm/engine';
import type { SalesCtx, SalesResult } from '@/lib/sales/handlers';
import type { SalesStore } from '@/lib/sales/store';
import { handlePortalRequest, handlePortalRequestList } from '@/lib/sales/portalRequests';
import { portalRequestStore } from '@/lib/sales/portalRequestStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const headers = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

function ctxFor(request: Request, enabled: boolean, session: Awaited<ReturnType<typeof resolvePortalSession>> | null): SalesCtx {
  return {
    enabled,
    access: session?.access ?? NO_ACCESS,
    identity: session?.identity ?? { email: null, userId: null },
    request,
    signedIn: session?.signedIn ?? false,
    today: '',
    store: {} as SalesStore,
  };
}

function json(result: SalesResult): NextResponse {
  return NextResponse.json(result.body, { status: result.status, headers });
}

async function sessionCtx(request: Request): Promise<{ ctx: SalesCtx; token: string | undefined; denied: ReturnType<typeof denyIfMustChange> }> {
  const enabled = isPortalsEnabled();
  const session = enabled ? await resolvePortalSession() : null;
  const denied = denyIfMustChange(session);
  if (denied) return { ctx: ctxFor(request, enabled, session), token: undefined, denied };
  let token: string | undefined;
  try {
    token = cookies().get(SALES_AT_COOKIE)?.value;
  } catch {
    token = undefined;
  }
  return { ctx: ctxFor(request, enabled, session), token, denied: null };
}

export async function GET(request: Request) {
  const { ctx, token, denied } = await sessionCtx(request);
  if (denied) return NextResponse.json(denied.body, { status: denied.status, headers });
  return json(await handlePortalRequestList(ctx, portalRequestStore(token)));
}

export async function POST(request: Request) {
  const { ctx, token, denied } = await sessionCtx(request);
  if (denied) return NextResponse.json(denied.body, { status: denied.status, headers });
  return json(await handlePortalRequest(ctx, portalRequestStore(token), process.env, fetch, new Date()));
}
