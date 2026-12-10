// Admin invite and resend for the Sales Portal. Builds on the existing admin
// invite route. Does not grant a role, does not change a password that the
// person already chose, and does not put the temporary password in the reply.

import { resolvePortalAccess } from './access';
import { isSiteOwner } from './siteOwner';
import type { SalesMembership } from './access';
import { TEMP_PASSWORD_DAYS, generateTemporaryPassword, hashTemporaryPassword, tempPasswordExpiresAt, type StoredTempPassword } from './tempPassword';
import { inviteMailConfigured, sendInviteEmail, type InviteMailInput } from './inviteMail';

export const INVITE_NOT_CONFIGURED =
  'Password emails are not set up yet, so nothing was sent. Ask an admin for help signing in. No account was created.';

export type InviteOps = {
  mailConfigured(): Promise<boolean> | boolean;
  entitled(email: string): Promise<boolean>;
  findUser(email: string): Promise<{ id: string } | null>;
  createUser(email: string, password: string): Promise<{ id: string } | null>;
  setPassword(userId: string, password: string): Promise<boolean>;
  deleteUser(userId: string): Promise<void>;
  getByUserId(userId: string): Promise<StoredTempPassword | null>;
  put(row: StoredTempPassword): Promise<boolean>;
  clear(userId: string): Promise<boolean>;
  send(input: InviteMailInput): Promise<{ sent: boolean }>;
  now(): Date;
};

export type InviteIssue = {
  request: Request;
  invites: InviteOps;
  rateAllowed: () => Promise<boolean>;
};

export type InviteResult = { status: number; body: Record<string, unknown> };

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[A-Za-z]{2,}$/;

function notSent(status: number, reason: string, extra: Record<string, unknown> = {}): InviteResult {
  return { status, body: { ok: false, configured: status !== 503, sent: false, created: false, fresh: false, reason, ...extra } };
}

async function readEmail(request: Request): Promise<{ email: string; fresh: boolean } | null> {
  try {
    const text = await request.text();
    if (text.length > 4000) return null;
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const body = parsed as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!EMAIL_RE.test(email)) return null;
    return { email, fresh: body.fresh === true };
  } catch {
    return null;
  }
}

async function forgetCreated(invites: InviteOps, userId: string): Promise<void> {
  try {
    await invites.clear(userId);
  } catch {
    // Still try to remove the sign-in.
  }
  try {
    await invites.deleteUser(userId);
  } catch {
    // The reply stays generic and does not include the password.
  }
}

function signInUrl(request: Request): string | null {
  try {
    const url = new URL(request.url);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return `${url.origin}/sales/signin`;
  } catch {
    return null;
  }
}

async function preparePassword(): Promise<{ password: string; passwordHash: string } | null> {
  try {
    const password = generateTemporaryPassword();
    const passwordHash = await hashTemporaryPassword(password);
    if (!passwordHash.startsWith('scrypt$16384$8$1$') || passwordHash === password) return null;
    return { password, passwordHash };
  } catch {
    return null;
  }
}

export async function issueInvite(args: InviteIssue): Promise<InviteResult> {
  if (!(await args.invites.mailConfigured())) {
    return { status: 503, body: { ok: false, configured: false, sent: false, created: false, fresh: false, reason: INVITE_NOT_CONFIGURED } };
  }
  if (!(await args.rateAllowed())) return { status: 429, body: { ok: false, reason: 'Too many tries. Wait a few minutes.' } };
  const parsed = await readEmail(args.request);
  if (!parsed) return { status: 400, body: { ok: false, reason: 'Enter a work email.' } };
  const link = signInUrl(args.request);
  if (!link) return { status: 400, body: { ok: false, reason: 'The sign-in link could not be built.' } };
  if (isSiteOwner(parsed.email)) {
    return notSent(400, 'The site owner manages their own password and is never sent a temporary one. No email was sent.', { configured: true });
  }
  if (!(await args.invites.entitled(parsed.email))) {
    return notSent(400, 'That address has no portal role. This invite does not grant roles or change permissions. No email was sent.', { configured: true });
  }

  const user = await args.invites.findUser(parsed.email);
  const existing = user ? await args.invites.getByUserId(user.id) : null;
  const now = args.invites.now();
  const expiresAt = tempPasswordExpiresAt(now);

  if (parsed.fresh) {
    if (!user || !existing) {
      return notSent(409, 'There is no temporary password to replace. If they already set their own password, a new invite does not change it.', { configured: true });
    }
    const prepared = await preparePassword();
    if (!prepared) return notSent(503, 'A temporary password could not be prepared. No email was sent.', { configured: true });
    if (!(await args.invites.setPassword(user.id, prepared.password))) {
      return notSent(503, 'The temporary password could not be replaced. The previous one still works.', { configured: true });
    }
    const stored = await args.invites.put({ userId: user.id, email: parsed.email, passwordHash: prepared.passwordHash, expiresAt });
    if (!stored) {
      return notSent(503, 'The temporary password could not be stored. Use Resend temporary password. The password is not shown here.', { configured: true });
    }
    const mailed = await args.invites.send({ to: parsed.email, temporaryPassword: prepared.password, signInUrl: link, expiresAt });
    if (!mailed.sent) {
      return notSent(503, 'The new temporary password replaced the old one, but the email could not be sent. Use Resend temporary password. The password is not shown here.', { configured: true });
    }
    return {
      status: 200,
      body: {
        ok: true,
        sent: true,
        created: false,
        fresh: true,
        expiresAt,
        message: `Invite sent. The temporary password is in the email and expires in ${TEMP_PASSWORD_DAYS} days. It is not shown here. The previous temporary password no longer works.`,
      },
    };
  }

  if (user && existing) {
    return notSent(409, 'An invite is already waiting. Use Resend temporary password to issue a new one. The current one keeps working until you do.', { configured: true });
  }
  if (user) {
    return notSent(409, 'This person already has a portal sign-in. Their password was not changed and no email was sent.', { configured: true });
  }

  const prepared = await preparePassword();
  if (!prepared) return notSent(503, 'A temporary password could not be prepared. No email was sent.', { configured: true });
  const created = await args.invites.createUser(parsed.email, prepared.password);
  if (!created) return notSent(503, 'The sign-in could not be created. No email was sent.', { configured: true });
  const stored = await args.invites.put({ userId: created.id, email: parsed.email, passwordHash: prepared.passwordHash, expiresAt });
  if (!stored) {
    await forgetCreated(args.invites, created.id);
    return notSent(503, 'The sign-in could not be stored, so it was removed. No email was sent.', { configured: true });
  }
  const mailed = await args.invites.send({ to: parsed.email, temporaryPassword: prepared.password, signInUrl: link, expiresAt });
  if (!mailed.sent) {
    await forgetCreated(args.invites, created.id);
    return notSent(503, 'The invite email could not be sent, so no sign-in was kept. Nothing was sent. Try again.', { configured: true });
  }
  return {
    status: 200,
    body: {
      ok: true,
      sent: true,
      created: true,
      fresh: false,
      expiresAt,
      message: `Invite sent. The temporary password is in the email and expires in ${TEMP_PASSWORD_DAYS} days. It is not shown here. They must set their own password the first time they sign in.`,
    },
  };
}

export function allowlistEntitled(email: string): boolean {
  return resolvePortalAccess({ email, emailConfirmed: true, userId: null, memberships: [] }).portals.length > 0;
}

export function membershipEntitled(email: string, userId: string, memberships: readonly SalesMembership[]): boolean {
  return resolvePortalAccess({ email, emailConfirmed: true, userId, memberships }).portals.length > 0;
}

export function defaultInviteMail(input: InviteMailInput): Promise<{ sent: boolean }> {
  if (!inviteMailConfigured()) return Promise.resolve({ sent: false });
  return sendInviteEmail(input).then((result) => ({ sent: result.sent }));
}
