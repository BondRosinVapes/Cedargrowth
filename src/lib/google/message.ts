// Builds the plain-text RFC 5322 message Gmail sends, and validates compose
// and meeting input. Pure. Header values are checked for CR/LF so nothing can
// add a header (no Bcc, no extra recipients). One message, a few recipients:
// no bulk email.

import { normalizeEmail } from '@/lib/portals/model';
import { MAX_ATTENDEES, MAX_BODY, MAX_RECIPIENTS, MAX_SUBJECT, MEETING_DURATIONS } from './shared';

export function parseAddressList(value: unknown, max: number): { ok: true; list: string[] } | { ok: false; reason: string } {
  const raw = Array.isArray(value) ? value.join(',') : typeof value === 'string' ? value : '';
  if (/[\r\n]/.test(raw)) return { ok: false, reason: 'An address could not be read.' };
  const parts = raw.split(/[,;\s]+/).map((part) => part.trim()).filter(Boolean);
  const list: string[] = [];
  for (const part of parts) {
    const email = normalizeEmail(part);
    if (!email || !/^[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) return { ok: false, reason: `"${part.slice(0, 60)}" is not an email address.` };
    if (!list.includes(email)) list.push(email);
  }
  if (list.length > max) return { ok: false, reason: `Up to ${max} addresses.` };
  return { ok: true, list };
}

function encodeHeaderWord(text: string): string {
  return /^[\x20-\x7e]*$/.test(text) ? text : `=?UTF-8?B?${Buffer.from(text, 'utf8').toString('base64')}?=`;
}

export type ComposeInput = { from: string; to: string[]; subject: string; body: string };

export function validateCompose(input: { to?: unknown; subject?: unknown; body?: unknown }): { ok: true; to: string[]; subject: string; body: string } | { ok: false; reason: string } {
  const to = parseAddressList(input.to, MAX_RECIPIENTS);
  if (!to.ok) return to;
  if (to.list.length === 0) return { ok: false, reason: 'Add who the email is to.' };
  const subject = typeof input.subject === 'string' ? input.subject.trim() : '';
  if (!subject) return { ok: false, reason: 'Add a subject.' };
  if (subject.length > MAX_SUBJECT || /[\r\n]/.test(subject)) return { ok: false, reason: 'The subject is too long or has a line break.' };
  const body = typeof input.body === 'string' ? input.body : '';
  if (!body.trim()) return { ok: false, reason: 'Write the message.' };
  if (body.length > MAX_BODY) return { ok: false, reason: 'The message is too long.' };
  return { ok: true, to: to.list, subject, body };
}

// base64url of the full message, as Gmail's messages.send expects.
export function buildRawMessage(input: ComposeInput): string {
  for (const value of [input.from, input.subject, ...input.to]) {
    if (/[\r\n]/.test(value)) throw new Error('header value has a line break');
  }
  const lines = [
    `From: ${input.from}`,
    `To: ${input.to.join(', ')}`,
    `Subject: ${encodeHeaderWord(input.subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(input.body.replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n'),
  ];
  return Buffer.from(lines.join('\r\n'), 'utf8').toString('base64url');
}

const DURATIONS = MEETING_DURATIONS;

export type MeetingPlan = {
  title: string;
  date: string;
  time: string;
  minutes: number;
  startDateTime: string;
  endDateTime: string;
  attendees: string[];
  location: string;
  description: string;
  sendInvites: boolean;
};

function addMinutes(date: string, time: string, minutes: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  // Wall-clock arithmetic in UTC; Google applies the America/New_York zone.
  const t = new Date(Date.UTC(y, m - 1, d, hh, mm + minutes));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}T${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:00`;
}

export function validateMeeting(input: Record<string, unknown>, today: string): { ok: true; plan: MeetingPlan } | { ok: false; reason: string } {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title || title.length > 200) return { ok: false, reason: 'Add a title (up to 200 characters).' };
  const date = typeof input.date === 'string' ? input.date : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return { ok: false, reason: 'Pick a date.' };
  if (date < today) return { ok: false, reason: 'The date is in the past.' };
  const time = typeof input.time === 'string' ? input.time : '';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { ok: false, reason: 'Pick a start time.' };
  const minutes = Number(input.minutes);
  if (!(DURATIONS as readonly number[]).includes(minutes)) return { ok: false, reason: 'Pick a length.' };
  const attendees = parseAddressList(input.attendees ?? '', MAX_ATTENDEES);
  if (!attendees.ok) return attendees;
  const location = typeof input.location === 'string' ? input.location.trim() : '';
  if (location.length > 300) return { ok: false, reason: 'The location is too long.' };
  const description = typeof input.description === 'string' ? input.description.trim() : '';
  if (description.length > 4000) return { ok: false, reason: 'The notes are too long.' };
  return {
    ok: true,
    plan: {
      title,
      date,
      time,
      minutes,
      startDateTime: `${date}T${time}:00`,
      endDateTime: addMinutes(date, time, minutes),
      attendees: attendees.list,
      location,
      description,
      sendInvites: input.sendInvites === true && attendees.list.length > 0,
    },
  };
}
