// Client-safe constants and view types for Google linking (P21). No secrets,
// no Node APIs: imported by both the portal UI and the server.

export const MAX_RECIPIENTS = 5;
export const MAX_ATTENDEES = 20;
export const MAX_SUBJECT = 200;
export const MAX_BODY = 10_000;
export const MEETING_DURATIONS = [15, 30, 45, 60, 90, 120] as const;

export const NOT_SET_UP = "Google connection isn't set up yet";

// What the portal UI may know about a connection. Never a token.
export type GoogleStatusView =
  | { kind: 'not_configured' }
  | { kind: 'unavailable' }
  | { kind: 'disconnected' }
  | { kind: 'connected'; googleEmail: string; scopes: string[]; connectedAt: string; gmail: boolean; calendar: boolean };

export type TeamConnectionRow = { ownerEmail: string; connected: boolean; connectedAt: string | null };

export const SCOPE_LABEL: Record<string, string> = {
  openid: 'Sign-in identity',
  email: 'Email address',
  'https://www.googleapis.com/auth/userinfo.email': 'Email address',
  'https://www.googleapis.com/auth/gmail.send': 'Gmail: send only',
  'https://www.googleapis.com/auth/calendar.events': 'Calendar: events',
};
