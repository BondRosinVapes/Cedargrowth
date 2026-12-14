import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SALES_AT_COOKIE, SALES_RT_COOKIE } from '@/lib/crm/engine';
import { clearSalesSession, writeSalesSession } from '@/lib/portals/salesCookies';
import { SALES_REMEMBER_COOKIE, handleSalesRefresh, salesSameOrigin } from '@/lib/portals/salesSession';
import { refreshSalesSession } from '@/lib/portals/supabaseSession';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Rotates both sales cookies before the one-hour access token expires.
// A fresh token is left alone. A rejected refresh token clears the cookies.
export async function POST(request: Request) {
  let accessToken: string | null = null;
  let refreshToken: string | null = null;
  let remember = false;
  try {
    const jar = cookies();
    accessToken = jar.get(SALES_AT_COOKIE)?.value ?? null;
    refreshToken = jar.get(SALES_RT_COOKIE)?.value ?? null;
    remember = jar.get(SALES_REMEMBER_COOKIE)?.value === '1';
  } catch {
    accessToken = null;
    refreshToken = null;
    remember = false;
  }
  const result = await handleSalesRefresh({
    sameOrigin: salesSameOrigin(request),
    remember,
    accessToken,
    refreshToken,
    nowMs: Date.now(),
    refresh: refreshSalesSession,
  });
  const res = NextResponse.json(result.body, { status: result.status, headers: { 'cache-control': 'private, no-store' } });
  if (result.session) writeSalesSession(res, result.session, true);
  if (result.clear) clearSalesSession(res);
  return res;
}
