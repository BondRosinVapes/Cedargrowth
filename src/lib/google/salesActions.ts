// Sales "Email" and "Schedule meeting" (P21). Each runs only when the signed-in
// rep clicks Send or Create event: one message or one event, then one touch
// logged on the account through the existing Sales update (crm_sales_update,
// migration 0150). No schema change. No background or bulk sends.
//
// Order: check the account is one the viewer may work, validate, call Google,
// and only after Google confirms, log the touch. If logging fails after a send
// the reply says so; the send is never retried.

import { UPDATE_OUTCOMES } from '@/lib/sales/stages';
import { me, readJson, isResult, salesGate, storeFail, visibleAccounts, writeCheck, type SalesCtx, type SalesResult } from '@/lib/sales/handlers';
import { crossoverRecipients } from '@/lib/sales/crossover';
import { accountScopeFor } from '@/lib/portals/access';
import { SCOPE_CALENDAR_EVENTS, SCOPE_GMAIL_SEND } from './config';
import { calendarInsert, gmailSend, type Fetch } from './api';
import { buildRawMessage, validateCompose, validateMeeting } from './message';
import { accessTokenFor, type GoogleCtx } from './handlers';
import type { GoogleStore } from './store';

export type GoogleSalesCtx = SalesCtx & { google: { env: Record<string, string | undefined>; store: GoogleStore | null; fetch: Fetch } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CHECKED_IN = UPDATE_OUTCOMES.find((o) => o.key === 'just_checked_in');

function googleCtx(ctx: GoogleSalesCtx): GoogleCtx {
  return {
    enabled: ctx.enabled,
    signedIn: true,
    email: ctx.access.email ?? ctx.identity.email,
    userId: ctx.identity.userId,
    isAdmin: ctx.access.isAdmin,
    request: ctx.request,
    env: ctx.google.env,
    store: ctx.google.store,
    fetch: ctx.google.fetch,
    cookie: null,
  };
}

async function accountFor(ctx: GoogleSalesCtx, accountId: string): Promise<{ ok: true; name: string } | { ok: false; result: SalesResult }> {
  if (!UUID.test(accountId)) return { ok: false, result: { status: 400, body: { ok: false, reason: 'Pick an account.' } } };
  if (accountScopeFor(ctx.access) === 'none') return { ok: false, result: { status: 404, body: { ok: false, reason: 'Not found' } } };
  const list = await ctx.store.listAccounts();
  if (list.state !== 'ok') return { ok: false, result: storeFail(list.state) };
  const row = visibleAccounts(ctx, list.value).find((a) => a.id === accountId);
  if (!row) return { ok: false, result: { status: 404, body: { ok: false, reason: 'That account is not one of yours.' } } };
  return { ok: true, name: row.displayName };
}

function addDays(today: string, days: number): string {
  const t = new Date(`${today}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
}

async function logTouch(ctx: GoogleSalesCtx, accountId: string, channel: 'email' | 'visit', outcome: string, summary: string, followUpOn: string | null, nextStep: string | null): Promise<boolean> {
  const scope = accountScopeFor(ctx.access);
  const saved = await ctx.store.salesUpdate({
    accountId,
    actorId: ctx.identity.userId ?? me(ctx),
    actorEmail: me(ctx),
    enforceOwner: scope === 'own',
    detectCrossover: scope === 'own',
    channel,
    outcome,
    summary: summary.slice(0, 380),
    note: '',
    accountStage: null,
    followUpOn,
    nextStep,
    recipients: crossoverRecipients(ctx.env),
  });
  return saved.state === 'ok' && saved.value.ok;
}

// POST /api/sales/google/email { accountId, to, subject, body }
export async function handleSalesEmail(ctx: GoogleSalesCtx): Promise<SalesResult> {
  const closed = salesGate(ctx);
  if (closed) return closed;
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request, 40_000);
  if (isResult(body)) return body;
  const account = await accountFor(ctx, typeof body.accountId === 'string' ? body.accountId : '');
  if (!account.ok) return account.result;
  const compose = validateCompose(body);
  if (!compose.ok) return { status: 400, body: { ok: false, reason: compose.reason } };
  const token = await accessTokenFor(googleCtx(ctx), SCOPE_GMAIL_SEND);
  if (!token.ok) return { status: token.result.status, body: token.result.body };
  const sent = await gmailSend(ctx.google.fetch, token.token, buildRawMessage({ from: token.googleEmail, to: compose.to, subject: compose.subject, body: compose.body }));
  if (!sent.ok) return { status: 502, body: { ok: false, reason: sent.code === 'insufficient_scope' ? 'Gmail sending was not allowed. Connect Google again.' : 'Gmail did not send it. Nothing was logged.' } };
  const followUpOn = CHECKED_IN?.followUpDays ? addDays(ctx.today, CHECKED_IN.followUpDays) : null;
  const who = compose.to.length === 1 ? compose.to[0] : `${compose.to.length} recipients`;
  const logged = await logTouch(ctx, body.accountId as string, 'email', 'just_checked_in', `Email sent from Gmail to ${who}: ${compose.subject}`, followUpOn, null);
  return {
    status: 200,
    body: {
      ok: true,
      sent: true,
      logged,
      message: logged ? `Sent from ${token.googleEmail} and logged on ${account.name}.` : `Sent from ${token.googleEmail}, but the touch could not be logged. Add it with Update.`,
    },
  };
}

// POST /api/sales/google/meeting { accountId, title, date, time, minutes, attendees, location, description, sendInvites }
export async function handleSalesMeeting(ctx: GoogleSalesCtx): Promise<SalesResult> {
  const closed = salesGate(ctx);
  if (closed) return closed;
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request, 20_000);
  if (isResult(body)) return body;
  const accountId = typeof body.accountId === 'string' ? body.accountId : '';
  const account = await accountFor(ctx, accountId);
  if (!account.ok) return account.result;
  const checked = validateMeeting(body, ctx.today);
  if (!checked.ok) return { status: 400, body: { ok: false, reason: checked.reason } };
  const plan = checked.plan;
  const token = await accessTokenFor(googleCtx(ctx), SCOPE_CALENDAR_EVENTS);
  if (!token.ok) return { status: token.result.status, body: token.result.body };
  const made = await calendarInsert(ctx.google.fetch, token.token, {
    summary: plan.title,
    description: plan.description,
    location: plan.location,
    startDateTime: plan.startDateTime,
    endDateTime: plan.endDateTime,
    timeZone: 'America/New_York',
    attendees: plan.attendees,
    sendInvites: plan.sendInvites,
  });
  if (!made.ok) return { status: 502, body: { ok: false, reason: made.code === 'insufficient_scope' ? 'Calendar access was not allowed. Connect Google again.' : 'Google Calendar did not create it. Nothing was logged.' } };
  // Logged as a Sales update; the follow-up date becomes the meeting day.
  const logged = await logTouch(ctx, accountId, 'visit', 'just_checked_in', `Meeting scheduled in Google Calendar: ${plan.title}, ${plan.date} ${plan.time} ET`, plan.date, `Meeting: ${plan.title}`.slice(0, 200));
  return {
    status: 200,
    body: {
      ok: true,
      created: true,
      logged,
      eventLink: made.htmlLink,
      invitesSent: plan.sendInvites,
      message: `${logged ? 'Added to your Google Calendar and logged' : 'Added to your Google Calendar, but the touch could not be logged. Add it with Update'}${plan.sendInvites ? `; Google emailed ${plan.attendees.length} invite${plan.attendees.length === 1 ? '' : 's'}` : ''}.`,
    },
  };
}
