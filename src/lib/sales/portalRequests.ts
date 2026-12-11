// Portal requests. The 0160 table is the live path: Claude works requests from
// it. The webhook is optional and only fires when it is configured. A request
// counts as sent when either the table or the webhook took it. The email is
// always the session email.

import { createHmac } from 'node:crypto';
import { REQUEST_PORTALS, canRequestUpgrade, normalizeEmail, type RequestPortal } from '@/lib/portals/model';
import { chatGate, isResult, portalAuthGate, readJson, writeCheck, type SalesCtx, type SalesResult } from './handlers';

export const SEND_FAILED = "Couldn't send, try again.";
export const SENT = 'Sent.';
export const WEBHOOK_SOURCE = 'cedargrowth-sales-portal';

export type RequestKind = 'upgrade' | 'search';

export type PortalRequestInput = {
  kind: RequestKind;
  title: string;
  description: string;
  area: string | null;
  // Which portal an upgrade is for. Null for search requests.
  portal: RequestPortal | null;
  email: string;
  createdAt: string;
};

export type StoredRequest = PortalRequestInput & {
  id: string;
  status: string;
  createdByEmail: string;
};

export type RequestStore = {
  insert(row: PortalRequestInput): Promise<'ok' | 'absent' | 'failed'>;
  // Same insert, returning the new row's id so files can be attached to it.
  insertWithId?(row: PortalRequestInput): Promise<{ state: 'ok'; id: string } | { state: 'absent' | 'failed' }>;
  list(): Promise<{ state: 'ok'; rows: StoredRequest[] } | { state: 'absent' } | { state: 'failed' }>;
};

// No character limit on titles or details (Gary, Dec 10 2026). The ceiling only
// keeps one request under the host's 4.5 MB body cap. 0163 drops the old
// database length checks to match.
const TITLE_MAX = 1_000_000;
const BODY_MAX = 1_000_000;
export const REQUEST_JSON_BYTES = 4_000_000;
const AREA_MAX = 80;

export function webhookType(kind: RequestKind): 'portal.update_request' | 'portal.search_request' {
  return kind === 'search' ? 'portal.search_request' : 'portal.update_request';
}

export function webhookJson(input: PortalRequestInput): string {
  return JSON.stringify({
    source: WEBHOOK_SOURCE,
    type: webhookType(input.kind),
    requester_email: input.email,
    area: input.area,
    ...(input.portal ? { portal: input.portal } : {}),
    title: input.title,
    description: input.description,
    created_at: input.createdAt,
  });
}

// Stripe-style: t=<unix seconds>,v1=<hex HMAC-SHA256 of `${t}.${rawBody}`>.
export function signCrmWebhook(rawBody: string, secret: string, unixSeconds: number): string {
  const mac = createHmac('sha256', secret).update(`${unixSeconds}.${rawBody}`).digest('hex');
  return `t=${unixSeconds},v1=${mac}`;
}

function text(value: unknown, max: number): string | null | undefined {
  if (value == null || value === '') return null;
  if (typeof value !== 'string') return undefined;
  const clean = value.trim();
  if (!clean) return null;
  if (clean.length > max) return undefined;
  return clean;
}

export function parsePortalRequest(body: Record<string, unknown>, email: string, createdAt: string): PortalRequestInput | SalesResult {
  const kind = body.kind === 'upgrade' || body.kind === 'search' ? body.kind : null;
  if (!kind) return { status: 400, body: { ok: false, reason: 'Pick Search Requests or CRM Upgrade Requests.' } };
  const title = text(body.title, TITLE_MAX);
  if (title === undefined || title === null) return { status: 400, body: { ok: false, reason: title === undefined && typeof body.title === 'string' ? 'That is too long.' : 'Add a title.' } };
  const description = text(body.description, BODY_MAX);
  if (description === undefined || description === null) return { status: 400, body: { ok: false, reason: description === undefined && typeof body.description === 'string' ? 'That is too long.' : 'Add the details.' } };
  const area = text(body.area, AREA_MAX);
  if (area === undefined) return { status: 400, body: { ok: false, reason: 'That is too long.' } };
  return { kind, title, description, area, portal: null, email, createdAt };
}

function logStatus(status: number | 'unconfigured' | 'failed'): void {
  console.info(`crm request webhook ${status}`);
}

export async function postCrmWebhook(
  rawBody: string,
  env: Record<string, string | undefined>,
  unixSeconds: number,
  fetchImpl: typeof fetch,
): Promise<boolean> {
  const url = env.CRM_REQUEST_WEBHOOK_URL;
  const secret = env.CRM_REQUEST_WEBHOOK_SECRET;
  if (!url || !secret) {
    logStatus('unconfigured');
    return false;
  }
  const signature = signCrmWebhook(rawBody, secret, unixSeconds);
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: {
        'content-type': 'application/json',
        'X-CRM-Signature': signature,
      },
      body: rawBody,
    });
    logStatus(response.status);
    return response.ok;
  } catch {
    logStatus('failed');
    return false;
  }
}

export async function handlePortalRequest(
  ctx: SalesCtx,
  store: RequestStore,
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch,
  now = new Date(),
): Promise<SalesResult> {
  const gate = chatGate(ctx);
  if (gate) return gate;
  const email = normalizeEmail(ctx.access.email ?? ctx.identity.email);
  if (!email) return { status: 403, body: { ok: false, reason: 'Not allowed' } };
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request, REQUEST_JSON_BYTES);
  if (isResult(body)) return body;
  const parsed = parsePortalRequest(body, email, now.toISOString());
  if (isResult(parsed)) return parsed;
  let input: PortalRequestInput = parsed;
  if (parsed.kind === 'search') {
    // Search Requests: anyone signed in to a portal (Gary, Dec 11 2026). The
    // portal it came from is kept when the person can open that portal.
    const from = typeof body.portal === 'string' && (REQUEST_PORTALS as readonly string[]).includes(body.portal) ? (body.portal as RequestPortal) : null;
    const opens = from !== null && (ctx.access.isAdmin || (ctx.access.portals as readonly string[]).includes(from));
    input = { ...parsed, portal: opens ? from : null };
  } else {
    // An upgrade is for one portal, by the per-portal list; admins for any.
    // Older clients that send no portal: Nick's requests default to Sales.
    const asked = body.portal === undefined && canRequestUpgrade(ctx.access, 'sales') ? 'sales' : body.portal;
    if (!canRequestUpgrade(ctx.access, asked)) return { status: 403, body: { ok: false, reason: 'Upgrade requests for this portal come from its manager or an admin.' } };
    input = { ...parsed, portal: asked };
  }
  let saved = false;
  let requestId: string | null = null;
  if (store.insertWithId) {
    const res = await store.insertWithId(input);
    saved = res.state === 'ok';
    requestId = res.state === 'ok' ? res.id : null;
  } else {
    saved = (await store.insert(input)) === 'ok';
  }
  const hooked = env.CRM_REQUEST_WEBHOOK_URL && env.CRM_REQUEST_WEBHOOK_SECRET
    ? await postCrmWebhook(webhookJson(input), env, Math.floor(now.getTime() / 1000), fetchImpl)
    : false;
  if (!saved && !hooked) return { status: 502, body: { ok: false, reason: SEND_FAILED } };
  return { status: 200, body: { ok: true, sent: true, message: SENT, requestId } };
}

export async function handlePortalRequestList(ctx: SalesCtx, store: RequestStore): Promise<SalesResult> {
  const gate = portalAuthGate(ctx);
  if (gate) return gate;
  if (!ctx.access.isAdmin) return { status: 403, body: { ok: false, reason: 'Not allowed' } };
  const listed = await store.list();
  if (listed.state !== 'ok') return { status: 200, body: { ok: true, available: false, requests: [] } };
  return {
    status: 200,
    body: {
      ok: true,
      available: true,
      requests: listed.rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        title: row.title,
        area: row.area,
        portal: row.portal,
        status: row.status,
        createdAt: row.createdAt,
        createdByEmail: row.createdByEmail,
      })),
    },
  };
}
