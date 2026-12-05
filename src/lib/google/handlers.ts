// Google linking handlers (P21). Pure apart from injected dependencies (env,
// store, fetch, clock), so scripts/google-selftest.ts drives them offline.
//
// Rules:
// - Portals flag off or nobody signed in: 404, like every portal route.
// - Env missing, table missing or store unreachable: the UI says
//   "Google connection isn't set up yet"; nothing throws and nothing calls Google.
// - Tokens never appear in a response body, a redirect, or a log line.
// - Every Google call is the direct result of one click by the signed-in person.

import { normalizeEmail } from '@/lib/portals/model';
import { GOOGLE_WORKSPACE_DOMAIN, SCOPE_CALENDAR_EVENTS, SCOPE_GMAIL_SEND, isWorkspaceIdentity, readGoogleConfig, type GoogleConfig } from './config';
import { open, seal } from './crypto';
import { exchangeCode, refreshAccess, revokeToken, userInfo, type Fetch } from './api';
import { OAUTH_COOKIE, OAUTH_TTL_SECONDS, authorizationUrl, checkPending, isExactRedirect, newPending, safeNext, sealPending } from './oauth';
import type { GoogleStore } from './store';
import type { GoogleStatusView, TeamConnectionRow } from './shared';

export type GoogleCtx = {
  enabled: boolean;
  signedIn: boolean;
  email: string | null;
  userId: string | null;
  isAdmin: boolean;
  request: Request;
  env: Record<string, string | undefined>;
  store: GoogleStore | null;
  fetch: Fetch;
  cookie: string | null;
  now?: number;
};

export type JsonResult = { kind: 'json'; status: number; body: Record<string, unknown> };
export type RedirectResult = { kind: 'redirect'; location: string; cookie: { value: string; maxAge: number } | null };
export type GoogleResult = JsonResult | RedirectResult;

const NOT_FOUND: JsonResult = { kind: 'json', status: 404, body: { ok: false, reason: 'Not found' } };
const NOT_SET_UP_BODY = { ok: false, configured: false, reason: "Google connection isn't set up yet." };

export function ownerOf(ctx: Pick<GoogleCtx, 'email'>): string | null {
  const email = normalizeEmail(ctx.email);
  return email && email.endsWith(`@${GOOGLE_WORKSPACE_DOMAIN}`) ? email : null;
}

function gate(ctx: GoogleCtx): JsonResult | null {
  if (!ctx.enabled || !ctx.signedIn) return NOT_FOUND;
  return null;
}

export function hasScope(scopes: readonly string[], scope: string): boolean {
  return scopes.includes(scope);
}

// What the portal card shows. Never throws.
export async function readStatus(ctx: Pick<GoogleCtx, 'env' | 'store' | 'email'>): Promise<GoogleStatusView> {
  try {
    if (!readGoogleConfig(ctx.env).ok || !ctx.store) return { kind: 'not_configured' };
    const owner = ownerOf(ctx);
    if (!owner) return { kind: 'disconnected' };
    const res = await ctx.store.status(owner);
    if (res.state === 'absent') return { kind: 'not_configured' };
    if (res.state !== 'ok') return { kind: 'unavailable' };
    if (!res.value) return { kind: 'disconnected' };
    return {
      kind: 'connected',
      googleEmail: res.value.googleEmail,
      scopes: res.value.scopes,
      connectedAt: res.value.connectedAt,
      gmail: hasScope(res.value.scopes, SCOPE_GMAIL_SEND),
      calendar: hasScope(res.value.scopes, SCOPE_CALENDAR_EVENTS),
    };
  } catch {
    return { kind: 'unavailable' };
  }
}

// Admins only: connected or not, per person. Null when not set up.
export async function readTeam(ctx: Pick<GoogleCtx, 'env' | 'store' | 'isAdmin'>): Promise<TeamConnectionRow[] | null> {
  if (!ctx.isAdmin) return null;
  try {
    if (!readGoogleConfig(ctx.env).ok || !ctx.store) return null;
    const res = await ctx.store.team();
    return res.state === 'ok' ? res.value : null;
  } catch {
    return null;
  }
}

function back(next: string, outcome: string): RedirectResult {
  return { kind: 'redirect', location: `${safeNext(next)}?google=${encodeURIComponent(outcome)}`, cookie: { value: '', maxAge: 0 } };
}

// GET /api/google/oauth/start?next=/sales
export async function handleStart(ctx: GoogleCtx): Promise<GoogleResult> {
  const closed = gate(ctx);
  if (closed) return closed;
  const url = new URL(ctx.request.url);
  const next = safeNext(url.searchParams.get('next'));
  const site = ctx.request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return { kind: 'json', status: 403, body: { ok: false, reason: 'Request was rejected.' } };
  const cfg = readGoogleConfig(ctx.env);
  if (!cfg.ok || !ctx.store) return back(next, 'not_set_up');
  const owner = ownerOf(ctx);
  if (!owner) return back(next, 'wrong_domain');
  const probe = await ctx.store.status(owner);
  if (probe.state !== 'ok') return back(next, 'not_set_up');
  const pending = newPending(owner, next, ctx.now);
  return { kind: 'redirect', location: authorizationUrl(cfg.config, pending), cookie: { value: sealPending(cfg.config.encKey, pending), maxAge: OAUTH_TTL_SECONDS } };
}

// GET /api/google/oauth/callback?code=…&state=…
export async function handleCallback(ctx: GoogleCtx): Promise<GoogleResult> {
  const closed = gate(ctx);
  if (closed) return closed;
  const cfg = readGoogleConfig(ctx.env);
  if (!cfg.ok || !ctx.store) return back('/sales', 'not_set_up');
  const config: GoogleConfig = cfg.config;
  if (!isExactRedirect(config, ctx.request.url)) return back('/sales', 'failed');
  const url = new URL(ctx.request.url);
  const owner = ownerOf(ctx);
  const checked = checkPending(config.encKey, ctx.cookie, url.searchParams.get('state'), owner, ctx.now);
  if (!checked.ok) return back('/sales', checked.reason === 'expired' ? 'expired' : 'failed');
  const { pending } = checked;
  if (url.searchParams.get('error')) return back(pending.next, 'cancelled');
  const code = url.searchParams.get('code');
  if (!code || code.length > 2048) return back(pending.next, 'failed');

  const grant = await exchangeCode(ctx.fetch, config, code, pending.verifier);
  if (!grant.ok) return back(pending.next, 'failed');
  const { accessToken, refreshToken, scopes } = grant.grant;
  const discard = async () => {
    await revokeToken(ctx.fetch, refreshToken ?? accessToken);
  };
  const who = await userInfo(ctx.fetch, accessToken);
  if (!who.ok) {
    await discard();
    return back(pending.next, 'failed');
  }
  if (!isWorkspaceIdentity(who.info)) {
    await discard();
    return back(pending.next, 'wrong_domain');
  }
  const googleEmail = who.info.email.trim().toLowerCase();
  if (googleEmail !== pending.owner) {
    await discard();
    return back(pending.next, 'wrong_account');
  }
  if (!refreshToken) {
    await discard();
    return back(pending.next, 'no_offline');
  }
  const saved = await ctx.store.save({
    ownerEmail: pending.owner,
    ownerUserId: ctx.userId,
    googleEmail,
    googleSub: who.info.sub,
    scopes: scopes.filter((s) => /^[\w:/.\-]{1,200}$/.test(s)).slice(0, 20),
    refreshTokenCiphertext: seal(config.encKey, 'refresh_token', pending.owner, refreshToken),
  });
  if (saved.state !== 'ok') {
    await discard();
    return back(pending.next, 'not_set_up');
  }
  return back(pending.next, 'connected');
}

function writeCheck(request: Request): JsonResult | null {
  if (request.method !== 'POST') return { kind: 'json', status: 405, body: { ok: false, reason: 'Method not allowed.' } };
  if (request.headers.get('x-cedargrowth-portal') !== '1') return { kind: 'json', status: 403, body: { ok: false, reason: 'Request was rejected.' } };
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return { kind: 'json', status: 403, body: { ok: false, reason: 'Request was rejected.' } };
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return { kind: 'json', status: 403, body: { ok: false, reason: 'Request was rejected.' } };
  return null;
}

// POST /api/google/disconnect. Revokes at Google, then deletes the row. The
// row is deleted even when Google says the token is already gone.
export async function handleDisconnect(ctx: GoogleCtx): Promise<JsonResult> {
  const closed = gate(ctx);
  if (closed) return closed;
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const cfg = readGoogleConfig(ctx.env);
  if (!cfg.ok || !ctx.store) return { kind: 'json', status: 503, body: NOT_SET_UP_BODY };
  const owner = ownerOf(ctx);
  if (!owner) return { kind: 'json', status: 404, body: { ok: false, reason: 'No Google connection.' } };
  const token = await ctx.store.tokenFor(owner);
  if (token.state === 'absent') return { kind: 'json', status: 503, body: NOT_SET_UP_BODY };
  if (token.state !== 'ok') return { kind: 'json', status: 503, body: { ok: false, reason: 'The Google connection could not be read.' } };
  if (!token.value) return { kind: 'json', status: 200, body: { ok: true, revoked: false, message: 'Google was not connected.' } };
  const plain = open(cfg.config.encKey, 'refresh_token', owner, token.value);
  let revoked = false;
  if (plain) {
    const res = await revokeToken(ctx.fetch, plain);
    if (!res.ok) return { kind: 'json', status: 502, body: { ok: false, reason: 'Google did not confirm the revoke. Nothing was removed; try again.' } };
    revoked = true;
  }
  const removed = await ctx.store.remove(owner);
  if (removed.state !== 'ok') return { kind: 'json', status: 503, body: { ok: false, reason: 'Revoked at Google, but the saved connection could not be removed. Try again.' } };
  return { kind: 'json', status: 200, body: { ok: true, revoked, message: revoked ? 'Disconnected. Access is revoked at Google.' : 'Disconnected. The saved token could not be read, so it was removed; also remove CedarGrowth at myaccount.google.com/permissions.' } };
}

// For a user-initiated Gmail or Calendar call: a fresh access token from the
// stored refresh token. The access token is used once and never stored.
export async function accessTokenFor(ctx: GoogleCtx, scope: string): Promise<{ ok: true; token: string; googleEmail: string } | { ok: false; result: JsonResult }> {
  const cfg = readGoogleConfig(ctx.env);
  if (!cfg.ok || !ctx.store) return { ok: false, result: { kind: 'json', status: 503, body: NOT_SET_UP_BODY } };
  const owner = ownerOf(ctx);
  if (!owner) return { ok: false, result: { kind: 'json', status: 409, body: { ok: false, reason: 'Connect Google first.' } } };
  const status = await ctx.store.status(owner);
  if (status.state === 'absent') return { ok: false, result: { kind: 'json', status: 503, body: NOT_SET_UP_BODY } };
  if (status.state !== 'ok') return { ok: false, result: { kind: 'json', status: 503, body: { ok: false, reason: 'The Google connection could not be read.' } } };
  if (!status.value) return { ok: false, result: { kind: 'json', status: 409, body: { ok: false, reason: 'Connect Google first.' } } };
  if (!hasScope(status.value.scopes, scope)) return { ok: false, result: { kind: 'json', status: 409, body: { ok: false, reason: 'Google access for this was not granted. Disconnect and connect again to allow it.' } } };
  const sealed = await ctx.store.tokenFor(owner);
  if (sealed.state !== 'ok' || !sealed.value) return { ok: false, result: { kind: 'json', status: 503, body: { ok: false, reason: 'The Google connection could not be read.' } } };
  const plain = open(cfg.config.encKey, 'refresh_token', owner, sealed.value);
  if (!plain) return { ok: false, result: { kind: 'json', status: 409, body: { ok: false, reason: 'The saved Google connection could not be read. Disconnect and connect again.' } } };
  const fresh = await refreshAccess(ctx.fetch, cfg.config, plain);
  if (!fresh.ok) return { ok: false, result: { kind: 'json', status: 409, body: { ok: false, reason: fresh.code === 'invalid_grant' ? 'Google access was revoked or expired. Connect Google again.' : 'Google did not respond. Nothing was sent.' } } };
  await ctx.store.touchUsed(owner);
  return { ok: true, token: fresh.accessToken, googleEmail: status.value.googleEmail };
}

// GET /api/google/status. The signed-in person's own status, no token.
export async function handleStatus(ctx: GoogleCtx): Promise<JsonResult> {
  const closed = gate(ctx);
  if (closed) return closed;
  return { kind: 'json', status: 200, body: { ok: true, status: await readStatus(ctx) } };
}

export { OAUTH_COOKIE };
