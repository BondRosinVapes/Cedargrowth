// Invite email for a Sales Portal temporary password. Sends only when
// RESEND_API_KEY and PORTAL_INVITE_FROM are both set. The password is never
// written to the log. A failure is reported as a static sentence.

import { Resend } from 'resend';
import { TEMP_PASSWORD_DAYS, formatTempPasswordExpiry } from './tempPassword';

export type InviteMailInput = {
  to: string;
  temporaryPassword: string;
  signInUrl: string;
  expiresAt: string;
};

const FROM_RE = /^[^<>\s"]+@[^<>\s"]+\.[A-Za-z]{2,}$/;

export function inviteMailConfigured(env: Record<string, string | undefined> = process.env): boolean {
  const key = env.RESEND_API_KEY;
  const from = env.PORTAL_INVITE_FROM?.trim() ?? '';
  return Boolean(key) && FROM_RE.test(from);
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function renderInviteEmail(input: InviteMailInput): { subject: string; text: string; html: string } {
  const when = formatTempPasswordExpiry(input.expiresAt);
  const subject = 'Your CedarGrowth Sales Portal sign-in';
  const text = [
    'You are invited to the CedarGrowth Sales Portal.',
    '',
    `Sign in: ${input.signInUrl}`,
    '',
    `Temporary password: ${input.temporaryPassword}`,
    '',
    'This password is temporary. You must set your own password the first time you sign in, before you can open any other portal page. After that, this temporary password stops working.',
    '',
    `It expires on ${when} (${TEMP_PASSWORD_DAYS} days after it was sent). If it expires, ask an admin to send a new invite.`,
    '',
    'Do not share this password.',
  ].join('\n');
  const html = [
    '<p>You are invited to the CedarGrowth Sales Portal.</p>',
    `<p>Sign in: <a href="${escapeHtml(input.signInUrl)}">${escapeHtml(input.signInUrl)}</a></p>`,
    `<p>Temporary password: <strong>${escapeHtml(input.temporaryPassword)}</strong></p>`,
    '<p>This password is temporary. You must set your own password the first time you sign in, before you can open any other portal page. After that, this temporary password stops working.</p>',
    `<p>It expires on ${escapeHtml(when)} (${TEMP_PASSWORD_DAYS} days after it was sent). If it expires, ask an admin to send a new invite.</p>`,
    '<p>Do not share this password.</p>',
  ].join('');
  return { subject, text, html };
}

export async function sendInviteEmail(input: InviteMailInput, env: Record<string, string | undefined> = process.env): Promise<{ sent: boolean; configured: boolean }> {
  if (!inviteMailConfigured(env)) return { sent: false, configured: false };
  const from = env.PORTAL_INVITE_FROM?.trim() ?? '';
  const key = env.RESEND_API_KEY ?? '';
  const message = renderInviteEmail(input);
  try {
    const resend = new Resend(key);
    const result = await resend.emails.send({ from, to: input.to, subject: message.subject, text: message.text, html: message.html });
    if (result.error) {
      console.error('Portal invite email failed');
      return { sent: false, configured: true };
    }
    return { sent: true, configured: true };
  } catch {
    console.error('Portal invite email failed');
    return { sent: false, configured: true };
  }
}
