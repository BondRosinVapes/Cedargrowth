import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SALES_AT_COOKIE, SALES_RT_COOKIE } from '@/lib/crm/engine';
import { clearSalesSession } from '@/lib/portals/salesCookies';
import { handleSalesSignOut, salesSameOrigin } from '@/lib/portals/salesSession';
import { revokeLocalSalesSession } from '@/lib/portals/supabaseSession';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let accessToken: string | null = null;
  let refreshToken: string | null = null;
  try {
    const jar = cookies();
    accessToken = jar.get(SALES_AT_COOKIE)?.value ?? null;
    refreshToken = jar.get(SALES_RT_COOKIE)?.value ?? null;
  } catch {
    accessToken = null;
    refreshToken = null;
  }
  const result = await handleSalesSignOut({
    sameOrigin: salesSameOrigin(request),
    accessToken,
    refreshToken,
    revokeLocal: revokeLocalSalesSession,
  });
  const res = NextResponse.json(result.body, { status: result.status });
  if (result.clear) clearSalesSession(res);
  res.headers.set('cache-control', 'private, no-store');
  return res;
}
