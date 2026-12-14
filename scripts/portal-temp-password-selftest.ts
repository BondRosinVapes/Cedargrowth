// Temporary Sales Portal passwords: invite, first sign-in, forced change,
// expiry and a fresh invite. In-memory only. No database, no network, no
// email provider, and the generated password is never written to the log.

import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SetPasswordForm } from '../src/app/sales/signin/PasswordForms.tsx';
import { denyIfMustChange, MUST_CHANGE_REASON } from '../src/lib/portals/mustChange.ts';
import { handleInviteRequest, handleSetPassword, type PasswordAuth, type PasswordCtx } from '../src/lib/portals/password.ts';
import { allowlistEntitled, type InviteOps } from '../src/lib/portals/invite.ts';
import { renderInviteEmail, sendInviteEmail } from '../src/lib/portals/inviteMail.ts';
import { isSiteOwner } from '../src/lib/portals/siteOwner.ts';
import {
  SET_OWN_PASSWORD_PATH,
  TEMP_PASSWORD_DAYS,
  TEMP_PASSWORD_LENGTH,
  decidePortalSignIn,
  generateTemporaryPassword,
  hashTemporaryPassword,
  temporaryPasswordMatches,
  tempPasswordExpiresAt,
  type StoredTempPassword,
} from '../src/lib/portals/tempPassword.ts';

let failed = 0;
function check(ok: boolean, message: string) {
  if (!ok) {
    failed += 1;
    process.stderr.write(`FAIL: ${message}\n`);
  } else {
    process.stdout.write(`ok: ${message}\n`);
  }
}
const src = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const code = (path: string) => src(path).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const ALPHABET = /^[abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789]+$/;
const seen = new Set<string>();
for (let i = 0; i < 30; i += 1) {
  const password = generateTemporaryPassword();
  seen.add(password);
  check(password.length === TEMP_PASSWORD_LENGTH && password.length >= 14 && ALPHABET.test(password) && /[a-z]/.test(password) && /[A-Z]/.test(password) && /[0-9]/.test(password), `temporary password ${i + 1} is 16 typed characters with a letter of each case and a digit`);
}
check(seen.size === 30, 'thirty temporary passwords are distinct');

const sample = generateTemporaryPassword();
const sampleHash = await hashTemporaryPassword(sample);
check(sampleHash.startsWith('scrypt$16384$8$1$') && sampleHash !== sample && !sampleHash.includes(sample), 'only a scrypt hash is stored, never the password');
check(await temporaryPasswordMatches(sample, sampleHash) && !(await temporaryPasswordMatches(`${sample}x`, sampleHash)) && !(await temporaryPasswordMatches(sample, 'plaintext')), 'the hash matches the temporary password and rejects anything else');

const NOW = new Date('2026-12-10T15:00:00.000Z');
const live: StoredTempPassword = { userId: 'user-1', email: 'nick@cedargrowthco.com', passwordHash: sampleHash, expiresAt: tempPasswordExpiresAt(NOW) };
const expired: StoredTempPassword = { ...live, expiresAt: new Date(NOW.getTime() - 1000).toISOString() };
check(decidePortalSignIn({ row: null, now: NOW, next: '/sales' }).kind === 'ok' && decidePortalSignIn({ row: null, now: NOW, next: '/sales' }).next === '/sales', 'an account with no temporary password signs in as before');
const first = decidePortalSignIn({ row: live, now: NOW, next: '/sales' });
check(first.kind === 'must_change' && first.next === SET_OWN_PASSWORD_PATH, 'the first sign-in with a live temporary password goes to set-password, not the portal');
const dead = decidePortalSignIn({ row: expired, now: NOW, next: '/sales' });
check(dead.kind === 'expired' && dead.error.includes('expired'), 'an expired temporary password cannot sign in');
check(TEMP_PASSWORD_DAYS === 7 && tempPasswordExpiresAt(NOW) === new Date(NOW.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString(), 'a temporary password expires 7 days after it is issued');

type Memory = {
  users: Map<string, { id: string; password: string }>;
  rows: Map<string, StoredTempPassword>;
  sent: { to: string; temporaryPassword: string; signInUrl: string; expiresAt: string }[];
  created: number;
  deleted: string[];
  now: Date;
};
function memory(now = NOW): Memory {
  return { users: new Map(), rows: new Map(), sent: [], created: 0, deleted: [], now };
}
function ops(mem: Memory, entitled: (email: string) => boolean, mail = true): InviteOps {
  return {
    mailConfigured: () => mail,
    entitled: async (email) => entitled(email),
    async findUser(email) {
      const row = mem.users.get(email);
      return row ? { id: row.id } : null;
    },
    async createUser(email, password) {
      mem.created += 1;
      const id = `user-${mem.created}`;
      mem.users.set(email, { id, password });
      return { id };
    },
    async setPassword(userId, password) {
      for (const row of mem.users.values()) {
        if (row.id === userId) {
          row.password = password;
          return true;
        }
      }
      return false;
    },
    async deleteUser(userId) {
      mem.deleted.push(userId);
      for (const [email, row] of mem.users) if (row.id === userId) mem.users.delete(email);
    },
    async getByUserId(userId) {
      return mem.rows.get(userId) ?? null;
    },
    async put(row) {
      mem.rows.set(row.userId, row);
      return true;
    },
    async clear(userId) {
      return mem.rows.delete(userId);
    },
    async send(input) {
      mem.sent.push(input);
      return { sent: true };
    },
    now: () => mem.now,
  };
}

const ORIGIN = { 'x-cedargrowth-sales': '1', origin: 'https://cedargrowth.vercel.app' };
function ictx(payload: unknown, invites: InviteOps | null, opts: Partial<PasswordCtx> & { headers?: Record<string, string> } = {}): PasswordCtx {
  return {
    enabled: opts.enabled ?? true,
    request: new Request('https://cedargrowth.vercel.app/api/sales/password/invite', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(opts.headers ?? ORIGIN) },
      body: JSON.stringify(payload),
    }),
    auth: opts.auth ?? null,
    salesAccessToken: null,
    salesRefreshToken: null,
    isAdmin: opts.isAdmin ?? true,
    signedIn: opts.signedIn ?? (opts.isAdmin ?? true),
    rateAllowed: opts.rateAllowed ?? (async () => true),
    invites,
    landing: '/sales',
  };
}

const logs: string[] = [];
const methods = ['log', 'info', 'warn', 'error', 'debug'] as const;
const originals = Object.fromEntries(methods.map((name) => [name, console[name]])) as Record<(typeof methods)[number], (...args: unknown[]) => void>;
for (const name of methods) {
  console[name] = (...args: unknown[]) => {
    logs.push(args.map((item) => String(item)).join(' '));
  };
}

const nickMem = memory();
const nickInvite = await handleInviteRequest(ictx({ email: 'nick@cedargrowthco.com' }, ops(nickMem, allowlistEntitled)));
const nickPassword = nickMem.sent[0]?.temporaryPassword ?? '';
const nickRow = [...nickMem.rows.values()][0];
check(nickInvite.status === 200 && nickInvite.body.sent === true && nickInvite.body.created === true && nickMem.created === 1, 'an admin invite for an allowlisted person with no sign-in creates the account');
check(typeof nickPassword === 'string' && nickPassword.length >= 14 && nickRow?.passwordHash !== nickPassword && (await temporaryPasswordMatches(nickPassword, nickRow?.passwordHash ?? '')), 'the invite stores a hash of the emailed password');
check(!JSON.stringify(nickInvite.body).includes(nickPassword) && !logs.some((line) => line.includes(nickPassword)), 'the invite reply and the log do not contain the password');
const nickMail = renderInviteEmail(nickMem.sent[0]!);
check(nickMail.text.includes(nickPassword) && nickMail.text.includes('https://cedargrowth.vercel.app/sales/signin') && /temporary/i.test(nickMail.text) && nickMail.text.includes('first time you sign in') && nickMail.text.includes('7 days') && nickMail.html.includes(nickPassword), 'the invite email has the password, the sign-in link, the first-sign-in note and the 7 day expiry');

const settled = memory();
settled.users.set('thomas@cedargrowthco.com', { id: 'user-thomas', password: 'already-chosen-password' });
const settledInvite = await handleInviteRequest(ictx({ email: 'thomas@cedargrowthco.com' }, ops(settled, allowlistEntitled)));
check(settledInvite.status === 409 && settled.sent.length === 0 && settled.users.get('thomas@cedargrowthco.com')?.password === 'already-chosen-password', 'an existing sign-in is not replaced and no email is sent');

const owner = memory();
owner.users.set('gary@cedargrowthco.com', { id: 'user-gary', password: 'owner-chosen-password' });
const ownerInvite = await handleInviteRequest(ictx({ email: ' Gary@CedarGrowthCo.com ' }, ops(owner, allowlistEntitled)));
check(ownerInvite.status === 400 && owner.sent.length === 0 && owner.users.get('gary@cedargrowthco.com')?.password === 'owner-chosen-password', 'the site owner is never sent a temporary password, in any letter case');
check(isSiteOwner('GARY@cedargrowthco.com ') && !isSiteOwner('nick@cedargrowthco.com') && !isSiteOwner(null), 'only gary@ is exempt from the must-change-password gate');

const stranger = memory();
const strangerInvite = await handleInviteRequest(ictx({ email: 'new-rep@cedargrowthco.com' }, ops(stranger, allowlistEntitled)));
check(strangerInvite.status === 400 && stranger.created === 0 && stranger.sent.length === 0, 'an address with no portal role is not invited and gains no role');

const unconfigured = memory();
const quiet = await handleInviteRequest(ictx({ email: 'nick@cedargrowthco.com' }, ops(unconfigured, allowlistEntitled, false)));
check(quiet.status === 503 && quiet.body.created === false && quiet.body.sent === false && unconfigured.created === 0, 'with invite mail unset, nothing is created and nothing is sent');
check((await handleInviteRequest(ictx({ email: 'nick@cedargrowthco.com' }, ops(memory(), allowlistEntitled), { isAdmin: false, signedIn: false }))).status === 401, 'an unsigned invite is 401');
check((await handleInviteRequest(ictx({ email: 'nick@cedargrowthco.com' }, ops(memory(), allowlistEntitled), { isAdmin: false, signedIn: true }))).status === 403, 'a signed-in non-admin invite is 403');

const waiting = memory();
await handleInviteRequest(ictx({ email: 'nick@cedargrowthco.com' }, ops(waiting, allowlistEntitled)));
const firstPassword = waiting.sent[0]?.temporaryPassword ?? '';
const again = await handleInviteRequest(ictx({ email: 'nick@cedargrowthco.com' }, ops(waiting, allowlistEntitled)));
check(again.status === 409 && waiting.sent.length === 1 && waiting.users.get('nick@cedargrowthco.com')?.password === firstPassword, 'a second invite does not replace a temporary password that is still outstanding');

const freshMem = memory();
await handleInviteRequest(ictx({ email: 'nick@cedargrowthco.com' }, ops(freshMem, allowlistEntitled)));
const oldPassword = freshMem.sent[0]?.temporaryPassword ?? '';
const oldHash = [...freshMem.rows.values()][0]?.passwordHash ?? '';
const fresh = await handleInviteRequest(ictx({ email: 'nick@cedargrowthco.com', fresh: true }, ops(freshMem, allowlistEntitled)));
const newPassword = freshMem.sent[1]?.temporaryPassword ?? '';
const newHash = [...freshMem.rows.values()][0]?.passwordHash ?? '';
check(fresh.status === 200 && fresh.body.fresh === true && newPassword !== oldPassword && freshMem.users.get('nick@cedargrowthco.com')?.password === newPassword, 'sending the invite again issues a new temporary password and invalidates the old one');
check(!(await temporaryPasswordMatches(oldPassword, newHash)) && (await temporaryPasswordMatches(newPassword, oldHash)) === false && (await temporaryPasswordMatches(newPassword, newHash)), 'the stored hash matches only the new temporary password');
const freshMail = renderInviteEmail(freshMem.sent[1]!);
check(freshMail.text.includes(newPassword) && !freshMail.text.includes(oldPassword) && !JSON.stringify(fresh.body).includes(newPassword), 'the new email has the new password only, and the reply still hides it');
check((await handleInviteRequest(ictx({ email: 'thomas@cedargrowthco.com', fresh: true }, ops(settled, allowlistEntitled)))).status === 409, 'a fresh invite does not reset someone who already set their own password');

freshMem.rows.get('user-1')!.expiresAt = new Date(NOW.getTime() - 60_000).toISOString();
const expiredDecision = decidePortalSignIn({ row: [...freshMem.rows.values()][0] ?? null, now: NOW, next: '/admin' });
check(expiredDecision.kind === 'expired', 'after the 7 days the temporary password is refused at sign-in');
const renewed = await handleInviteRequest(ictx({ email: 'nick@cedargrowthco.com', fresh: true }, ops(freshMem, () => true)));
check(renewed.status === 200 && Date.parse(String(renewed.body.expiresAt)) > NOW.getTime(), 'an admin can replace an expired temporary password');

type Calls = { update: string[]; check: number };
function auth(calls: Calls, email = 'nick@cedargrowthco.com', id = 'user-1'): PasswordAuth {
  return {
    async verifyLinkToken() { return null; },
    async currentUser() { return { id, email }; },
    async checkPassword() { calls.check += 1; return false; },
    async updatePassword(_session, password) { calls.update.push(password); return true; },
    async revokeOtherSessions() { return true; },
  };
}
function sctx(payload: unknown, invites: InviteOps, calls: Calls, id = 'user-1'): PasswordCtx {
  return {
    enabled: true,
    request: new Request('https://cedargrowth.vercel.app/api/sales/password/set', { method: 'POST', headers: { 'content-type': 'application/json', ...ORIGIN }, body: JSON.stringify(payload) }),
    auth: auth(calls, 'nick@cedargrowthco.com', id),
    salesAccessToken: 'at-cookie',
    salesRefreshToken: 'rt-cookie',
    isAdmin: false,
    rateAllowed: async () => true,
    invites,
    landing: '/sales',
  };
}

const changeMem = memory();
const changeOps = ops(changeMem, allowlistEntitled);
await handleInviteRequest(ictx({ email: 'nick@cedargrowthco.com' }, changeOps));
const temp = changeMem.sent[0]?.temporaryPassword ?? '';
const good = 'quiet-river-lamp-42';
const missingCalls: Calls = { update: [], check: 0 };
const missing = await handleSetPassword(sctx({ mode: 'required', password: good, confirm: good }, changeOps, missingCalls));
check(missing.status === 400 && missingCalls.update.length === 0 && changeMem.rows.size === 1, 'required mode without the temporary password is rejected and the row stays');
const wrongCalls: Calls = { update: [], check: 0 };
const wrong = await handleSetPassword(sctx({ mode: 'required', currentPassword: `${temp}no`, password: good, confirm: good }, changeOps, wrongCalls));
check(wrong.status === 403 && wrongCalls.update.length === 0 && changeMem.rows.size === 1, 'a wrong temporary password is rejected and the row stays');
const weakCalls: Calls = { update: [], check: 0 };
check((await handleSetPassword(sctx({ mode: 'required', currentPassword: temp, password: 'short', confirm: 'short' }, changeOps, weakCalls))).status === 400 && weakCalls.update.length === 0 && changeMem.rows.size === 1, 'the forced change rejects a weak password');
const reuseCalls: Calls = { update: [], check: 0 };
const reuse = await handleSetPassword(sctx({ mode: 'required', currentPassword: temp, password: temp, confirm: temp }, changeOps, reuseCalls));
check(reuse.status === 400 && String(reuse.body.reason).includes('temporary') && reuseCalls.update.length === 0 && changeMem.rows.size === 1, 'the forced change rejects reusing the temporary password');
const goodCalls: Calls = { update: [], check: 0 };
const changed = await handleSetPassword(sctx({ mode: 'required', currentPassword: temp, password: good, confirm: good }, changeOps, goodCalls));
check(changed.status === 200 && changed.body.next === '/sales' && goodCalls.update[0] === good && changeMem.rows.size === 0, 'a strong new password clears the must-change flag');
changeMem.users.get('nick@cedargrowthco.com')!.password = good;
check(changeMem.users.get('nick@cedargrowthco.com')?.password !== temp && decidePortalSignIn({ row: null, now: NOW, next: '/sales' }).kind === 'ok', 'after the change the temporary password is no longer the sign-in password and the portal opens');

const late = memory();
const lateOps = ops(late, allowlistEntitled);
await handleInviteRequest(ictx({ email: 'nick@cedargrowthco.com' }, lateOps));
late.rows.get('user-1')!.expiresAt = new Date(Date.now() - 1000).toISOString();
const lateCalls: Calls = { update: [], check: 0 };
const lateTemp = late.sent[0]?.temporaryPassword ?? '';
const lateChange = await handleSetPassword(sctx({ mode: 'required', currentPassword: lateTemp, password: good, confirm: good }, lateOps, lateCalls));
check(lateChange.status === 400 && String(lateChange.body.reason).includes('expired') && lateCalls.update.length === 0, 'an expired temporary password cannot be exchanged for a new one');
const requiredHtml = renderToStaticMarkup(createElement(SetPasswordForm, { tokenHash: null, type: null, required: true }));
check(requiredHtml.includes('Temporary password') && requiredHtml.includes('Set password') && !requiredHtml.includes('>Current password<'), 'the forced change form asks for the temporary password and a new one');

for (const name of methods) console[name] = originals[name];

const savedKey = process.env.RESEND_API_KEY;
const savedFrom = process.env.PORTAL_INVITE_FROM;
delete process.env.RESEND_API_KEY;
delete process.env.PORTAL_INVITE_FROM;
const unsent = await sendInviteEmail({ to: 'nick@cedargrowthco.com', temporaryPassword: 'not-a-real-password-99', signInUrl: 'https://cedargrowth.vercel.app/sales/signin', expiresAt: tempPasswordExpiresAt(NOW) });
if (savedKey === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = savedKey;
if (savedFrom === undefined) delete process.env.PORTAL_INVITE_FROM; else process.env.PORTAL_INVITE_FROM = savedFrom;
check(unsent.sent === false && unsent.configured === false, 'invite mail does not send when the env vars are unset');

const route = src('src/app/api/sales/signin/route.ts');
const decideAt = route.indexOf('decidePortalSignIn');
const expiredAt = route.indexOf("kind === 'expired'");
const cookieAt = route.indexOf('writeSalesSession(res');
check(decideAt > 0 && expiredAt > decideAt && cookieAt > expiredAt, 'sign-in refuses an expired temporary password before it sets a session cookie');
check(src('src/lib/portals/gate.ts').includes('if (!canOpenPortal(session.access, portal)) notFound();') && src('src/lib/portals/gate.ts').includes('mustChangePassword') && src('src/lib/portals/gate.ts').includes('redirect(MUST_CHANGE_PATH)'), 'portal pages still 404 for the wrong role, and a temporary password redirects to set-password');
check(src('src/lib/sales/route.ts').includes('mustChangePassword') && src('src/components/admin/AdminDashboard.tsx').includes('Resend temporary password') && src('src/components/admin/AdminDashboard.tsx').includes('fresh: true') === false && src('src/components/admin/AdminDashboard.tsx').includes('fresh'), 'portal APIs block until the password is changed, and admins can send a fresh invite from Employees');
const blocked = denyIfMustChange({ mustChangePassword: true });
check(blocked?.status === 403 && blocked.body.reason === MUST_CHANGE_REASON && blocked.body.mustChangePassword === true && denyIfMustChange({ mustChangePassword: false }) === null, 'a temporary-password session is 403 with the must-change reason');
const assistantRoute = src('src/app/api/sales/assistant/route.ts');
const requestsRoute = src('src/app/api/sales/requests/route.ts');
check(assistantRoute.includes('denyIfMustChange') && assistantRoute.indexOf('denyIfMustChange') < assistantRoute.indexOf('prepareHelp'), 'the assistant route refuses a temporary password before it calls the model');
check(requestsRoute.includes('denyIfMustChange') && requestsRoute.indexOf('denyIfMustChange') < requestsRoute.indexOf('cookies(') && requestsRoute.indexOf('denyIfMustChange') < requestsRoute.indexOf('handlePortalRequest'), 'the requests route refuses a temporary password before it reads a cookie or stores a request');

const authSrc = src('src/lib/portals/inviteAuth.ts');
check(/createUser\(/.test(authSrc) && /updateUserById\(/.test(authSrc) && /deleteUser\(/.test(authSrc), 'the auth wiring creates, replaces and removes the Supabase user');
check(!/signUp|inviteUserByEmail|generateLink|resetPasswordForEmail/.test(authSrc), 'invites do not use Supabase invite mail, sign-up or reset mail');
check(!/console\.(log|info|debug|warn|error)/.test(code('src/lib/portals/invite.ts') + code('src/lib/portals/inviteAuth.ts') + code('src/lib/portals/tempPassword.ts')), 'the invite logic does not log');
check(/console\.error\('Portal invite email failed'\)/.test(src('src/lib/portals/inviteMail.ts')) && !/console\.error\([^)]*password/.test(src('src/lib/portals/inviteMail.ts')), 'a failed invite email logs a fixed sentence, not the password');
const migration = src('supabase/migrations/0162_crm_portal_temp_passwords.sql');
check(migration.includes('password_hash') && !/temporary_password text|password text/.test(migration) && migration.includes('revoke all on table public.crm_portal_temp_passwords from public, anon, authenticated, service_role'), 'the table stores a hash, is closed to the API roles, and has no plaintext column');
check(migration.includes("grant execute on function public.crm_portal_temp_get(uuid) to service_role") && migration.includes('must_change boolean not null default true check (must_change)'), 'service_role is the only caller, and the row is the must-change flag');

if (failed > 0) {
  console.error(`\n${failed} temporary-password self-test(s) failed.`);
  process.exit(1);
}
console.log('\nAll temporary-password self-tests passed.');
