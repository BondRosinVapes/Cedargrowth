// Google linking (P21) configuration. Names only live in the repo; values are
// set in Vercel. With any of the four unset or malformed, Google linking
// reports "not configured" and nothing calls Google.

export const GOOGLE_ENV_NAMES = [
  'GOOGLE_OAUTH_CLIENT_ID',
  'GOOGLE_OAUTH_CLIENT_SECRET',
  'GOOGLE_OAUTH_REDIRECT_URI',
  'GOOGLE_TOKEN_ENC_KEY',
] as const;

// The Workspace domain every connected Google account must belong to.
export const GOOGLE_WORKSPACE_DOMAIN = 'cedargrowthco.com';

// Minimal scopes. No Gmail read access of any kind.
export const SCOPE_GMAIL_SEND = 'https://www.googleapis.com/auth/gmail.send';
export const SCOPE_CALENDAR_EVENTS = 'https://www.googleapis.com/auth/calendar.events';
export const GOOGLE_SCOPES = ['openid', 'email', SCOPE_GMAIL_SEND, SCOPE_CALENDAR_EVENTS] as const;

export const GOOGLE_ENDPOINTS = {
  authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  revoke: 'https://oauth2.googleapis.com/revoke',
  userinfo: 'https://openidconnect.googleapis.com/v1/userinfo',
  gmailSend: 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
  calendarEvents: 'https://www.googleapis.com/calendar/v3/calendars/primary/events',
} as const;

export type GoogleConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  encKey: Buffer;
};

export type GoogleConfigResult = { ok: true; config: GoogleConfig } | { ok: false; missing: string[] };

function redirectOk(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.search || url.hash || url.username || url.password) return false;
  if (url.pathname !== '/api/google/oauth/callback') return false;
  if (url.protocol === 'https:') return true;
  return url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
}

// GOOGLE_TOKEN_ENC_KEY is 32 random bytes, base64 (openssl rand -base64 32).
export function decodeKey(value: string | undefined): Buffer | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(trimmed)) return null;
  const buf = Buffer.from(trimmed.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  return buf.length === 32 ? buf : null;
}

export function readGoogleConfig(env: Record<string, string | undefined> = process.env): GoogleConfigResult {
  const missing: string[] = [];
  const clientId = (env.GOOGLE_OAUTH_CLIENT_ID ?? '').trim();
  const clientSecret = (env.GOOGLE_OAUTH_CLIENT_SECRET ?? '').trim();
  const redirectUri = (env.GOOGLE_OAUTH_REDIRECT_URI ?? '').trim();
  const encKey = decodeKey(env.GOOGLE_TOKEN_ENC_KEY);
  if (!clientId) missing.push('GOOGLE_OAUTH_CLIENT_ID');
  if (!clientSecret) missing.push('GOOGLE_OAUTH_CLIENT_SECRET');
  if (!redirectUri || !redirectOk(redirectUri)) missing.push('GOOGLE_OAUTH_REDIRECT_URI');
  if (!encKey) missing.push('GOOGLE_TOKEN_ENC_KEY');
  if (missing.length > 0 || !encKey) return { ok: false, missing };
  return { ok: true, config: { clientId, clientSecret, redirectUri, encKey } };
}

// The server-side domain check. Google's hd parameter is only a hint, so the
// returned identity is checked here: verified address, Workspace hd claim and
// the address's own domain must all be cedargrowthco.com.
export function isWorkspaceIdentity(info: { email?: unknown; email_verified?: unknown; hd?: unknown }): boolean {
  if (typeof info.email !== 'string') return false;
  const email = info.email.trim().toLowerCase();
  const at = email.lastIndexOf('@');
  if (at < 1 || email.indexOf('@') !== at) return false;
  if (email.slice(at + 1) !== GOOGLE_WORKSPACE_DOMAIN) return false;
  if (info.email_verified !== true && info.email_verified !== 'true') return false;
  return info.hd === GOOGLE_WORKSPACE_DOMAIN;
}
