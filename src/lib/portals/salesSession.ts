// Sales portal session cookies: sign-out revoke and access-token refresh.
// Pure decisions live here. The routes supply Supabase and the cookies.

export const ACCESS_REFRESH_LEAD_MS = 15 * 60 * 1000;
export const SALES_REFRESH_MAX_AGE = 60 * 60 * 24 * 30;
export const SALES_REMEMBER_COOKIE = 'sales-remember';

// null maxAge is a session cookie: the browser drops it when the window closes.
export function salesCookiePlan(remember: boolean, expiresIn: number): { accessMaxAge: number | null; refreshMaxAge: number | null; rememberMaxAge: number | null } {
  if (!remember) return { accessMaxAge: null, refreshMaxAge: null, rememberMaxAge: null };
  const access = Number.isFinite(expiresIn) && expiresIn > 0 ? Math.floor(expiresIn) : 3600;
  return { accessMaxAge: access, refreshMaxAge: SALES_REFRESH_MAX_AGE, rememberMaxAge: SALES_REFRESH_MAX_AGE };
}

export type RefreshPlan = 'missing' | 'keep' | 'rotate';

export type RefreshGrant = { accessToken: string; refreshToken: string; expiresIn: number };

export function salesSameOrigin(request: Request): boolean {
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

// exp is seconds since epoch in the JWT payload. A token we cannot read is
// treated as due for refresh rather than trusted.
export function jwtExpMs(token: string): number | null {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const padded = part.replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as { exp?: unknown };
    return typeof json.exp === 'number' && Number.isFinite(json.exp) ? json.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function planAccessRefresh(accessToken: string | null, refreshToken: string | null, nowMs: number, leadMs = ACCESS_REFRESH_LEAD_MS): RefreshPlan {
  if (!refreshToken) return 'missing';
  if (!accessToken) return 'rotate';
  const exp = jwtExpMs(accessToken);
  if (exp === null || exp - nowMs <= leadMs) return 'rotate';
  return 'keep';
}

export async function handleSalesSignOut(input: {
  sameOrigin: boolean;
  accessToken: string | null;
  refreshToken: string | null;
  revokeLocal: (tokens: { accessToken: string | null; refreshToken: string | null }) => Promise<boolean>;
}): Promise<{ status: number; body: Record<string, unknown>; clear: boolean }> {
  if (!input.sameOrigin) return { status: 403, body: { error: 'Request was rejected.' }, clear: false };
  if (input.accessToken || input.refreshToken) {
    try {
      await input.revokeLocal({ accessToken: input.accessToken, refreshToken: input.refreshToken });
    } catch {
      // The browser cookies are still cleared below. A dead token is already revoked.
    }
  }
  return { status: 200, body: { ok: true }, clear: true };
}

export async function handleSalesRefresh(input: {
  sameOrigin: boolean;
  remember: boolean;
  accessToken: string | null;
  refreshToken: string | null;
  nowMs: number;
  refresh: (refreshToken: string) => Promise<RefreshGrant | 'rejected' | 'unavailable'>;
}): Promise<{ status: number; body: Record<string, unknown>; session: RefreshGrant | null; clear: boolean }> {
  if (!input.sameOrigin) return { status: 403, body: { error: 'Request was rejected.' }, session: null, clear: false };
  if (!input.remember) {
    const exp = input.accessToken ? jwtExpMs(input.accessToken) : null;
    if (exp !== null && exp > input.nowMs) return { status: 200, body: { ok: true, refreshed: false }, session: null, clear: false };
    if (!input.accessToken && !input.refreshToken) return { status: 401, body: { ok: false, reason: 'Sign in again.' }, session: null, clear: false };
    return { status: 401, body: { ok: false, reason: 'Sign in again.' }, session: null, clear: true };
  }
  const plan = planAccessRefresh(input.accessToken, input.refreshToken, input.nowMs);
  if (plan === 'missing') return { status: 401, body: { ok: false, reason: 'Sign in again.' }, session: null, clear: false };
  if (plan === 'keep') return { status: 200, body: { ok: true, refreshed: false }, session: null, clear: false };
  let grant: RefreshGrant | 'rejected' | 'unavailable';
  try {
    grant = await input.refresh(input.refreshToken as string);
  } catch {
    grant = 'unavailable';
  }
  if (grant === 'unavailable') return { status: 503, body: { ok: false, reason: 'Sign-in could not be refreshed. Try again.' }, session: null, clear: false };
  if (grant === 'rejected') return { status: 401, body: { ok: false, reason: 'Sign in again.' }, session: null, clear: true };
  return { status: 200, body: { ok: true, refreshed: true }, session: grant, clear: false };
}
