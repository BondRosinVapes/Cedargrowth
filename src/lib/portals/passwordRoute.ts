// Server wiring for the portal password routes. Builds the auth adapter from
// the existing public Supabase URL and publishable key; no service key is used
// and no account is created.

import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@supabase/supabase-js';
import { SALES_AT_COOKIE, SALES_RT_COOKIE } from '@/lib/crm/engine';
import { isPortalsEnabled } from '@/lib/flags';
import { getSupabaseServerClient } from '@/lib/supabase';
import { landingFor } from './access';
import { buildInviteOps } from './inviteAuth';
import { MUST_CHANGE_REASON } from './mustChange';
import { resolvePortalSession } from './session';
import { SigninLimiter, supabaseRateHit } from './signinRate';
import type { PasswordAuth, PasswordCtx, PasswordResult } from './password';
import { revokeOtherSalesSessions } from './supabaseSession';

const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
const limiter = new SigninLimiter(supabaseRateHit(getSupabaseServerClient));

function clientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  const ip = forwarded ? forwarded.split(',')[0].trim() : 'unknown';
  return `password:${ip.slice(0, 80) || 'unknown'}`;
}

function publicAuth(): PasswordAuth | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  const fresh = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    async verifyLinkToken(tokenHash, type) {
      const { data, error } = await fresh().auth.verifyOtp({ token_hash: tokenHash, type });
      if (error || !data.session) return null;
      return { accessToken: data.session.access_token, refreshToken: data.session.refresh_token, email: data.user?.email ?? null };
    },
    async currentUser(accessToken) {
      const { data, error } = await fresh().auth.getUser(accessToken);
      if (error || !data.user) return null;
      return { id: data.user.id, email: data.user.email ?? null };
    },
    async checkPassword(email, password) {
      const { data, error } = await fresh().auth.signInWithPassword({ email, password });
      return !error && !!data.session;
    },
    async updatePassword(session, password) {
      const client = fresh();
      const set = await client.auth.setSession({ access_token: session.accessToken, refresh_token: session.refreshToken });
      if (set.error) return false;
      const { error } = await client.auth.updateUser({ password });
      return !error;
    },
    revokeOtherSessions: (session) => revokeOtherSalesSessions(session),
  };
}

export async function runPassword(request: Request, handle: (ctx: PasswordCtx) => Promise<PasswordResult>, options?: { allowMustChange?: boolean }): Promise<NextResponse> {
  const enabled = isPortalsEnabled();
  if (!enabled) return NextResponse.json({ ok: false, reason: 'Not found' }, { status: 404, headers });
  let at: string | null = null;
  let rt: string | null = null;
  try {
    const jar = cookies();
    at = jar.get(SALES_AT_COOKIE)?.value ?? null;
    rt = jar.get(SALES_RT_COOKIE)?.value ?? null;
  } catch {
    at = null;
    rt = null;
  }
  const session = await resolvePortalSession();
  if (session.mustChangePassword && !options?.allowMustChange) {
    return NextResponse.json({ ok: false, mustChangePassword: true, reason: MUST_CHANGE_REASON }, { status: 403, headers });
  }
  const result = await handle({
    enabled,
    request,
    auth: publicAuth(),
    salesAccessToken: at,
    salesRefreshToken: rt,
    isAdmin: session.access.isAdmin,
    signedIn: session.signedIn,
    rateAllowed: async () => (await limiter.hit(clientKey(request))).allowed,
    invites: buildInviteOps(),
    landing: landingFor(session.access),
  });
  return NextResponse.json(result.body, { status: result.status, headers });
}
