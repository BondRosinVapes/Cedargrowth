import { cache } from 'react';
import { cookies } from 'next/headers';
import { KELVIN_COOKIE, readSession } from '@/lib/kelvinAuth';

// Server helper for the console data routes. Returns the signed in admin email
// or null. Data routes call this and refuse when it is null, so operational data
// is reachable only by an authenticated admin. Node runtime only (uses cookies).
// Wrapped in React's cache() so the several checks a single page or API
// request makes (desk access, portal session, Google wiring, ...) share one
// result instead of each re-reading the cookie and re-verifying the token.

export const currentAdmin = cache(async (): Promise<string | null> => {
  const token = cookies().get(KELVIN_COOKIE)?.value;
  return readSession(token, process.env.KELVIN_SESSION_SECRET);
});
