// Self-test for PR B: the Admin genomics counts-and-status tile (C8) and the
// portal set-password / reset-password screens and API. Fake readers and a fake
// auth adapter only: no database, no network, no secrets, nothing sent, no
// account created. Run: npm run test:admin

import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { resolvePortalAccess, type PortalAccess } from '../src/lib/portals/access.ts';
import type { SalesStore } from '../src/lib/sales/store.ts';
import { GENOMICS_COLUMNS, genomicsCounts, handleGenomicsTile, statusLabel, supabaseGenomicsReader, type GenomicsReader } from '../src/lib/admin/genomics.ts';
import { MAIL_NOT_CONFIGURED, PASSWORD_MIN, handleInviteRequest, handleResetRequest, handleSetPassword, sendPasswordEmail, validateNewPassword, type PasswordAuth, type PasswordCtx } from '../src/lib/portals/password.ts';
import { ResetPasswordForm, SetPasswordForm } from '../src/app/sales/signin/PasswordForms.tsx';

let failed = 0;
function check(ok: boolean, message: string) {
  if (!ok) {
    failed += 1;
    console.error('FAIL:', message);
  } else {
    console.log('ok:', message);
  }
}
const src = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const code = (path: string) => src(path).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const gary = resolvePortalAccess({ email: 'gary@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
const nick = resolvePortalAccess({ email: 'nick@cedargrowthco.com', emailConfirmed: true, userId: 'u-nick', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
const rep = resolvePortalAccess({ email: 'rep1@cedargrowthco.com', emailConfirmed: true, userId: 'u-rep1', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
const nullStore = new Proxy({} as SalesStore, { get: () => async () => ({ state: 'unavailable' as const }) });
function gctx(access: PortalAccess, genomics: GenomicsReader, enabled = true) {
  return { enabled, access, identity: { email: access.email, userId: access.userId }, request: new Request('https://cedargrowth.vercel.app/api/sales/genomics'), store: nullStore, today: '2026-12-03', env: {}, genomics };
}

// ---- C8 genomics tile
const SECRET_SUBJECT = 'SUBJ-TEST-0001';
const SECRET_KIT = 'KIT-TEST-77';
const rows = [
  { id: SECRET_KIT, subject: SECRET_SUBJECT, status: 'Ordered', consent: 'Granted', lab: 'Lab X', ordered: '2026-11-01', result: 'Sealed', delivery: 'Delivered', genotype: 'rs123 AA' },
  { id: 'KIT-TEST-78', subject: 'SUBJ-TEST-0002', status: 'Ordered', result: 'Pending' },
  { id: 'KIT-TEST-79', subject: 'SUBJ-TEST-0003', status: 'At lab', result: 'Sealed' },
  { id: 'KIT-TEST-80', subject: 'SUBJ-TEST-0004', status: 'SUBJ-TEST-0004 note: rs123 AA', result: 'Sealed' },
  { id: 'KIT-TEST-81', subject: 'SUBJ-TEST-0005', status: null },
];
// A hostile reader that hands back whole rows: the tile must still return counts only.
const leaky: GenomicsReader = async () => ({ state: 'ok', statuses: rows as unknown[] });
const honest: GenomicsReader = async () => ({ state: 'ok', statuses: rows.map((r) => r.status) });
const tile = await handleGenomicsTile(gctx(gary, honest));
const noNote = (body: Record<string, unknown>) => JSON.stringify({ ...body, note: undefined });
check(String(tile.body.note).startsWith('Counts by status only'), 'the tile carries its counts-only note');
const tileJson = noNote(tile.body);
check(tile.status === 200 && tile.body.total === 5 && JSON.stringify(tile.body.byStatus) === JSON.stringify([{ status: 'Ordered', count: 2 }, { status: 'Other', count: 2 }, { status: 'At lab', count: 1 }]), 'the tile counts kits by status; odd or empty statuses count as Other');
const leakyBody = (await handleGenomicsTile(gctx(gary, leaky))).body;
const leakyJson = noNote(leakyBody);
for (const [name, json] of [['honest reader', tileJson], ['reader returning whole rows', leakyJson]] as const) {
  check(!/subject|SUBJ-|KIT-|"result"|Sealed|Pending|genotype|rs123|consent|"lab"|delivery|"ordered"\s*:|"id"/i.test(json), `no result, kit, subject, consent, lab, date or delivery field or value can be returned (${name})`);
}
const keys = new Set<string>();
const walk = (v: unknown) => { if (v && typeof v === 'object') for (const [k, c] of Object.entries(v)) { keys.add(k); walk(c); } };
walk(JSON.parse(JSON.stringify(leakyBody)));
check([...keys].every((k) => ['ok', 'available', 'total', 'byStatus', 'note', 'status', 'count', '0', '1', '2'].includes(k)), 'the tile reply has only ok, available, total, byStatus (status, count) and note keys');
check(statusLabel('Delivered') === 'Delivered' && statusLabel('x@y.com') === 'Other' && statusLabel('KIT-1') === 'Other' && statusLabel({}) === 'Other' && genomicsCounts([]).total === 0, 'status labels must look like a status word');
check(GENOMICS_COLUMNS === 'status', 'the reader selects the status column only');
let selected = '';
let table = '';
const reader = supabaseGenomicsReader(() => ({ from: (t: string) => { table = t; return { select: (cols: string) => { selected = cols; return { limit: async () => ({ data: rows.map((r) => ({ status: r.status })), error: null }) }; } }; } }));
const readRes = await reader();
check(table === 'kelvin_kits' && selected === 'status' && readRes.state === 'ok' && readRes.statuses.length === 5, 'the database read is select(status) on kelvin_kits and passes on status values only');
check((await handleGenomicsTile(gctx(nick, honest))).status === 403 && (await handleGenomicsTile(gctx(rep, honest))).status === 403 && (await handleGenomicsTile(gctx(gary, honest, false))).status === 404, 'the genomics tile is admin only (sales manager and reps get 403; flag off 404)');
const absentTile = await handleGenomicsTile(gctx(gary, async () => ({ state: 'absent' })));
check(absentTile.body.available === false && String(absentTile.body.reason).includes('not set up') && !('total' in absentTile.body), 'without a kit table the tile says so instead of showing zero');
const gsrc = code('src/lib/admin/genomics.ts');
check(!/select\(['"`][^'"`]*(subject|result|id|consent|lab)/i.test(gsrc) && !/\.select\('\*'\)/.test(gsrc), 'genomics module source never selects result, subject, id or *');
const dash = src('src/components/admin/AdminDashboard.tsx');
check(dash.includes('<GenomicsTile />') && dash.includes("fetch('/api/sales/genomics'") && dash.includes('Genomics (status only)'), 'the Admin bento shows the genomics status tile');
check(!/subject|result/i.test(dash.slice(dash.indexOf('function GenomicsTile'), dash.indexOf('function Employees')).replace(/Individual results, kits and subjects are never shown here/g, '').replace(/No result, kit or subject is ever/g, '')), 'the tile UI has no result or subject field');

// ---- passwords
check(PASSWORD_MIN === 12 && validateNewPassword('short', null) !== null && validateNewPassword('aaaaaaaaaaaaaa', null) !== null && validateNewPassword('password1234', null) !== null && validateNewPassword('nick-is-great-2026', 'nick@cedargrowthco.com') !== null && validateNewPassword('quiet-river-lamp-42', 'nick@cedargrowthco.com') === null, 'password rules: 12+ characters, not repeated, not common, not the email name');
const mail = await sendPasswordEmail('reset', 'someone@cedargrowthco.com');
check(mail.sent === false && mail.configured === false && mail.reason === MAIL_NOT_CONFIGURED, 'the password email send path is a stub that returns not configured');

type Calls = { verify: number; update: { at: string; pw: string }[]; check: number };
function fakeAuth(calls: Calls): PasswordAuth {
  return {
    async verifyLinkToken(tokenHash) { calls.verify += 1; return tokenHash === 'good-token-1234567890' ? { accessToken: 'at-link', refreshToken: 'rt-link', email: 'rep1@cedargrowthco.com' } : null; },
    async currentUser(at) { return at === 'at-cookie' ? { email: 'rep1@cedargrowthco.com' } : null; },
    async checkPassword(email, pw) { calls.check += 1; return email === 'rep1@cedargrowthco.com' && pw === 'old-password-value'; },
    async updatePassword(session, pw) { calls.update.push({ at: session.accessToken, pw }); return true; },
    async revokeOtherSessions() { return true; },
  };
}
const ORIGIN = { 'x-cedargrowth-sales': '1', origin: 'https://cedargrowth.vercel.app' };
function pctx(payload: unknown, opts: Partial<PasswordCtx> & { headers?: Record<string, string>; calls?: Calls } = {}): PasswordCtx {
  const calls = opts.calls ?? { verify: 0, update: [], check: 0 };
  return {
    enabled: opts.enabled ?? true,
    request: new Request('https://cedargrowth.vercel.app/api/sales/password/set', { method: 'POST', headers: { 'content-type': 'application/json', ...(opts.headers ?? ORIGIN) }, body: JSON.stringify(payload) }),
    auth: opts.auth === undefined ? fakeAuth(calls) : opts.auth,
    salesAccessToken: opts.salesAccessToken ?? null,
    salesRefreshToken: opts.salesRefreshToken ?? null,
    isAdmin: opts.isAdmin ?? false,
    rateAllowed: opts.rateAllowed ?? (async () => true),
    send: opts.send,
  };
}
const NEW = 'quiet-river-lamp-42';
check((await handleSetPassword(pctx({ mode: 'token', tokenHash: 'good-token-1234567890', type: 'recovery', password: NEW, confirm: NEW }, { enabled: false }))).status === 404, 'flag off: set-password is 404');
check((await handleSetPassword(pctx({ mode: 'token', tokenHash: 'good-token-1234567890', type: 'recovery', password: NEW, confirm: NEW }, { headers: { origin: 'https://evil.test', 'x-cedargrowth-sales': '1' } }))).status === 403, 'cross-origin set-password is refused');
check((await handleSetPassword(pctx({ mode: 'token', tokenHash: 'good-token-1234567890', type: 'recovery', password: NEW, confirm: NEW }, { rateAllowed: async () => false }))).status === 429, 'set-password is rate limited');
const c1: Calls = { verify: 0, update: [], check: 0 };
const okToken = await handleSetPassword(pctx({ mode: 'token', tokenHash: 'good-token-1234567890', type: 'recovery', password: NEW, confirm: NEW }, { calls: c1 }));
check(okToken.status === 200 && c1.update.length === 1 && c1.update[0].at === 'at-link' && okToken.body.next === '/sales/signin', 'a valid link token sets the password on that user and sends them to sign in');
const c2: Calls = { verify: 0, update: [], check: 0 };
check((await handleSetPassword(pctx({ mode: 'token', tokenHash: 'bad-token-1234567890', type: 'recovery', password: NEW, confirm: NEW }, { calls: c2 }))).status === 400 && c2.update.length === 0, 'an invalid or expired token sets nothing');
check((await handleSetPassword(pctx({ mode: 'token', tokenHash: 'good-token-1234567890', type: 'magiclink', password: NEW, confirm: NEW }))).status === 400, 'only recovery and invite tokens are accepted');
check((await handleSetPassword(pctx({ mode: 'token', tokenHash: 'good-token-1234567890', type: 'recovery', password: NEW, confirm: 'different-value-99' }))).status === 400, 'the two passwords must match');
check((await handleSetPassword(pctx({ mode: 'token', tokenHash: 'good-token-1234567890', type: 'recovery', password: 'short', confirm: 'short' }))).status === 400, 'weak passwords are refused');
check((await handleSetPassword(pctx({ mode: 'change', currentPassword: 'old-password-value', password: NEW, confirm: NEW }))).status === 401, 'changing a password needs a portal sign-in');
const c3: Calls = { verify: 0, update: [], check: 0 };
check((await handleSetPassword(pctx({ mode: 'change', currentPassword: 'wrong', password: NEW, confirm: NEW }, { calls: c3, salesAccessToken: 'at-cookie', salesRefreshToken: 'rt-cookie' }))).status === 401 && c3.update.length === 0, 'a wrong current password changes nothing');
const c4: Calls = { verify: 0, update: [], check: 0 };
const okChange = await handleSetPassword(pctx({ mode: 'change', currentPassword: 'old-password-value', password: NEW, confirm: NEW }, { calls: c4, salesAccessToken: 'at-cookie', salesRefreshToken: 'rt-cookie' }));
check(okChange.status === 200 && c4.update[0]?.at === 'at-cookie' && c4.check === 1, 'a signed-in user changes their own password after confirming the current one');
check((await handleSetPassword(pctx({ mode: 'token', tokenHash: 'good-token-1234567890', type: 'recovery', password: NEW, confirm: NEW }, { auth: null }))).status === 503, 'without Supabase settings set-password says not configured');

let sent = 0;
const countingSend = async (kind: 'reset' | 'invite', email: string) => { sent += 1; return sendPasswordEmail(kind, email); };
const reset = await handleResetRequest(pctx({ email: 'rep1@cedargrowthco.com' }, { send: countingSend }));
const resetUnknown = await handleResetRequest(pctx({ email: 'nobody@cedargrowthco.com' }, { send: countingSend }));
check(reset.status === 503 && reset.body.configured === false && reset.body.sent === false && String(reset.body.reason).includes('not set up'), 'reset returns not configured and sends nothing');
check(JSON.stringify(reset.body) === JSON.stringify(resetUnknown.body), 'the reset reply is the same whether or not the address has an account');
check((await handleResetRequest(pctx({ email: 'x' }))).status === 400 && (await handleResetRequest(pctx({ email: 'rep1@cedargrowthco.com' }, { headers: {} }))).status === 403 && (await handleResetRequest(pctx({ email: 'rep1@cedargrowthco.com' }, { enabled: false }))).status === 404, 'reset checks the address shape, the same-origin marker and the flag');
check((await handleInviteRequest(pctx({ email: 'new@cedargrowthco.com' }))).status === 401, 'an unsigned invite is 401');
check((await handleInviteRequest(pctx({ email: 'new@cedargrowthco.com' }, { salesAccessToken: 'at-cookie', salesRefreshToken: 'rt-cookie' }))).status === 403, 'a signed-in non-admin invite is 403');
const invite = await handleInviteRequest(pctx({ email: 'new@cedargrowthco.com' }, { isAdmin: true }));
check(invite.status === 503 && invite.body.created === false && invite.body.sent === false && String(invite.body.reason).includes('No account was created'), 'invite returns not configured, creates no account and sends nothing');

const pw = code('src/lib/portals/password.ts') + code('src/lib/portals/passwordRoute.ts') + ['set', 'reset', 'invite'].map((r) => code(`src/app/api/sales/password/${r}/route.ts`)).join('\n');
check(!/signUp|createUser|inviteUserByEmail|generateLink|resetPasswordForEmail|admin\.|auth\.admin/.test(pw), 'no sign-up, admin create, invite, generate-link or Supabase reset-email call anywhere in the password code');
check(!/resend|sendgrid|nodemailer|gmail|googleapis|smtp|twilio|fetch\(/i.test(pw), 'no email provider or network send in the password code');
check(!/SERVICE_ROLE|service_role|sk_live|eyJ[A-Za-z0-9]{10,}/.test(pw) && !/mfa|totp|factor/i.test(pw), 'no secrets and no MFA in the password code');
check(/MAIL_NOT_CONFIGURED/.test(code('src/lib/portals/password.ts')) && /info@cedargrowthco\.com/.test(src('src/lib/portals/password.ts')), 'the stub names the pending info@ sender in its comment');

const setHtml = renderToStaticMarkup(createElement(SetPasswordForm, { tokenHash: null, type: null })) + renderToStaticMarkup(createElement(SetPasswordForm, { tokenHash: 'good-token-1234567890', type: 'recovery' }));
const resetHtml = renderToStaticMarkup(createElement(ResetPasswordForm));
check(setHtml.includes('Current password') && setHtml.includes('Set password') && setHtml.includes('Change password') && /new-password/.test(setHtml), 'set-password renders both modes with new-password fields');
check(resetHtml.includes('Send reset link') && !/bond/i.test(setHtml + resetHtml), 'reset-password renders; no Bond branding');
for (const page of ['src/app/sales/signin/set-password/page.tsx', 'src/app/sales/signin/reset/page.tsx']) {
  const p = src(page);
  check(p.includes('isPortalsEnabled()') && p.includes('notFound()') && p.includes('index: false'), `${page} 404s with the flag off and is not indexed`);
}

if (failed > 0) {
  console.error(`\n${failed} genomics/password self-test(s) failed.`);
  process.exit(1);
}
console.log('\nAll genomics tile and password self-tests passed.');
