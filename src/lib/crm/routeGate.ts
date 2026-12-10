import { NextResponse } from 'next/server';
import { isPortalsEnabled } from '@/lib/flags';
import { MUST_CHANGE_REASON } from '@/lib/portals/mustChange';
import { resolvePortalSession } from '@/lib/portals/session';
import type { CrmContext, CrmResult } from './handlers';
import { resolveDeskAccess } from './salesSession';
import { getCrmStore } from './store';

const headers = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

export async function runCrm(
  request: Request,
  handle: (ctx: CrmContext) => Promise<CrmResult>,
): Promise<NextResponse> {
  const access = await resolveDeskAccess();
  if (isPortalsEnabled() && access.source !== 'kelvin_owner') {
    const session = await resolvePortalSession();
    if (session.mustChangePassword) {
      return NextResponse.json({ ok: false, mustChangePassword: true, reason: MUST_CHANGE_REASON }, { status: 403, headers });
    }
  }
  const result = await handle({
    actorId: access.actorId,
    actorEmail: access.email ?? null,
    grants: access.grants,
    request,
    store: getCrmStore(),
  });
  return NextResponse.json(result.body, { status: result.status, headers });
}
