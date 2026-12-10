import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SALES_AT_COOKIE } from '@/lib/crm/engine';
import { isPortalsEnabled } from '@/lib/flags';
import { NO_ACCESS } from '@/lib/portals/access';
import { denyIfMustChange } from '@/lib/portals/mustChange';
import { resolvePortalSession } from '@/lib/portals/session';
import { prepareHelp, respondHelp } from '@/lib/sales/helpChat';
import type { SalesCtx } from '@/lib/sales/handlers';
import type { SalesStore } from '@/lib/sales/store';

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

export async function POST(request: Request) {
  const enabled = isPortalsEnabled();
  const session = enabled ? await resolvePortalSession() : null;
  const denied = denyIfMustChange(session);
  if (denied) return NextResponse.json(denied.body, { status: denied.status, headers });
  const prepared = await prepareHelp(ctxFor(request, enabled, session));
  if ('status' in prepared) return NextResponse.json(prepared.body, { status: prepared.status, headers });
  let accessToken: string | undefined;
  try {
    accessToken = cookies().get(SALES_AT_COOKIE)?.value;
  } catch {
    accessToken = undefined;
  }
  return respondHelp(prepared, { request, accessToken });
}
