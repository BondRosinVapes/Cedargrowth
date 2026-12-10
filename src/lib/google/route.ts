// Server wiring for /api/google/* and /api/sales/google/*. Resolves the portal
// session from the existing cookies and hands the pure handlers their
// dependencies. Node runtime only.

import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { isPortalsEnabled } from '@/lib/flags';
import { MUST_CHANGE_REASON } from '@/lib/portals/mustChange';
import { resolvePortalSession, type PortalSession } from '@/lib/portals/session';
import { ADMIN_EMAILS, MARKETING_COORDINATOR_EMAILS, PURCHASING_EMAILS, SALES_MANAGER_EMAILS } from '@/lib/portals/model';
import { getSalesStore } from '@/lib/sales/store';
import { nyToday } from '@/lib/sales/route';
import type { SalesResult } from '@/lib/sales/handlers';
import { readGoogleConfig } from './config';
import { OAUTH_COOKIE, OAUTH_COOKIE_PATH } from './oauth';
import { getGoogleStore } from './store';
import { readStatus, readTeam, type GoogleCtx, type GoogleResult } from './handlers';
import type { GoogleSalesCtx } from './salesActions';
import type { GoogleStatusView, TeamConnectionRow } from './shared';

const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };

function cookieSecure(): boolean {
  const cfg = readGoogleConfig();
  return !cfg.ok || cfg.config.redirectUri.startsWith('https://');
}

function storeOrNull() {
  try {
    return getGoogleStore();
  } catch {
    return null;
  }
}

async function ctxFor(request: Request, session: PortalSession): Promise<GoogleCtx> {
  let cookie: string | null = null;
  try {
    cookie = cookies().get(OAUTH_COOKIE)?.value ?? null;
  } catch {
    cookie = null;
  }
  return {
    enabled: isPortalsEnabled(),
    signedIn: session.signedIn && session.access.portals.length > 0,
    email: session.access.email ?? session.identity.email,
    userId: session.identity.userId,
    isAdmin: session.access.isAdmin,
    request,
    env: process.env,
    store: storeOrNull(),
    fetch: (input, init) => fetch(input, init),
    cookie,
  };
}

export async function runGoogle(request: Request, handle: (ctx: GoogleCtx) => Promise<GoogleResult>): Promise<NextResponse> {
  if (!isPortalsEnabled()) return NextResponse.json({ ok: false, reason: 'Not found' }, { status: 404, headers });
  const session = await resolvePortalSession();
  if (session.mustChangePassword) return NextResponse.json({ ok: false, mustChangePassword: true, reason: MUST_CHANGE_REASON }, { status: 403, headers });
  const result = await handle(await ctxFor(request, session));
  if (result.kind === 'json') return NextResponse.json(result.body, { status: result.status, headers });
  const target = result.location.startsWith('https://') ? result.location : new URL(result.location, request.url).toString();
  const res = NextResponse.redirect(target, { status: 303, headers });
  if (result.cookie) {
    res.cookies.set(OAUTH_COOKIE, result.cookie.value, { httpOnly: true, secure: cookieSecure(), sameSite: 'lax', path: OAUTH_COOKIE_PATH, maxAge: result.cookie.maxAge });
  }
  return res;
}

export async function runGoogleSales(request: Request, handle: (ctx: GoogleSalesCtx) => Promise<SalesResult>): Promise<NextResponse> {
  const enabled = isPortalsEnabled();
  if (!enabled) return NextResponse.json({ ok: false, reason: 'Not found' }, { status: 404, headers });
  const session = await resolvePortalSession();
  if (session.mustChangePassword) return NextResponse.json({ ok: false, mustChangePassword: true, reason: MUST_CHANGE_REASON }, { status: 403, headers });
  const result = await handle({
    enabled,
    access: session.access,
    identity: session.identity,
    request,
    store: getSalesStore(),
    today: nyToday(),
    google: { env: process.env, store: storeOrNull(), fetch: (input, init) => fetch(input, init) },
  });
  return NextResponse.json(result.body, { status: result.status, headers });
}

// For portal pages (server components). Never throws.
export async function googleViewFor(session: PortalSession): Promise<{ status: GoogleStatusView; team: TeamConnectionRow[] | null }> {
  const base = { env: process.env, store: storeOrNull(), email: session.access.email ?? session.identity.email, isAdmin: session.access.isAdmin };
  const [status, team] = await Promise.all([readStatus(base), readTeam(base)]);
  if (!team) return { status, team };
  // Known portal people without a row show as not connected.
  const known = new Set(team.map((row) => row.ownerEmail));
  const rest = [...ADMIN_EMAILS, ...SALES_MANAGER_EMAILS, ...PURCHASING_EMAILS, ...MARKETING_COORDINATOR_EMAILS]
    .map((email) => email.toLowerCase())
    .filter((email, i, all) => all.indexOf(email) === i && !known.has(email))
    .map((ownerEmail) => ({ ownerEmail, connected: false, connectedAt: null }));
  return { status, team: [...team, ...rest] };
}
