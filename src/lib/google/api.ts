// Plain-fetch calls to Google (P21). No SDK. fetch is injected so the selftest
// runs offline. Response bodies from the token endpoint carry secrets, so this
// module never logs and only ever returns the fields it needs.

import { GOOGLE_ENDPOINTS, type GoogleConfig } from './config';

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export type TokenGrant = { accessToken: string; refreshToken: string | null; scopes: string[] };
export type GoogleFail = { ok: false; code: string };

async function json(res: Response): Promise<Record<string, unknown>> {
  try {
    const body = (await res.json()) as unknown;
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function errorCode(body: Record<string, unknown>, fallback: string): string {
  const raw = typeof body.error === 'string' ? body.error : fallback;
  return /^[a-z_]{1,40}$/.test(raw) ? raw : fallback;
}

function form(fields: Record<string, string>): RequestInit {
  return { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString(), cache: 'no-store' };
}

export async function exchangeCode(fetcher: Fetch, config: GoogleConfig, code: string, verifier: string): Promise<{ ok: true; grant: TokenGrant } | GoogleFail> {
  try {
    const res = await fetcher(GOOGLE_ENDPOINTS.token, form({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: verifier,
    }));
    const body = await json(res);
    if (!res.ok || typeof body.access_token !== 'string') return { ok: false, code: errorCode(body, 'token_exchange_failed') };
    return {
      ok: true,
      grant: {
        accessToken: body.access_token,
        refreshToken: typeof body.refresh_token === 'string' ? body.refresh_token : null,
        scopes: typeof body.scope === 'string' ? body.scope.split(/\s+/).filter(Boolean) : [],
      },
    };
  } catch {
    return { ok: false, code: 'network' };
  }
}

export async function refreshAccess(fetcher: Fetch, config: GoogleConfig, refreshToken: string): Promise<{ ok: true; accessToken: string } | GoogleFail> {
  try {
    const res = await fetcher(GOOGLE_ENDPOINTS.token, form({ client_id: config.clientId, client_secret: config.clientSecret, refresh_token: refreshToken, grant_type: 'refresh_token' }));
    const body = await json(res);
    if (!res.ok || typeof body.access_token !== 'string') return { ok: false, code: errorCode(body, 'refresh_failed') };
    return { ok: true, accessToken: body.access_token };
  } catch {
    return { ok: false, code: 'network' };
  }
}

export type GoogleIdentity = { sub: string; email: string; email_verified: unknown; hd: unknown };

export async function userInfo(fetcher: Fetch, accessToken: string): Promise<{ ok: true; info: GoogleIdentity } | GoogleFail> {
  try {
    const res = await fetcher(GOOGLE_ENDPOINTS.userinfo, { headers: { authorization: `Bearer ${accessToken}` }, cache: 'no-store' });
    const body = await json(res);
    if (!res.ok || typeof body.sub !== 'string' || typeof body.email !== 'string') return { ok: false, code: 'userinfo_failed' };
    return { ok: true, info: { sub: body.sub, email: body.email, email_verified: body.email_verified, hd: body.hd } };
  } catch {
    return { ok: false, code: 'network' };
  }
}

// Revokes the refresh token (and with it the grant) at Google. A token Google
// no longer knows counts as revoked.
export async function revokeToken(fetcher: Fetch, token: string): Promise<{ ok: true; alreadyGone: boolean } | GoogleFail> {
  try {
    const res = await fetcher(GOOGLE_ENDPOINTS.revoke, form({ token }));
    if (res.ok) return { ok: true, alreadyGone: false };
    const body = await json(res);
    if (res.status === 400 && body.error === 'invalid_token') return { ok: true, alreadyGone: true };
    return { ok: false, code: errorCode(body, 'revoke_failed') };
  } catch {
    return { ok: false, code: 'network' };
  }
}

export async function gmailSend(fetcher: Fetch, accessToken: string, raw: string): Promise<{ ok: true; id: string | null } | GoogleFail> {
  try {
    const res = await fetcher(GOOGLE_ENDPOINTS.gmailSend, {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ raw }),
      cache: 'no-store',
    });
    const body = await json(res);
    if (!res.ok) return { ok: false, code: res.status === 403 ? 'insufficient_scope' : 'send_failed' };
    return { ok: true, id: typeof body.id === 'string' ? body.id : null };
  } catch {
    return { ok: false, code: 'network' };
  }
}

export type CalendarEventInput = {
  summary: string;
  description: string;
  location: string;
  startDateTime: string;
  endDateTime: string;
  timeZone: string;
  attendees: string[];
  sendInvites: boolean;
};

export async function calendarInsert(fetcher: Fetch, accessToken: string, event: CalendarEventInput): Promise<{ ok: true; id: string | null; htmlLink: string | null } | GoogleFail> {
  const url = new URL(GOOGLE_ENDPOINTS.calendarEvents);
  // Attendees are emailed by Google only when the person ticks "Send invites".
  url.searchParams.set('sendUpdates', event.sendInvites && event.attendees.length > 0 ? 'all' : 'none');
  const payload: Record<string, unknown> = {
    summary: event.summary,
    start: { dateTime: event.startDateTime, timeZone: event.timeZone },
    end: { dateTime: event.endDateTime, timeZone: event.timeZone },
  };
  if (event.description) payload.description = event.description;
  if (event.location) payload.location = event.location;
  if (event.attendees.length > 0) payload.attendees = event.attendees.map((email) => ({ email }));
  try {
    const res = await fetcher(url.toString(), {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });
    const body = await json(res);
    if (!res.ok) return { ok: false, code: res.status === 403 ? 'insufficient_scope' : 'event_failed' };
    const link = typeof body.htmlLink === 'string' && body.htmlLink.startsWith('https://www.google.com/calendar/') ? body.htmlLink : null;
    return { ok: true, id: typeof body.id === 'string' ? body.id : null, htmlLink: link };
  } catch {
    return { ok: false, code: 'network' };
  }
}
