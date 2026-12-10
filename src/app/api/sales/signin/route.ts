import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseServerClient } from '@/lib/supabase';
import {
  activeSalesBrands,
  isMissingSchema,
  SALES_AT_COOKIE,
  SALES_RT_COOKIE,
  safeSalesReturnPath,
} from '@/lib/crm/engine';
import { isPortalsEnabled } from '@/lib/flags';
import { builtPortals, postSignInPath, resolvePortalAccess, type PortalAccess } from '@/lib/portals/access';
import { isSiteOwner, readTempPassword } from '@/lib/portals/inviteAuth';
import { decidePortalSignIn } from '@/lib/portals/tempPassword';
import { SigninLimiter, supabaseRateHit } from '@/lib/portals/signinRate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Shared across server instances through crm_signin_rate_hit (0153); falls
// back to this instance's own count when the database cannot be used.
const limiter = new SigninLimiter(supabaseRateHit(getSupabaseServerClient));

function sameOrigin(request: Request): boolean {
  const marker = request.headers.get('x-cedargrowth-sales');
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if (marker !== '1' || !origin) return false;
  try {
    if (new URL(origin).origin !== new URL(request.url).origin) return false;
  } catch {
    return false;
  }
  if (site && site !== 'same-origin') return false;
  return true;
}

function clientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  const ip = forwarded ? forwarded.split(',')[0].trim() : 'unknown';
  return ip.slice(0, 80) || 'unknown';
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: 'Request was rejected.' }, { status: 403, headers: { 'cache-control': 'private, no-store' } });
  }
  const rate = await limiter.hit(clientKey(request));
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Sales sign-in is temporarily unavailable.' }, { status: 429, headers: { 'cache-control': 'private, no-store' } });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishable) {
    return NextResponse.json({ error: 'Sales sign-in is not configured.' }, { status: 503, headers: { 'cache-control': 'private, no-store' } });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'That did not resolve.' }, { status: 400, headers: { 'cache-control': 'private, no-store' } });
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || !password || email.length > 200 || password.length > 200) {
    return NextResponse.json({ error: 'Those credentials did not match.' }, { status: 401, headers: { 'cache-control': 'private, no-store' } });
  }

  const authClient = createClient(url, publishable, { auth: { persistSession: false } });
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });
  if (error || !data.session || !data.user) {
    return NextResponse.json({ error: 'Those credentials did not match.' }, { status: 401, headers: { 'cache-control': 'private, no-store' } });
  }

  const svc = getSupabaseServerClient();
  if (!svc) {
    return NextResponse.json({ error: 'Sales access is not provisioned.' }, { status: 403, headers: { 'cache-control': 'private, no-store' } });
  }
  const { data: rows, error: readError } = await svc
    .from('crm_sales_memberships')
    .select('brand, desk_role, revoked_at')
    .eq('auth_user_id', data.user.id)
    .is('revoked_at', null);
  const brands = activeSalesBrands(
    data.user.id,
    (rows ?? []).map((row) => ({
      authUserId: data.user.id,
      brand: String(row.brand ?? ''),
      deskRole: String(row.desk_role ?? ''),
      revokedAt: row.revoked_at ? String(row.revoked_at) : null,
    })),
  );
  // Portals (flag OFF by default). An allowlisted admin has no CRM membership,
  // so with the flag on they may sign in without one and land on their portal.
  // Only built portals count. Purchasing is built (shell), so allowlisted
  // purchasing staff with a confirmed address may sign in and land on
  // /purchasing.
  // Flag off: portalAccess is null and the original rules below are unchanged.
  const portalAccess: PortalAccess | null = isPortalsEnabled()
    ? resolvePortalAccess({
        email: data.user.email ?? null,
        emailConfirmed: !!data.user.email_confirmed_at,
        userId: data.user.id,
        memberships: (rows ?? []).map((row) => ({
          brand: String(row.brand ?? ''),
          deskRole: String(row.desk_role ?? ''),
          revokedAt: row.revoked_at ? String(row.revoked_at) : null,
        })),
      })
    : null;
  const portalAllowed = !!portalAccess && builtPortals(portalAccess).length > 0;
  if (!portalAllowed) {
    if (readError && isMissingSchema(readError)) {
      return NextResponse.json({ error: 'Sales access is not provisioned.' }, { status: 403, headers: { 'cache-control': 'private, no-store' } });
    }
    if (readError || brands.length === 0) {
      return NextResponse.json({ error: 'Sales access is not provisioned.' }, { status: 403, headers: { 'cache-control': 'private, no-store' } });
    }
  }

  const requestedNext = safeSalesReturnPath(body.next);
  const next = portalAccess ? postSignInPath(portalAccess, requestedNext, safeSalesReturnPath(undefined)) : requestedNext;
  const tempRead = isPortalsEnabled() && !isSiteOwner(data.user.email) ? await readTempPassword(data.user.id, svc) : { state: 'absent' as const };
  if (tempRead.state === 'error') {
    return NextResponse.json({ error: 'Sign-in could not be checked. Try again.' }, { status: 503, headers: { 'cache-control': 'private, no-store' } });
  }
  const decision = decidePortalSignIn({ row: tempRead.state === 'ok' ? tempRead.row : null, now: new Date(), next });
  if (decision.kind === 'expired') {
    return NextResponse.json({ error: decision.error }, { status: 401, headers: { 'cache-control': 'private, no-store' } });
  }
  const res = NextResponse.json({ ok: true, next: decision.next, mustChangePassword: decision.mustChangePassword });
  const secure = process.env.NODE_ENV === 'production';
  res.cookies.set(SALES_AT_COOKIE, data.session.access_token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: data.session.expires_in ?? 3600,
  });
  res.cookies.set(SALES_RT_COOKIE, data.session.refresh_token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  res.headers.set('cache-control', 'private, no-store');
  return res;
}
