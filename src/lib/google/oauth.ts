// OAuth 2.0 web-server flow helpers (P21): state (CSRF), PKCE (S256), the
// authorization URL and the sealed state cookie. Pure apart from randomness.

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { GOOGLE_ENDPOINTS, GOOGLE_SCOPES, GOOGLE_WORKSPACE_DOMAIN, type GoogleConfig } from './config';
import { open, seal } from './crypto';

export const OAUTH_COOKIE = 'cg_google_oauth';
export const OAUTH_COOKIE_PATH = '/api/google/oauth';
export const OAUTH_TTL_SECONDS = 600;

// Where a finished or skipped connection may send someone. Nothing else.
export const ALLOWED_NEXT = ['/sales', '/admin', '/purchasing', '/marketing'] as const;
export function safeNext(value: unknown): string {
  return typeof value === 'string' && (ALLOWED_NEXT as readonly string[]).includes(value) ? value : '/sales';
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

// RFC 7636: 43 to 128 characters from the unreserved set.
export function isVerifier(value: string): boolean {
  return /^[A-Za-z0-9._~-]{43,128}$/.test(value);
}

export function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

export function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

export type OAuthPending = { state: string; verifier: string; owner: string; next: string; exp: number };

export function newPending(owner: string, next: string, now = Date.now()): OAuthPending {
  return { state: randomToken(32), verifier: randomToken(48), owner, next: safeNext(next), exp: Math.floor(now / 1000) + OAUTH_TTL_SECONDS };
}

export function sealPending(key: Buffer, pending: OAuthPending): string {
  return seal(key, 'oauth_state', 'cookie', JSON.stringify(pending));
}

export type PendingCheck = { ok: true; pending: OAuthPending } | { ok: false; reason: 'missing' | 'tampered' | 'expired' | 'state_mismatch' | 'wrong_user' };

// Validates the callback against the cookie: it must decrypt, be unexpired,
// carry the same state (constant time) and belong to the signed-in person.
export function checkPending(key: Buffer, cookie: string | null | undefined, state: string | null, owner: string | null, now = Date.now()): PendingCheck {
  if (!cookie) return { ok: false, reason: 'missing' };
  const raw = open(key, 'oauth_state', 'cookie', cookie);
  if (!raw) return { ok: false, reason: 'tampered' };
  let pending: OAuthPending;
  try {
    pending = JSON.parse(raw) as OAuthPending;
  } catch {
    return { ok: false, reason: 'tampered' };
  }
  if (typeof pending.state !== 'string' || typeof pending.verifier !== 'string' || !isVerifier(pending.verifier) || typeof pending.owner !== 'string' || typeof pending.exp !== 'number') return { ok: false, reason: 'tampered' };
  if (pending.exp < Math.floor(now / 1000)) return { ok: false, reason: 'expired' };
  if (!state || !sameToken(state, pending.state)) return { ok: false, reason: 'state_mismatch' };
  if (!owner || owner !== pending.owner) return { ok: false, reason: 'wrong_user' };
  return { ok: true, pending: { ...pending, next: safeNext(pending.next) } };
}

export function authorizationUrl(config: GoogleConfig, pending: OAuthPending): string {
  const url = new URL(GOOGLE_ENDPOINTS.authorize);
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', GOOGLE_SCOPES.join(' '));
  url.searchParams.set('access_type', 'offline');
  // consent: so Google returns a refresh token on every connect.
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('include_granted_scopes', 'false');
  url.searchParams.set('hd', GOOGLE_WORKSPACE_DOMAIN);
  url.searchParams.set('login_hint', pending.owner);
  url.searchParams.set('state', pending.state);
  url.searchParams.set('code_challenge', pkceChallenge(pending.verifier));
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

// The callback must arrive at exactly the configured redirect URI.
export function isExactRedirect(config: GoogleConfig, requestUrl: string): boolean {
  try {
    const got = new URL(requestUrl);
    const want = new URL(config.redirectUri);
    return got.origin === want.origin && got.pathname === want.pathname;
  } catch {
    return false;
  }
}
