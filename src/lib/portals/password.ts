// Portal passwords: email + password only (no MFA, per Gary).
// - Set password: with a one-time link token (recovery or invite), when signed
//   in, by confirming the current password, or on a first sign-in that still
//   has a temporary password (mode "required").
// - Reset: the send path is a STUB. It returns "not configured" and sends
//   nothing until Gary approves the info@cedargrowthco.com sender. No
//   Supabase reset call is made, so Supabase sends nothing either.
// - Invite: when the server has wired invites, src/lib/portals/invite.ts
//   issues a temporary password. Without that wiring this file still returns
//   "not configured" and creates nothing.
// No secrets in code: the auth client is built from the existing public
// Supabase URL and publishable key at request time.

import { normalizeEmail } from './model';
import { issueInvite, type InviteOps } from './invite';
import { temporaryPasswordMatches } from './tempPassword';

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

export const MAIL_NOT_CONFIGURED =
  'Password emails are not set up yet, so nothing was sent. Ask an admin for help signing in.';

const COMMON = new Set([
  'password1234', 'password12345', 'password123456', '123456789012', 'qwertyuiop12', 'letmein12345',
  'cedargrowth12', 'cedargrowth123', 'cedargrowth2026', 'welcome12345', 'changeme1234', 'iloveyou1234',
]);

export function validateNewPassword(password: unknown, email: string | null): string | null {
  if (typeof password !== 'string') return 'Enter a new password.';
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  if (/^(.)\1+$/.test(password)) return 'Choose a password that is not one repeated character.';
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) return 'That password is too common.';
  const local = normalizeEmail(email)?.split('@')[0] ?? '';
  if (local.length >= 3 && lower.includes(local)) return 'Do not use your email name in the password.';
  return null;
}

export type MailKind = 'reset' | 'invite';
export type MailResult = { sent: false; configured: false; reason: string };

// The only send path for password emails. Stubbed on purpose: returns
// "not configured" and does nothing until Gary approves the sender.
export async function sendPasswordEmail(_kind: MailKind, _email: string): Promise<MailResult> {
  return { sent: false, configured: false, reason: MAIL_NOT_CONFIGURED };
}

export type RecoverySession = { accessToken: string; refreshToken: string; email: string | null };

export interface PasswordAuth {
  // Exchanges a one-time link token for a short session. Null when invalid.
  verifyLinkToken(tokenHash: string, type: 'recovery' | 'invite'): Promise<RecoverySession | null>;
  // The signed-in portal user behind the sales cookie, or null.
  currentUser(accessToken: string): Promise<{ id?: string | null; email: string | null; refreshToken?: string } | null>;
  // Re-checks the current password. Does not set cookies.
  checkPassword(email: string, password: string): Promise<boolean>;
  // Sets the password on the session's own user.
  updatePassword(session: { accessToken: string; refreshToken: string }, password: string): Promise<boolean>;
  // Signs out every other device. The session that just set the password stays.
  revokeOtherSessions(session: { accessToken: string; refreshToken: string }): Promise<boolean>;
}

export type PasswordCtx = {
  enabled: boolean;
  request: Request;
  auth: PasswordAuth | null;
  salesAccessToken: string | null;
  salesRefreshToken: string | null;
  isAdmin: boolean;
  // True when a portal session exists. Absent means "use the sales cookie".
  signedIn?: boolean;
  rateAllowed: () => Promise<boolean>;
  send?: (kind: MailKind, email: string) => Promise<MailResult>;
  // Present only when the server can store a temporary password. Absent: the
  // invite route stays the not-configured stub and creates nothing.
  invites?: InviteOps | null;
  landing?: string | null;
};

export type PasswordResult = { status: number; body: Record<string, unknown> };

const NOT_FOUND: PasswordResult = { status: 404, body: { ok: false, reason: 'Not found' } };
const REJECTED: PasswordResult = { status: 403, body: { ok: false, reason: 'Request was rejected.' } };
const TOKEN_RE = /^[A-Za-z0-9_-]{16,256}$/;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[A-Za-z]{2,}$/;

export const PASSWORD_WRITE_HEADER = 'x-cedargrowth-sales';

function sameOrigin(request: Request): boolean {
  if (request.headers.get(PASSWORD_WRITE_HEADER) !== '1') return false;
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    if (new URL(origin).origin !== new URL(request.url).origin) return false;
  } catch {
    return false;
  }
  const site = request.headers.get('sec-fetch-site');
  return !site || site === 'same-origin';
}

async function body(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const text = await request.text();
    if (text.length > 4000) return null;
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function handleSetPassword(ctx: PasswordCtx): Promise<PasswordResult> {
  if (!ctx.enabled) return NOT_FOUND;
  if (!sameOrigin(ctx.request)) return REJECTED;
  if (!(await ctx.rateAllowed())) return { status: 429, body: { ok: false, reason: 'Too many tries. Wait a few minutes.' } };
  if (!ctx.auth) return { status: 503, body: { ok: false, reason: 'Sign-in is not configured.' } };
  const b = await body(ctx.request);
  if (!b) return { status: 400, body: { ok: false, reason: 'Request could not be read.' } };
  if (typeof b.password !== 'string' || b.password !== b.confirm) return { status: 400, body: { ok: false, reason: 'The two passwords do not match.' } };

  if (b.mode === 'token') {
    const type = b.type === 'invite' ? 'invite' : b.type === 'recovery' ? 'recovery' : null;
    if (!type || typeof b.tokenHash !== 'string' || !TOKEN_RE.test(b.tokenHash)) return { status: 400, body: { ok: false, reason: 'This link is not valid. Ask an admin for a new one.' } };
    const session = await ctx.auth.verifyLinkToken(b.tokenHash, type);
    if (!session) return { status: 400, body: { ok: false, reason: 'This link is not valid or has expired. Ask an admin for a new one.' } };
    const bad = validateNewPassword(b.password, session.email);
    if (bad) return { status: 400, body: { ok: false, reason: bad } };
    const ok = await ctx.auth.updatePassword(session, b.password);
    if (!ok) return { status: 400, body: { ok: false, reason: 'The password could not be set. Try another one.' } };
    const others = await revokeOthers(ctx, session);
    if (others) return others;
    return { status: 200, body: { ok: true, next: '/sales/signin', message: 'Password set. Sign in with your email and new password.' } };
  }

  if (b.mode === 'change') {
    if (!ctx.salesAccessToken || !ctx.salesRefreshToken) return { status: 401, body: { ok: false, reason: 'Sign in first.' } };
    const user = await ctx.auth.currentUser(ctx.salesAccessToken);
    const email = normalizeEmail(user?.email ?? null);
    if (!user || !email) return { status: 401, body: { ok: false, reason: 'Sign in first.' } };
    if (typeof b.currentPassword !== 'string' || b.currentPassword.length === 0 || b.currentPassword.length > PASSWORD_MAX) return { status: 400, body: { ok: false, reason: 'Enter your current password.' } };
    if (!(await ctx.auth.checkPassword(email, b.currentPassword))) return { status: 401, body: { ok: false, reason: 'Your current password did not match.' } };
    if (b.currentPassword === b.password) return { status: 400, body: { ok: false, reason: 'Choose a password different from the current one.' } };
    const bad = validateNewPassword(b.password, email);
    if (bad) return { status: 400, body: { ok: false, reason: bad } };
    const reuse = await rejectTemporaryReuse(ctx, user.id ?? null, b.password);
    if (reuse) return reuse;
    const session = { accessToken: ctx.salesAccessToken, refreshToken: ctx.salesRefreshToken };
    const ok = await ctx.auth.updatePassword(session, b.password);
    if (!ok) return { status: 400, body: { ok: false, reason: 'The password could not be changed. Try another one.' } };
    const cleared = await clearTemporaryPassword(ctx, user.id ?? null);
    if (cleared) return cleared;
    const others = await revokeOthers(ctx, session);
    if (others) return others;
    return { status: 200, body: { ok: true, message: 'Password changed.' } };
  }

  if (b.mode === 'required') {
    if (!ctx.salesAccessToken || !ctx.salesRefreshToken) return { status: 401, body: { ok: false, reason: 'Sign in first.' } };
    if (!ctx.invites) return { status: 503, body: { ok: false, reason: 'Sign-in is not configured.' } };
    const user = await ctx.auth.currentUser(ctx.salesAccessToken);
    const email = normalizeEmail(user?.email ?? null);
    const userId = user?.id ?? null;
    if (!user || !email || !userId) return { status: 401, body: { ok: false, reason: 'Sign in first.' } };
    const row = await ctx.invites.getByUserId(userId);
    if (!row || normalizeEmail(row.email) !== email) return { status: 400, body: { ok: false, reason: 'There is no temporary password to replace.' } };
    if (typeof b.currentPassword !== 'string' || b.currentPassword.length === 0 || b.currentPassword.length > PASSWORD_MAX) return { status: 400, body: { ok: false, reason: 'Enter the temporary password.' } };
    if (Date.parse(row.expiresAt) <= Date.now()) return { status: 400, body: { ok: false, reason: 'That temporary password has expired. Ask an admin to send a new invite.' } };
    // temporaryPasswordMatches compares the scrypt hash with timingSafeEqual.
    if (!(await temporaryPasswordMatches(b.currentPassword, row.passwordHash))) return { status: 403, body: { ok: false, reason: 'That temporary password did not match.' } };
    const bad = validateNewPassword(b.password, email);
    if (bad) return { status: 400, body: { ok: false, reason: bad } };
    if (b.currentPassword === b.password || await temporaryPasswordMatches(b.password, row.passwordHash)) return { status: 400, body: { ok: false, reason: 'Choose a password different from the temporary one.' } };
    const session = { accessToken: ctx.salesAccessToken, refreshToken: ctx.salesRefreshToken };
    const ok = await ctx.auth.updatePassword(session, b.password);
    if (!ok) return { status: 400, body: { ok: false, reason: 'The password could not be set. Try another one.' } };
    const cleared = await ctx.invites.clear(userId);
    if (!cleared) return { status: 503, body: { ok: false, reason: 'The password was changed but the portal could not record it. Submit it again.' } };
    const others = await revokeOthers(ctx, session);
    if (others) return others;
    return {
      status: 200,
      body: {
        ok: true,
        mustChangePassword: false,
        next: ctx.landing && ctx.landing.startsWith('/') && !ctx.landing.startsWith('//') ? ctx.landing : '/sales',
        message: 'Password set. The temporary password no longer works.',
      },
    };
  }
  return { status: 400, body: { ok: false, reason: 'Request could not be read.' } };
}

async function revokeOthers(ctx: PasswordCtx, session: { accessToken: string; refreshToken: string }): Promise<PasswordResult | null> {
  if (!ctx.auth) return { status: 503, body: { ok: false, reason: 'Sign-in is not configured.' } };
  let revoked = false;
  try {
    revoked = await ctx.auth.revokeOtherSessions(session);
  } catch {
    revoked = false;
  }
  if (revoked) return null;
  return { status: 503, body: { ok: false, reason: 'The password was changed but other signed-in devices could not be signed out. Sign out of them there.' } };
}

async function rejectTemporaryReuse(ctx: PasswordCtx, userId: string | null, password: string): Promise<PasswordResult | null> {
  if (!ctx.invites || !userId) return null;
  const row = await ctx.invites.getByUserId(userId);
  if (!row) return null;
  if (await temporaryPasswordMatches(password, row.passwordHash)) return { status: 400, body: { ok: false, reason: 'Choose a password different from the temporary one.' } };
  return null;
}

// After a signed-in change, drop an outstanding temporary password so the
// portal stops asking for a new one. A failure leaves the flag in place.
async function clearTemporaryPassword(ctx: PasswordCtx, userId: string | null): Promise<PasswordResult | null> {
  if (!ctx.invites || !userId) return null;
  const row = await ctx.invites.getByUserId(userId);
  if (!row) return null;
  const cleared = await ctx.invites.clear(userId);
  if (!cleared) return { status: 503, body: { ok: false, reason: 'The password was changed but the portal could not record it. Submit it again.' } };
  return null;
}

// Reset request. Same reply whether or not the address has an account, and
// nothing is sent: the send path is the stub above.
export async function handleResetRequest(ctx: PasswordCtx): Promise<PasswordResult> {
  if (!ctx.enabled) return NOT_FOUND;
  if (!sameOrigin(ctx.request)) return REJECTED;
  if (!(await ctx.rateAllowed())) return { status: 429, body: { ok: false, reason: 'Too many tries. Wait a few minutes.' } };
  const b = await body(ctx.request);
  const email = typeof b?.email === 'string' ? b.email.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email)) return { status: 400, body: { ok: false, reason: 'Enter your work email.' } };
  const res = await (ctx.send ?? sendPasswordEmail)('reset', email);
  return { status: 503, body: { ok: false, configured: res.configured, sent: res.sent, reason: res.reason } };
}

// Admin invite. With invites wired, issueInvite sends a temporary password.
// Without that wiring this stays the not-configured stub: no account, no send.
export async function handleInviteRequest(ctx: PasswordCtx): Promise<PasswordResult> {
  if (!ctx.enabled) return NOT_FOUND;
  if (!ctx.isAdmin) {
    const signedIn = ctx.signedIn === true || Boolean(ctx.salesAccessToken);
    if (!signedIn) return { status: 401, body: { ok: false, reason: 'Sign in first.' } };
    return { status: 403, body: { ok: false, reason: 'Not allowed' } };
  }
  if (!sameOrigin(ctx.request)) return REJECTED;
  if (ctx.invites) return issueInvite({ request: ctx.request, invites: ctx.invites, rateAllowed: ctx.rateAllowed });
  const b = await body(ctx.request);
  const email = typeof b?.email === 'string' ? b.email.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email)) return { status: 400, body: { ok: false, reason: 'Enter a work email.' } };
  const res = await (ctx.send ?? sendPasswordEmail)('invite', email);
  return { status: 503, body: { ok: false, configured: res.configured, sent: res.sent, created: false, reason: `${res.reason} No account was created.` } };
}
