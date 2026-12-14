import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase';
import { KELVIN_COOKIE, KELVIN_MAX_AGE, createSessionToken, isAdmin } from '@/lib/kelvinAuth';
import { verifyCode } from '@/lib/kelvinPassword';
import { SigninLimiter, supabaseRateHit } from '@/lib/portals/signinRate';

// Same window and count as Sales sign-in. The bucket is IP plus email, so one
// address cannot lock every admin and one email is limited per address.
const limiter = new SigninLimiter(supabaseRateHit(getSupabaseServerClient));

export function kelvinLoginKey(ip: string, email: string): string {
  const cleanIp = ip.trim().slice(0, 80) || 'unknown';
  const cleanEmail = email.trim().toLowerCase().slice(0, 200);
  return `kelvin:${cleanIp}:${cleanEmail}`;
}

function requestIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded ? forwarded.split(',')[0].trim() : 'unknown';
}

// Verifies the admin email and access code against the stored hash, and on a
// match sets the signed session cookie. A wrong email or code returns the same
// neutral line so the endpoint enumerates nothing. Too many tries is the only
// different reply, and it is returned before the code is checked.

export const runtime = 'nodejs';

const NEUTRAL = 'That did not resolve.';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: NEUTRAL }, { status: 400 });
  }
  const b = (body ?? {}) as Record<string, unknown>;
  const email = (typeof b.email === 'string' ? b.email : '').trim().toLowerCase();
  const code = typeof b.code === 'string' ? b.code : '';
  const rate = await limiter.hit(kelvinLoginKey(requestIp(request), email));
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Too many tries. Wait a few minutes.' }, { status: 429 });
  }

  const supabase = getSupabaseServerClient();
  const secret = process.env.KELVIN_SESSION_SECRET;
  if (!supabase || !secret) {
    return NextResponse.json({ error: 'Access is not configured.' }, { status: 503 });
  }
  if (!isAdmin(email) || !code) {
    return NextResponse.json({ error: NEUTRAL }, { status: 401 });
  }

  const { data } = await supabase
    .from('kelvin_admin_credentials')
    .select('password_hash')
    .eq('email', email)
    .maybeSingle();
  if (!data || !(await verifyCode(code, data.password_hash))) {
    return NextResponse.json({ error: NEUTRAL }, { status: 401 });
  }

  const token = await createSessionToken(secret, email);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(KELVIN_COOKIE, token, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: KELVIN_MAX_AGE });
  return res;
}
