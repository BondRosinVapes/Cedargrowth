// OAuth return notices. A plain function so Server Components can call it.
// Do not put this in a 'use client' module: Next 14 would ship a client
// reference instead of the function, and the portal pages would throw.

import { NOT_SET_UP } from './shared';

const NOTICE_TEXT: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: 'Google is connected.' },
  cancelled: { ok: false, text: 'Google connection was cancelled. Nothing was saved.' },
  wrong_domain: { ok: false, text: 'Only cedargrowthco.com Google accounts can be connected. Nothing was saved.' },
  wrong_account: { ok: false, text: 'Connect the Google account for the address you sign in with. Nothing was saved.' },
  no_offline: { ok: false, text: 'Google did not grant ongoing access. Try again and allow access. Nothing was saved.' },
  expired: { ok: false, text: 'That connection attempt expired. Start again.' },
  failed: { ok: false, text: 'Google connection did not finish. Nothing was saved.' },
  not_set_up: { ok: false, text: `${NOT_SET_UP}.` },
};

export function googleNotice(value: string | string[] | undefined): { ok: boolean; text: string } | null {
  return typeof value === 'string' ? NOTICE_TEXT[value] ?? null : null;
}
