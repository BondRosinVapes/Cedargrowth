// HttpOnly sales cookies. Sign-in, refresh and sign-out share this so the
// access token and the refresh token are always written or cleared together.

import { NextResponse } from 'next/server';
import { SALES_AT_COOKIE, SALES_RT_COOKIE } from '@/lib/crm/engine';
import { SALES_REMEMBER_COOKIE, salesCookiePlan } from './salesSession';

function base() {
  return {
    httpOnly: true as const,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
  };
}

export function writeSalesSession(res: NextResponse, session: { accessToken: string; refreshToken: string; expiresIn: number }, remember: boolean): void {
  const cookie = base();
  const plan = salesCookiePlan(remember, session.expiresIn);
  const aged = (maxAge: number | null) => (maxAge === null ? cookie : { ...cookie, maxAge });
  res.cookies.set(SALES_AT_COOKIE, session.accessToken, aged(plan.accessMaxAge));
  res.cookies.set(SALES_RT_COOKIE, session.refreshToken, aged(plan.refreshMaxAge));
  if (plan.rememberMaxAge === null) res.cookies.set(SALES_REMEMBER_COOKIE, '', { ...cookie, maxAge: 0 });
  else res.cookies.set(SALES_REMEMBER_COOKIE, '1', { ...cookie, maxAge: plan.rememberMaxAge });
}

export function clearSalesSession(res: NextResponse): void {
  const cookie = base();
  res.cookies.set(SALES_AT_COOKIE, '', { ...cookie, maxAge: 0 });
  res.cookies.set(SALES_RT_COOKIE, '', { ...cookie, maxAge: 0 });
  res.cookies.set(SALES_REMEMBER_COOKIE, '', { ...cookie, maxAge: 0 });
}
