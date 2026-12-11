// Self-test for Google linking (P21). Synthetic fixtures only: no network, no
// database, no Google project, no real tokens. fetch is a recorder.
// Covers: OAuth state and PKCE helpers, the authorization URL, the sealed
// state cookie, the Workspace domain check, token encrypt/decrypt round trip,
// graceful degradation with env or table missing, the callback, disconnect
// (revoke then delete), and the Sales email and meeting actions.
// Run: npm run test:google

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GOOGLE_ENV_NAMES, GOOGLE_SCOPES, SCOPE_CALENDAR_EVENTS, SCOPE_GMAIL_SEND, decodeKey, isWorkspaceIdentity, readGoogleConfig } from '../src/lib/google/config.ts';
import { open, seal } from '../src/lib/google/crypto.ts';
import { OAUTH_TTL_SECONDS, authorizationUrl, checkPending, isExactRedirect, isVerifier, newPending, pkceChallenge, safeNext, sealPending } from '../src/lib/google/oauth.ts';
import { accessTokenFor, handleCallback, handleDisconnect, handleStart, handleStatus, readStatus, readTeam, type GoogleCtx } from '../src/lib/google/handlers.ts';
import { buildRawMessage, parseAddressList, validateCompose, validateMeeting } from '../src/lib/google/message.ts';
import { handleSalesEmail, handleSalesMeeting, type GoogleSalesCtx } from '../src/lib/google/salesActions.ts';
import type { ConnectionWrite, GoogleStore } from '../src/lib/google/store.ts';
import { NOT_SET_UP } from '../src/lib/google/shared.ts';
import { googleNotice } from '../src/lib/google/notice.ts';
import { resolvePortalAccess } from '../src/lib/portals/access.ts';
import type { SalesStore, SalesUpdateCall } from '../src/lib/sales/store.ts';
import type { PortalAccount } from '../src/lib/sales/today.ts';
import { ConnectGoogleStep } from '../src/components/google/ConnectGoogleStep.tsx';

let failed = 0;
let passed = 0;
function check(ok: boolean, message: string) {
  if (!ok) {
    failed += 1;
    console.error('FAIL:', message);
  } else {
    passed += 1;
  }
}

// Every console line during the run, to prove no secret is ever logged.
const logged: string[] = [];
for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
  const original = console[level].bind(console);
  console[level] = (...args: unknown[]) => {
    logged.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
    original(...args);
  };
}

const KEY_B64 = Buffer.alloc(32, 7).toString('base64');
const ENV = {
  GOOGLE_OAUTH_CLIENT_ID: 'test-client.apps.googleusercontent.com',
  GOOGLE_OAUTH_CLIENT_SECRET: 'test-client-secret-value',
  GOOGLE_OAUTH_REDIRECT_URI: 'https://cedargrowth.example/api/google/oauth/callback',
  GOOGLE_TOKEN_ENC_KEY: KEY_B64,
};
const KEY = decodeKey(KEY_B64) as Buffer;
const REFRESH = '1//test-refresh-token-SECRET-abc';
const ACCESS = 'ya29.test-access-token-SECRET-xyz';
const SECRETS = [REFRESH, ACCESS, ENV.GOOGLE_OAUTH_CLIENT_SECRET];

// ---------- config ----------
{
  const none = readGoogleConfig({});
  check(!none.ok && none.missing.join(',') === GOOGLE_ENV_NAMES.join(','), 'with nothing set, all four names are reported missing');
  check(readGoogleConfig(ENV).ok, 'a full env reads as configured');
  check(!readGoogleConfig({ ...ENV, GOOGLE_TOKEN_ENC_KEY: Buffer.alloc(16).toString('base64') }).ok, 'a 16-byte key is refused (needs 32)');
  check(!readGoogleConfig({ ...ENV, GOOGLE_TOKEN_ENC_KEY: 'not base64 !!' }).ok, 'a non-base64 key is refused');
  check(!readGoogleConfig({ ...ENV, GOOGLE_OAUTH_REDIRECT_URI: 'http://cedargrowth.example/api/google/oauth/callback' }).ok, 'a plain-http redirect URI (not localhost) is refused');
  check(!readGoogleConfig({ ...ENV, GOOGLE_OAUTH_REDIRECT_URI: 'https://cedargrowth.example/api/google/oauth/callback?x=1' }).ok, 'a redirect URI with a query is refused');
  check(!readGoogleConfig({ ...ENV, GOOGLE_OAUTH_REDIRECT_URI: 'https://cedargrowth.example/elsewhere' }).ok, 'a redirect URI on another path is refused');
  check(readGoogleConfig({ ...ENV, GOOGLE_OAUTH_REDIRECT_URI: 'http://localhost:3000/api/google/oauth/callback' }).ok, 'http://localhost is allowed for local testing');
  check(GOOGLE_SCOPES.join(' ') === `openid email ${SCOPE_GMAIL_SEND} ${SCOPE_CALENDAR_EVENTS}`, 'scopes are exactly openid, email, gmail.send, calendar.events');
}

// ---------- PKCE and state ----------
{
  // RFC 7636 Appendix B.
  check(pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk') === 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM', 'S256 challenge matches the RFC 7636 test vector');
  const a = newPending('rep1@cedargrowthco.com', '/sales', 1_000_000);
  const b = newPending('rep1@cedargrowthco.com', '/sales', 1_000_000);
  check(isVerifier(a.verifier) && a.verifier.length >= 43 && a.verifier.length <= 128, 'the verifier is 43 to 128 unreserved characters');
  check(a.state !== b.state && a.verifier !== b.verifier && a.state.length >= 40, 'state and verifier are fresh and long each time');
  check(!isVerifier('short') && !isVerifier('x'.repeat(129)) && !isVerifier(`${'a'.repeat(43)}+`), 'malformed verifiers are refused');
  check(safeNext('https://evil.example') === '/sales' && safeNext('//evil.example') === '/sales' && safeNext('/admin') === '/admin', 'next is limited to the four portal paths');

  const config = (readGoogleConfig(ENV) as { ok: true; config: Parameters<typeof authorizationUrl>[0] }).config;
  const url = new URL(authorizationUrl(config, a));
  const q = url.searchParams;
  check(url.origin + url.pathname === 'https://accounts.google.com/o/oauth2/v2/auth', 'authorization goes to Google\'s v2 endpoint');
  check(q.get('response_type') === 'code' && q.get('access_type') === 'offline' && q.get('prompt') === 'consent', 'code flow with offline access and consent (refresh token)');
  check(q.get('code_challenge_method') === 'S256' && q.get('code_challenge') === pkceChallenge(a.verifier) && !url.toString().includes(a.verifier), 'PKCE S256 challenge sent; the verifier is never in the URL');
  check(q.get('state') === a.state && q.get('hd') === 'cedargrowthco.com' && q.get('login_hint') === 'rep1@cedargrowthco.com', 'state, hd hint and login hint are set');
  check(q.get('redirect_uri') === ENV.GOOGLE_OAUTH_REDIRECT_URI && q.get('scope') === GOOGLE_SCOPES.join(' '), 'exact redirect URI and the minimal scopes');
  check(!url.toString().includes('gmail.readonly') && !url.toString().includes('gmail.metadata') && !url.toString().includes(ENV.GOOGLE_OAUTH_CLIENT_SECRET), 'no Gmail read scope and no client secret in the URL');

  const cookie = sealPending(KEY, a);
  check(!cookie.includes(a.verifier) && !cookie.includes(a.state), 'the state cookie is encrypted (no state or verifier in clear)');
  const ok = checkPending(KEY, cookie, a.state, 'rep1@cedargrowthco.com', 1_000_000 + 1000);
  check(ok.ok && ok.pending.verifier === a.verifier, 'a matching state, owner and unexpired cookie validates');
  check(checkPending(KEY, cookie, b.state, 'rep1@cedargrowthco.com', 1_000_000).ok === false, 'a different state is refused');
  check(checkPending(KEY, cookie, a.state, 'rep2@cedargrowthco.com', 1_000_000).ok === false, 'a cookie for another person is refused');
  const late = checkPending(KEY, cookie, a.state, 'rep1@cedargrowthco.com', 1_000_000 + (OAUTH_TTL_SECONDS + 5) * 1000);
  check(!late.ok && late.reason === 'expired', 'an expired cookie is refused');
  check(checkPending(KEY, null, a.state, 'rep1@cedargrowthco.com', 1_000_000).ok === false, 'no cookie is refused');
  const parts = cookie.split('.');
  const flipped = [parts[0], parts[1], parts[2].slice(0, -2) + (parts[2].endsWith('AA') ? 'BB' : 'AA'), parts[3]].join('.');
  check(checkPending(KEY, flipped, a.state, 'rep1@cedargrowthco.com', 1_000_000).ok === false, 'a tampered cookie is refused');
  check(checkPending(Buffer.alloc(32, 9), cookie, a.state, 'rep1@cedargrowthco.com', 1_000_000).ok === false, 'a cookie sealed with another key is refused');
  check(isExactRedirect(config, 'https://cedargrowth.example/api/google/oauth/callback?code=x&state=y'), 'the callback on the configured URI passes');
  check(!isExactRedirect(config, 'https://other.example/api/google/oauth/callback?code=x'), 'a callback on another host is refused');
}

// ---------- domain check ----------
{
  check(isWorkspaceIdentity({ email: 'rep1@cedargrowthco.com', email_verified: true, hd: 'cedargrowthco.com' }), 'a verified cedargrowthco.com Workspace identity passes');
  check(!isWorkspaceIdentity({ email: 'rep1@gmail.com', email_verified: true, hd: undefined }), 'gmail.com is refused');
  check(!isWorkspaceIdentity({ email: 'rep1@evil.example', email_verified: true, hd: 'cedargrowthco.com' }), 'an hd claim alone is not enough');
  check(!isWorkspaceIdentity({ email: 'rep1@cedargrowthco.com', email_verified: true, hd: undefined }), 'a cedargrowthco.com address without the Workspace hd claim is refused');
  check(!isWorkspaceIdentity({ email: 'rep1@cedargrowthco.com', email_verified: false, hd: 'cedargrowthco.com' }), 'an unverified address is refused');
  check(!isWorkspaceIdentity({ email: 'rep1@cedargrowthco.com.evil.example', email_verified: true, hd: 'cedargrowthco.com' }), 'a look-alike domain is refused');
  check(!isWorkspaceIdentity({ email: 'a@b@cedargrowthco.com', email_verified: true, hd: 'cedargrowthco.com' }), 'a double @ is refused');
  check(!isWorkspaceIdentity({ email: 'rep1@sub.cedargrowthco.com', email_verified: true, hd: 'cedargrowthco.com' }), 'a subdomain address is refused');
}

// ---------- token encryption ----------
{
  const one = seal(KEY, 'refresh_token', 'rep1@cedargrowthco.com', REFRESH);
  const two = seal(KEY, 'refresh_token', 'rep1@cedargrowthco.com', REFRESH);
  check(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(one) && !one.includes(REFRESH), 'the sealed token has the v1 format and no plaintext');
  check(one !== two, 'each seal uses a fresh IV');
  check(open(KEY, 'refresh_token', 'rep1@cedargrowthco.com', one) === REFRESH, 'encrypt then decrypt round-trips');
  check(open(KEY, 'refresh_token', 'rep2@cedargrowthco.com', one) === null, 'a token moved to another person does not decrypt');
  check(open(KEY, 'oauth_state', 'rep1@cedargrowthco.com', one) === null, 'a token used for another purpose does not decrypt');
  check(open(Buffer.alloc(32, 1), 'refresh_token', 'rep1@cedargrowthco.com', one) === null, 'the wrong key does not decrypt');
  const p = one.split('.');
  check(open(KEY, 'refresh_token', 'rep1@cedargrowthco.com', [p[0], p[1], p[2], Buffer.alloc(16).toString('base64url')].join('.')) === null, 'a wrong auth tag does not decrypt');
  check(open(KEY, 'refresh_token', 'rep1@cedargrowthco.com', 'garbage') === null, 'garbage does not decrypt');
}

// ---------- fixtures ----------
type Call = { url: string; init?: RequestInit };
function recorder(responses: Record<string, (call: Call) => Response>) {
  const calls: Call[] = [];
  const fetcher = async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const key = Object.keys(responses).find((k) => url.startsWith(k));
    if (!key) throw new Error(`unexpected fetch ${url}`);
    return responses[key]({ url, init });
  };
  return { calls, fetcher };
}
const jsonRes = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const GOOD = {
  'https://oauth2.googleapis.com/token': (call: Call) => {
    const body = new URLSearchParams(String(call.init?.body ?? ''));
    if (body.get('grant_type') === 'refresh_token') return jsonRes(200, { access_token: ACCESS, expires_in: 3599 });
    return jsonRes(200, { access_token: ACCESS, refresh_token: REFRESH, scope: GOOGLE_SCOPES.join(' '), token_type: 'Bearer' });
  },
  'https://openidconnect.googleapis.com/v1/userinfo': () => jsonRes(200, { sub: '1234567890', email: 'rep1@cedargrowthco.com', email_verified: true, hd: 'cedargrowthco.com' }),
  'https://oauth2.googleapis.com/revoke': () => jsonRes(200, {}),
  'https://gmail.googleapis.com/gmail/v1/users/me/messages/send': () => jsonRes(200, { id: 'msg-1' }),
  'https://www.googleapis.com/calendar/v3/calendars/primary/events': () => jsonRes(200, { id: 'evt-1', htmlLink: 'https://www.google.com/calendar/event?eid=abc' }),
};

class MemoryStore implements GoogleStore {
  rows = new Map<string, ConnectionWrite & { connectedAt: string }>();
  mode: 'ok' | 'absent' | 'unavailable' | 'throw';
  constructor(mode: 'ok' | 'absent' | 'unavailable' | 'throw' = 'ok') {
    this.mode = mode;
  }
  private gate<T>(value: () => T) {
    if (this.mode === 'throw') throw new Error('boom');
    if (this.mode === 'absent') return Promise.resolve({ state: 'absent' as const });
    if (this.mode === 'unavailable') return Promise.resolve({ state: 'unavailable' as const });
    return Promise.resolve({ state: 'ok' as const, value: value() });
  }
  status(owner: string) { return this.gate(() => { const r = this.rows.get(owner); return r ? { ownerEmail: owner, googleEmail: r.googleEmail, scopes: r.scopes, connectedAt: r.connectedAt } : null; }); }
  tokenFor(owner: string) { return this.gate(() => this.rows.get(owner)?.refreshTokenCiphertext ?? null); }
  save(row: ConnectionWrite) { return this.gate(() => { this.rows.set(row.ownerEmail, { ...row, connectedAt: '2026-12-04T15:00:00Z' }); return true as const; }); }
  remove(owner: string) { return this.gate(() => { this.rows.delete(owner); return true as const; }); }
  async touchUsed() {}
  team() { return this.gate(() => [...this.rows.keys()].map((ownerEmail) => ({ ownerEmail, connected: true, connectedAt: '2026-12-04T15:00:00Z' }))); }
}

function gctx(over: Partial<GoogleCtx> & { url?: string; method?: string; headers?: Record<string, string> } = {}): GoogleCtx {
  const { url = 'https://cedargrowth.example/api/google/status', method = 'GET', headers = {}, ...rest } = over;
  return {
    enabled: true,
    signedIn: true,
    email: 'rep1@cedargrowthco.com',
    userId: '11111111-1111-4111-8111-111111111111',
    isAdmin: false,
    request: new Request(url, { method, headers }),
    env: ENV,
    store: new MemoryStore(),
    fetch: recorder(GOOD).fetcher,
    cookie: null,
    ...rest,
  };
}
const noSecrets = (value: unknown) => SECRETS.every((s) => !JSON.stringify(value).includes(s));

async function main() {
  // ---------- graceful degradation ----------
  {
    check((await readStatus({ env: {}, store: new MemoryStore(), email: 'rep1@cedargrowthco.com' })).kind === 'not_configured', 'env missing: status is not configured');
    check((await readStatus({ env: ENV, store: null, email: 'rep1@cedargrowthco.com' })).kind === 'not_configured', 'no Supabase server client: status is not configured');
    check((await readStatus({ env: ENV, store: new MemoryStore('absent'), email: 'rep1@cedargrowthco.com' })).kind === 'not_configured', 'table missing (migration not applied): status is not configured');
    check((await readStatus({ env: ENV, store: new MemoryStore('unavailable'), email: 'rep1@cedargrowthco.com' })).kind === 'unavailable', 'store unreachable: status is unavailable, not an error');
    check((await readStatus({ env: ENV, store: new MemoryStore('throw'), email: 'rep1@cedargrowthco.com' })).kind === 'unavailable', 'a store that throws does not throw out of readStatus');
    check((await readStatus({ env: ENV, store: new MemoryStore(), email: 'rep1@cedargrowthco.com' })).kind === 'disconnected', 'configured, no row: not connected');
    check((await readTeam({ env: ENV, store: new MemoryStore('absent'), isAdmin: true })) === null, 'admin team list is hidden when the table is missing');
    check((await readTeam({ env: ENV, store: new MemoryStore(), isAdmin: false })) === null, 'non-admins never get the team list');

    const rec = recorder(GOOD);
    const start = await handleStart(gctx({ env: {}, fetch: rec.fetcher, url: 'https://cedargrowth.example/api/google/oauth/start?next=/admin' }));
    check(start.kind === 'redirect' && start.location === '/admin?google=not_set_up' && rec.calls.length === 0, 'start with env missing returns to the portal with "not set up" and calls nothing');
    const startAbsent = await handleStart(gctx({ store: new MemoryStore('absent'), fetch: rec.fetcher, url: 'https://cedargrowth.example/api/google/oauth/start?next=/sales' }));
    check(startAbsent.kind === 'redirect' && startAbsent.location === '/sales?google=not_set_up', 'start with the table missing returns "not set up"');
    const disc = await handleDisconnect(gctx({ env: {}, method: 'POST', headers: { 'x-cedargrowth-portal': '1' }, fetch: rec.fetcher }));
    check(disc.status === 503 && String(disc.body.reason).startsWith(NOT_SET_UP), 'disconnect with env missing says "Google connection isn\'t set up yet"');
    const tok = await accessTokenFor(gctx({ store: new MemoryStore('absent') }), SCOPE_GMAIL_SEND);
    check(!tok.ok && tok.result.status === 503 && String(tok.result.body.reason).startsWith(NOT_SET_UP), 'a send with the table missing says not set up and calls nothing');
    check((await handleStatus(gctx({ enabled: false }))).status === 404, 'portals flag off: 404');
    check((await handleStatus(gctx({ signedIn: false }))).status === 404, 'not signed in: 404');
    const html = renderToStaticMarkup(createElement(ConnectGoogleStep, { status: 'not_configured', landing: '/sales', email: 'rep1@cedargrowthco.com' }));
    check(html.includes("Google connection isn&#x27;t set up yet") && html.includes('Skip for now') && !html.includes('/api/google/oauth/start'), 'connect step, not set up: says so, offers Skip, no Connect button');
    const html2 = renderToStaticMarkup(createElement(ConnectGoogleStep, { status: 'disconnected', landing: '/purchasing', email: 'thomas@cedargrowthco.com' }));
    check(html2.includes('/api/google/oauth/start?next=%2Fpurchasing') && html2.includes('Skip for now'), 'connect step, configured: Connect Google and Skip for now');
  }

  // ---------- start and callback ----------
  const store = new MemoryStore();
  let cookie = '';
  let state = '';
  {
    const cross = await handleStart(gctx({ store, url: 'https://cedargrowth.example/api/google/oauth/start?next=/sales', headers: { 'sec-fetch-site': 'cross-site' } }));
    check(cross.kind === 'json' && cross.status === 403, 'start from another site is refused');
    const start = await handleStart(gctx({ store, url: 'https://cedargrowth.example/api/google/oauth/start?next=/sales' }));
    check(start.kind === 'redirect' && start.location.startsWith('https://accounts.google.com/') && !!start.cookie?.value, 'start sends the browser to Google with a sealed state cookie');
    if (start.kind === 'redirect' && start.cookie) {
      cookie = start.cookie.value;
      state = new URL(start.location).searchParams.get('state') ?? '';
    }
    const cbUrl = (s: string, extra = '') => `https://cedargrowth.example/api/google/oauth/callback?code=4%2Ftest-code&state=${encodeURIComponent(s)}${extra}`;

    const rec0 = recorder(GOOD);
    const csrf = await handleCallback(gctx({ store, cookie, fetch: rec0.fetcher, url: cbUrl('forged-state') }));
    check(csrf.kind === 'redirect' && csrf.location.endsWith('google=failed') && rec0.calls.length === 0 && store.rows.size === 0, 'a forged state is refused before any call to Google');
    const wrongHost = await handleCallback(gctx({ store, cookie, fetch: rec0.fetcher, url: cbUrl(state).replace('cedargrowth.example', 'evil.example') }));
    check(wrongHost.kind === 'redirect' && wrongHost.location.endsWith('google=failed') && rec0.calls.length === 0, 'a callback not on the exact redirect URI is refused');
    const otherUser = await handleCallback(gctx({ store, cookie, email: 'rep2@cedargrowthco.com', fetch: rec0.fetcher, url: cbUrl(state) }));
    check(otherUser.kind === 'redirect' && otherUser.location.endsWith('google=failed') && rec0.calls.length === 0, 'someone else finishing the flow is refused');
    const cancelled = await handleCallback(gctx({ store, cookie, fetch: rec0.fetcher, url: `https://cedargrowth.example/api/google/oauth/callback?error=access_denied&state=${encodeURIComponent(state)}` }));
    check(cancelled.kind === 'redirect' && cancelled.location === '/sales?google=cancelled' && rec0.calls.length === 0, 'cancel at Google comes back as cancelled');

    const recBad = recorder({ ...GOOD, 'https://openidconnect.googleapis.com/v1/userinfo': () => jsonRes(200, { sub: '9', email: 'someone@gmail.com', email_verified: true }) });
    const bad = await handleCallback(gctx({ store, cookie, fetch: recBad.fetcher, url: cbUrl(state) }));
    check(bad.kind === 'redirect' && bad.location === '/sales?google=wrong_domain' && store.rows.size === 0, 'a non-cedargrowthco.com Google account is rejected and nothing is saved');
    check(recBad.calls.some((c) => c.url.startsWith('https://oauth2.googleapis.com/revoke')), 'the rejected account\'s new grant is revoked at Google');
    const tokenCall = recBad.calls.find((c) => c.url === 'https://oauth2.googleapis.com/token');
    const sent = new URLSearchParams(String(tokenCall?.init?.body ?? ''));
    check(sent.get('redirect_uri') === ENV.GOOGLE_OAUTH_REDIRECT_URI && isVerifier(sent.get('code_verifier') ?? '') && sent.get('grant_type') === 'authorization_code', 'the code exchange sends the exact redirect URI and the PKCE verifier');

    const recOther = recorder({ ...GOOD, 'https://openidconnect.googleapis.com/v1/userinfo': () => jsonRes(200, { sub: '9', email: 'info@cedargrowthco.com', email_verified: true, hd: 'cedargrowthco.com' }) });
    const other = await handleCallback(gctx({ store, cookie, fetch: recOther.fetcher, url: cbUrl(state) }));
    check(other.kind === 'redirect' && other.location === '/sales?google=wrong_account' && store.rows.size === 0, 'a different cedargrowthco.com mailbox (e.g. info@) than the sign-in is rejected');

    const recNoRt = recorder({ ...GOOD, 'https://oauth2.googleapis.com/token': () => jsonRes(200, { access_token: ACCESS, scope: GOOGLE_SCOPES.join(' ') }) });
    const noRt = await handleCallback(gctx({ store, cookie, fetch: recNoRt.fetcher, url: cbUrl(state) }));
    check(noRt.kind === 'redirect' && noRt.location === '/sales?google=no_offline' && store.rows.size === 0, 'no refresh token: nothing saved');

    const recOk = recorder(GOOD);
    const done = await handleCallback(gctx({ store, cookie, fetch: recOk.fetcher, url: cbUrl(state) }));
    check(done.kind === 'redirect' && done.location === '/sales?google=connected' && done.cookie?.maxAge === 0, 'a good callback connects and clears the state cookie');
    const row = store.rows.get('rep1@cedargrowthco.com');
    check(!!row && row.refreshTokenCiphertext !== REFRESH && !row.refreshTokenCiphertext.includes(REFRESH), 'the refresh token is stored encrypted, never in clear');
    check(!!row && open(KEY, 'refresh_token', 'rep1@cedargrowthco.com', row.refreshTokenCiphertext) === REFRESH, 'the stored token decrypts back for its owner');
    check(!!row && row.scopes.includes(SCOPE_GMAIL_SEND) && row.googleEmail === 'rep1@cedargrowthco.com', 'granted scopes and the Google address are saved');
    check(noSecrets(done), 'the callback redirect carries no token');

    const status = await handleStatus(gctx({ store }));
    const view = status.body.status as { kind: string; googleEmail?: string; gmail?: boolean };
    check(view.kind === 'connected' && view.googleEmail === 'rep1@cedargrowthco.com' && view.gmail === true, 'status shows connected, the address and Gmail granted');
    check(noSecrets(status.body) && !JSON.stringify(status.body).includes(row?.refreshTokenCiphertext ?? '~'), 'status never returns the token or its ciphertext');
    const team = await readTeam({ env: ENV, store, isAdmin: true });
    check(!!team && team.length === 1 && team[0].connected && noSecrets(team) && !JSON.stringify(team).includes('v1.'), 'admins see connected yes/no only');
  }

  // ---------- sales email and meeting ----------
  const rep = resolvePortalAccess({ email: 'rep1@cedargrowthco.com', emailConfirmed: true, userId: '11111111-1111-4111-8111-111111111111', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
  const MINE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const THEIRS = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const account = (id: string, displayName: string, assignedRep: string): PortalAccount => ({ id, displayName, city: 'Buffalo', licenseRef: null, assignedRep, accountStage: 'pitched', wave: 1, priority: 'A', prioritySource: null, nextStep: null, followUpOn: null, stageChangedAt: null, lastTouchAt: null, lastTouchBy: null });
  const updates: SalesUpdateCall[] = [];
  const sales = {
    listAccounts: async () => ({ state: 'ok' as const, value: [account(MINE, 'Elm Street Cannabis', 'rep1@cedargrowthco.com'), account(THEIRS, 'Other Store', 'rep2@cedargrowthco.com')] }),
    salesUpdate: async (call: SalesUpdateCall) => { updates.push(call); return { state: 'ok' as const, value: { ok: true as const, taskId: null, crossover: null } }; },
  } as unknown as SalesStore;
  function sctx(path: string, body: Record<string, unknown>, fetcher: GoogleCtx['fetch'], headers: Record<string, string> = { 'x-cedargrowth-portal': '1', 'content-type': 'application/json' }): GoogleSalesCtx {
    return {
      enabled: true,
      access: rep,
      identity: { email: 'rep1@cedargrowthco.com', userId: '11111111-1111-4111-8111-111111111111' },
      request: new Request(`https://cedargrowth.example${path}`, { method: 'POST', headers, body: JSON.stringify(body) }),
      store: sales,
      today: '2026-12-04',
      env: {},
      google: { env: ENV, store, fetch: fetcher },
    };
  }
  {
    const rec = recorder(GOOD);
    const email = { accountId: MINE, to: 'buyer@elmstreet.example', subject: 'CedarGrowth samples', body: 'Hi,\nFollowing up on the samples.\n' };
    const noHeader = await handleSalesEmail(sctx('/api/sales/google/email', email, rec.fetcher, { 'content-type': 'application/json' }));
    check(noHeader.status === 403 && rec.calls.length === 0, 'a send without the same-origin portal header is refused and nothing is sent');
    const theirs = await handleSalesEmail(sctx('/api/sales/google/email', { ...email, accountId: THEIRS }, rec.fetcher));
    check(theirs.status === 404 && rec.calls.length === 0, 'a rep cannot email from another rep\'s account');
    const bulk = await handleSalesEmail(sctx('/api/sales/google/email', { ...email, to: 'a@x.example,b@x.example,c@x.example,d@x.example,e@x.example,f@x.example' }, rec.fetcher));
    check(bulk.status === 400 && rec.calls.length === 0, 'more than five recipients is refused (no bulk email)');
    const inject = await handleSalesEmail(sctx('/api/sales/google/email', { ...email, subject: 'Hi\r\nBcc: everyone@x.example' }, rec.fetcher));
    check(inject.status === 400 && rec.calls.length === 0, 'a header injection in the subject is refused');
    const ok = await handleSalesEmail(sctx('/api/sales/google/email', email, rec.fetcher));
    const gmailCalls = rec.calls.filter((c) => c.url.startsWith('https://gmail.googleapis.com/'));
    check(ok.status === 200 && ok.body.sent === true && ok.body.logged === true && gmailCalls.length === 1, 'one click sends exactly one Gmail message and logs it');
    const raw = Buffer.from(JSON.parse(String(gmailCalls[0]?.init?.body ?? '{}')).raw ?? '', 'base64url').toString('utf8');
    check(raw.includes('From: rep1@cedargrowthco.com') && raw.includes('To: buyer@elmstreet.example') && raw.includes('Subject: CedarGrowth samples') && !/^(Cc|Bcc):/im.test(raw), 'the message is from the rep, to the one recipient, no Cc or Bcc');
    check(String((gmailCalls[0]?.init?.headers as Record<string, string>)?.authorization) === `Bearer ${ACCESS}`, 'Gmail is called with a fresh access token from the refresh token');
    const last = updates[updates.length - 1];
    check(updates.length === 1 && last.accountId === MINE && last.channel === 'email' && last.summary.startsWith('Email sent from Gmail to buyer@elmstreet.example') && last.enforceOwner === true, 'the touch is logged through the existing Sales update, owner enforced');
    check(noSecrets(ok.body), 'the send reply carries no token');

    const recFail = recorder({ ...GOOD, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send': () => jsonRes(500, {}) });
    const before = updates.length;
    const fail = await handleSalesEmail(sctx('/api/sales/google/email', email, recFail.fetcher));
    check(fail.status === 502 && updates.length === before, 'a failed send logs nothing');
  }
  {
    const rec = recorder(GOOD);
    const meeting = { accountId: MINE, title: 'Buyer sit-down', date: '2026-12-10', time: '14:30', minutes: 45, attendees: 'buyer@elmstreet.example', location: 'Elm Street', description: '' };
    const past = await handleSalesMeeting(sctx('/api/sales/google/meeting', { ...meeting, date: '2026-12-01' }, rec.fetcher));
    check(past.status === 400 && rec.calls.length === 0, 'a meeting in the past is refused');
    const ok = await handleSalesMeeting(sctx('/api/sales/google/meeting', meeting, rec.fetcher));
    const cal = rec.calls.filter((c) => c.url.startsWith('https://www.googleapis.com/calendar/'));
    check(ok.status === 200 && ok.body.created === true && cal.length === 1, 'one click creates exactly one Calendar event');
    check(new URL(cal[0].url).searchParams.get('sendUpdates') === 'none', 'without "send invites" Google emails nobody');
    const payload = JSON.parse(String(cal[0].init?.body ?? '{}'));
    check(payload.start.dateTime === '2026-12-10T14:30:00' && payload.end.dateTime === '2026-12-10T15:15:00' && payload.start.timeZone === 'America/New_York' && payload.attendees[0].email === 'buyer@elmstreet.example', 'event times in New York and the optional attendee');
    const last = updates[updates.length - 1];
    check(last.summary.startsWith('Meeting scheduled in Google Calendar: Buyer sit-down, 2026-12-10 14:30') && last.followUpOn === '2026-12-10', 'the meeting is logged and the follow-up is the meeting day');
    const rec2 = recorder(GOOD);
    await handleSalesMeeting(sctx('/api/sales/google/meeting', { ...meeting, sendInvites: true }, rec2.fetcher));
    const cal2 = rec2.calls.find((c) => c.url.startsWith('https://www.googleapis.com/calendar/'));
    check(!!cal2 && new URL(cal2.url).searchParams.get('sendUpdates') === 'all', 'invites go out only when the rep ticks "send invites"');
    check(validateMeeting({ ...meeting, minutes: 7 }, '2026-12-04').ok === false && validateMeeting({ ...meeting, time: '25:00' }, '2026-12-04').ok === false, 'odd lengths and times are refused');
  }

  // ---------- disconnect ----------
  {
    const recFail = recorder({ ...GOOD, 'https://oauth2.googleapis.com/revoke': () => jsonRes(503, {}) });
    const kept = await handleDisconnect(gctx({ store, method: 'POST', headers: { 'x-cedargrowth-portal': '1' }, fetch: recFail.fetcher }));
    check(kept.status === 502 && store.rows.size === 1, 'if Google does not confirm the revoke, the row is kept and the person is told');
    const rec = recorder(GOOD);
    const noHeader = await handleDisconnect(gctx({ store, method: 'POST', fetch: rec.fetcher }));
    check(noHeader.status === 403 && rec.calls.length === 0, 'disconnect without the portal header is refused');
    const done = await handleDisconnect(gctx({ store, method: 'POST', headers: { 'x-cedargrowth-portal': '1' }, fetch: rec.fetcher }));
    const revoke = rec.calls.find((c) => c.url === 'https://oauth2.googleapis.com/revoke');
    check(done.status === 200 && done.body.revoked === true && store.rows.size === 0, 'disconnect revokes at Google and deletes the row');
    check(new URLSearchParams(String(revoke?.init?.body ?? '')).get('token') === REFRESH, 'the revoke sends the decrypted refresh token to Google (in the POST body, not the URL)');
    check(!revoke?.url.includes('token='), 'the token is not in the revoke URL');
    check(noSecrets(done.body), 'the disconnect reply carries no token');
    const after = await handleSalesEmail(sctx('/api/sales/google/email', { accountId: MINE, to: 'a@x.example', subject: 's', body: 'b' }, rec.fetcher));
    check(after.status === 409 && String(after.body.reason).includes('Connect Google first'), 'after disconnect, sending asks to connect first');
  }

  // ---------- message helpers ----------
  {
    check(parseAddressList('a@x.example, A@X.example; b@x.example', 5).ok && (parseAddressList('a@x.example, A@X.example; b@x.example', 5) as { list: string[] }).list.length === 2, 'addresses are normalized and de-duplicated');
    check(!parseAddressList('a@x.example\r\nBcc: b@x.example', 5).ok, 'a line break in addresses is refused');
    check(validateCompose({ to: 'a@x.example', subject: '', body: 'x' }).ok === false && validateCompose({ to: '', subject: 's', body: 'x' }).ok === false, 'subject and recipient are required');
    let threw = false;
    try {
      buildRawMessage({ from: 'a@x.example', to: ['b@x.example'], subject: 'x\nBcc: c@x.example', body: 'b' });
    } catch {
      threw = true;
    }
    check(threw, 'the raw builder refuses a header line break even if called directly');
    const raw = Buffer.from(buildRawMessage({ from: 'a@x.example', to: ['b@x.example'], subject: 'Café samples', body: 'é' }), 'base64url').toString('utf8');
    check(raw.includes('Subject: =?UTF-8?B?') && raw.includes('charset="UTF-8"'), 'non-ASCII subjects are encoded');
  }

  // ---------- source rails ----------
  {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(name)) files.push(p);
      }
    };
    walk('src');
    const all = files.map((f) => [f, readFileSync(f, 'utf8')] as const);
    check(!all.some(([, s]) => /gmail\.(readonly|modify|metadata)|mail\.google\.com\/|auth\/calendar['"\s]/.test(s)), 'no Gmail read, modify, full-mail or full-calendar scope anywhere in src');
    const client = all.filter(([, s]) => s.startsWith("'use client'"));
    check(client.every(([, s]) => !/@\/lib\/google\/(config|crypto|handlers|store|route|api|oauth|salesActions)/.test(s)), 'client components import only the client-safe Google module');
    check(all.filter(([f]) => f.includes('/google/')).every(([, s]) => !/console\.(log|info|warn|error|debug)/.test(s)), 'the Google modules never write to the console');
    check(!all.some(([, s]) => /info@cedargrowthco\.com/.test(s) && /google/i.test(s) && /attendee/i.test(s)), 'no automatic info@ invite');
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string> };
    check(!Object.keys(pkg.dependencies).some((d) => d !== 'jose' && /google|oauth|jose|openid/i.test(d)), 'no new Google or OAuth dependency');
    check(googleNotice('connected')?.text === 'Google is connected.' && googleNotice('connected')?.ok === true, 'a server caller can run googleNotice');
    check(googleNotice(undefined) === null && googleNotice(['connected']) === null && googleNotice('nope') === null, 'googleNotice ignores missing and unknown codes');
    check(googleNotice('not_set_up')?.text === `${NOT_SET_UP}.`, 'the not set up notice uses the shared line');
    for (const page of ['src/app/admin/page.tsx', 'src/app/sales/page.tsx', 'src/app/purchasing/page.tsx', 'src/app/marketing/page.tsx']) {
      const source = readFileSync(page, 'utf8');
      const imports = source.split('\n').filter((line) => line.trimStart().startsWith('import '));
      check(imports.some((line) => line.includes("from '@/lib/google/notice'")), `${page} imports googleNotice from the server module`);
      check(!imports.some((line) => line.includes('googleNotice') && line.includes("from '@/components/google/GoogleConnectionCard'")), `${page} does not import googleNotice from the client module`);
    }
    const mig = readFileSync('supabase/migrations/0156_crm_google_connections.sql', 'utf8');
    check(mig.includes('HELD FOR GARY') && /grant select \(id, owner_email, google_email, scopes, connected_at, updated_at, last_used_at\)/.test(mig) && !/grant select on table public\.crm_google_connections to authenticated/.test(mig), 'migration 0156 is marked held and grants authenticated no ciphertext column');
  }

  check(logged.every((line) => SECRETS.every((s) => !line.includes(s))), 'no token or client secret was ever logged');
  if (failed > 0) {
    console.error(`google selftest: ${failed} failed, ${passed} passed`);
    process.exit(1);
  }
  console.log(`google selftest: ${passed} checks passed`);
}

void main();
