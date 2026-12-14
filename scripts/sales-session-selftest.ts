// Sign-out revokes the server session, a password change revokes other
// sessions, and refresh rotates both cookies before the access token expires.

import { handleSetPassword, type PasswordAuth, type PasswordCtx } from '../src/lib/portals/password.ts';
import {
  ACCESS_REFRESH_LEAD_MS,
  handleSalesRefresh,
  handleSalesSignOut,
  jwtExpMs,
  planAccessRefresh,
  type RefreshGrant,
} from '../src/lib/portals/salesSession.ts';

let failed = 0;
function check(ok: boolean, message: string) {
  if (!ok) {
    failed += 1;
    process.stderr.write(`FAIL: ${message}\n`);
  } else {
    process.stdout.write(`ok: ${message}\n`);
  }
}

function token(expSeconds: number): string {
  const payload = Buffer.from(JSON.stringify({ exp: expSeconds })).toString('base64url');
  return `h.${payload}.s`;
}

const NOW = Date.parse('2026-12-14T18:00:00Z');
const HOUR = 60 * 60;
check(jwtExpMs(token(1_700_000_000)) === 1_700_000_000_000, 'the access token expiry is read from the payload');
check(jwtExpMs('not-a-token') === null, 'an unreadable token has no expiry');
check(planAccessRefresh(token(NOW / 1000 + HOUR), 'rt', NOW) === 'keep', 'a fresh access token is not rotated yet');
check(planAccessRefresh(token(NOW / 1000 + ACCESS_REFRESH_LEAD_MS / 1000), 'rt', NOW) === 'rotate', 'a token inside the lead window is rotated');
check(planAccessRefresh(null, 'rt', NOW) === 'rotate', 'a missing access cookie still refreshes from the refresh cookie');
check(planAccessRefresh(token(NOW / 1000 + HOUR), null, NOW) === 'missing', 'without a refresh cookie there is nothing to rotate');
check(planAccessRefresh('not-a-token', 'rt', NOW) === 'rotate', 'an unreadable access token is refreshed rather than trusted');

const origin = { 'x-cedargrowth-sales': '1', origin: 'https://www.cedargrowthco.com' };
let revoked: { accessToken: string | null; refreshToken: string | null } | null = null;
const signedOut = await handleSalesSignOut({
  sameOrigin: true,
  accessToken: 'at',
  refreshToken: 'rt',
  revokeLocal: async (tokens) => {
    revoked = tokens;
    return true;
  },
});
check(signedOut.status === 200 && signedOut.clear && revoked?.accessToken === 'at' && revoked.refreshToken === 'rt', 'sign-out revokes the current session and clears both cookies');
let crossCalls = 0;
const cross = await handleSalesSignOut({
  sameOrigin: false,
  accessToken: 'at',
  refreshToken: 'rt',
  revokeLocal: async () => {
    crossCalls += 1;
    return true;
  },
});
check(cross.status === 403 && !cross.clear && crossCalls === 0, 'a cross-origin sign-out does not revoke or clear');
const thrown = await handleSalesSignOut({
  sameOrigin: true,
  accessToken: 'at',
  refreshToken: 'rt',
  revokeLocal: async () => {
    throw new Error('down');
  },
});
check(thrown.status === 200 && thrown.clear, 'cookies are still cleared when the revoke call throws');

const grant: RefreshGrant = { accessToken: 'at-2', refreshToken: 'rt-2', expiresIn: 3600 };
let refreshCalls = 0;
const kept = await handleSalesRefresh({
  sameOrigin: true,
  accessToken: token(NOW / 1000 + HOUR),
  refreshToken: 'rt',
  nowMs: NOW,
  refresh: async () => {
    refreshCalls += 1;
    return grant;
  },
});
check(kept.status === 200 && kept.body.refreshed === false && kept.session === null && refreshCalls === 0, 'a fresh token does not call the refresh endpoint');
const rotated = await handleSalesRefresh({
  sameOrigin: true,
  accessToken: token(NOW / 1000 + 60),
  refreshToken: 'rt',
  nowMs: NOW,
  refresh: async (rt) => {
    check(rt === 'rt', 'refresh uses the refresh cookie');
    return grant;
  },
});
check(rotated.status === 200 && rotated.body.refreshed === true && rotated.session?.accessToken === 'at-2' && rotated.session.refreshToken === 'rt-2' && !rotated.clear, 'a due token rotates both cookies');
const rejected = await handleSalesRefresh({
  sameOrigin: true,
  accessToken: null,
  refreshToken: 'rt-dead',
  nowMs: NOW,
  refresh: async () => 'rejected',
});
check(rejected.status === 401 && rejected.clear && rejected.session === null, 'a rejected refresh token clears the cookies');
const down = await handleSalesRefresh({
  sameOrigin: true,
  accessToken: null,
  refreshToken: 'rt',
  nowMs: NOW,
  refresh: async () => 'unavailable',
});
check(down.status === 503 && !down.clear, 'a refresh outage keeps the cookies');

const NEW = 'quiet-river-lamp-42';
function passwordCtx(revoke: PasswordAuth['revokeOtherSessions'], currentOk: boolean): { ctx: PasswordCtx; updates: number; revokes: number } {
  let updates = 0;
  let revokes = 0;
  const auth: PasswordAuth = {
    async verifyLinkToken() { return null; },
    async currentUser() { return { id: 'user-1', email: 'rep1@cedargrowthco.com' }; },
    async checkPassword() { return currentOk; },
    async updatePassword() { updates += 1; return true; },
    async revokeOtherSessions(session) {
      revokes += 1;
      return revoke(session);
    },
  };
  return {
    get updates() { return updates; },
    get revokes() { return revokes; },
    ctx: {
      enabled: true,
      request: new Request('https://www.cedargrowthco.com/api/sales/password/set', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...origin, 'sec-fetch-site': 'same-origin' },
        body: JSON.stringify({ mode: 'change', currentPassword: 'old-password-value', password: NEW, confirm: NEW }),
      }),
      auth,
      salesAccessToken: 'at',
      salesRefreshToken: 'rt',
      isAdmin: false,
      rateAllowed: async () => true,
    },
  };
}

const changed = passwordCtx(async (session) => session.accessToken === 'at' && session.refreshToken === 'rt', true);
const changedResult = await handleSetPassword(changed.ctx);
check(changedResult.status === 200 && changed.updates === 1 && changed.revokes === 1, 'a password change revokes other sessions and keeps this one');
const wrong = passwordCtx(async () => true, false);
const wrongResult = await handleSetPassword(wrong.ctx);
check(wrongResult.status === 401 && wrong.updates === 0 && wrong.revokes === 0, 'a wrong current password changes nothing and revokes nothing');
const stuck = passwordCtx(async () => false, true);
const stuckResult = await handleSetPassword(stuck.ctx);
check(stuckResult.status === 503 && stuck.updates === 1 && stuck.revokes === 1, 'if other sessions cannot be signed out, the change is reported instead of looking finished');

if (failed > 0) {
  process.stderr.write(`${failed} failed\n`);
  process.exit(1);
}
process.stdout.write('sales session selftest passed\n');
