// HttpOnly sales cookies. Sign-in, refresh and sign-out share this so the
// access token and the refresh token are always written or cleared together.

import { NextResponse } from 'next/server';
import { SALES_AT_COOKIE, SALES_RT_COOKIE } from '@/lib/crm/engine';
import { SALES_REFRESH_MAX_AGE } from './salesSession';

function base() {
  return {
    httpOnly: true as const,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
  };
}

export function writeSalesSession(res: NextResponse, session: { accessToken: string; refreshToken: string; expiresIn: number }): void {
  const cookie = base();
  res.cookies.set(SALES_AT_COOKIE, session.accessToken, { ...cookie, maxAge: session.expiresIn });
  res.cookies.set(SALES_RT_COOKIE, session.refreshToken, { ...cookie, maxAge: SALES_REFRESH_MAX_AGE });
}

export function clearSalesSession(res: NextResponse): void {
  const cookie = base();
  res.cookies.set(SALES_AT_COOKIE, '', { ...cookie, maxAge: 0 });
  res.cookies.set(SALES_RT_COOKIE, '', { ...cookie, maxAge: 0 });
}
