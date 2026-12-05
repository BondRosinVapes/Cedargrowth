'use client';

// Google connection card (P21), shown in every portal. States: not set up
// (env or migration missing), unavailable, not connected, connected. Shows
// the connected Google address, the scopes Google granted and Disconnect.
// Admins also see who on the team is connected (yes/no only, never tokens).
// Nothing here talks to Google: Connect is a link to the server start route,
// Disconnect posts to the server, which revokes at Google.

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CalendarDays, Link2, Mail, ShieldCheck, Unplug } from 'lucide-react';
import { BTN_BASE, BTN_DANGER, TYPE } from '@/components/sales/look';
import { BENTO_TILE, BENTO_TILE_HOVER, Chip, Spinner } from '@/components/sales/ui';
import { NOT_SET_UP, SCOPE_LABEL, type GoogleStatusView, type TeamConnectionRow } from '@/lib/google/shared';

// BTN_PRIMARY for an <a> (an anchor is never :disabled, so no enabled: prefix).
const LINK_BTN_PRIMARY = 'border-ink bg-ink text-inverse hover:border-cedar hover:bg-cedar hover:shadow-card active:bg-cedar/85';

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

function connectHref(next: string): string {
  return `/api/google/oauth/start?next=${encodeURIComponent(next)}`;
}

export function ConnectGoogleButton({ next, label = 'Connect Google' }: { next: string; label?: string }) {
  // A plain link: the server sets state and PKCE and sends the browser to Google.
  return (
    <a href={connectHref(next)} className={`${BTN_BASE} ${LINK_BTN_PRIMARY}`}>
      <Link2 aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
      {label}
    </a>
  );
}

function when(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric' }).format(d);
}

export function GoogleConnectionCard({ status, next, team = null, notice = null }: { status: GoogleStatusView; next: string; team?: TeamConnectionRow[] | null; notice?: { ok: boolean; text: string } | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(notice);

  async function disconnect() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/google/disconnect', { method: 'POST', headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' }, body: '{}' });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; reason?: string };
      setMessage({ ok: body.ok === true, text: String(body.message ?? body.reason ?? 'That did not resolve.') });
      if (body.ok) router.refresh();
    } catch {
      setMessage({ ok: false, text: 'That did not resolve.' });
    }
    setBusy(false);
  }

  return (
    <section aria-labelledby="google-connection-title" className={`${BENTO_TILE} ${BENTO_TILE_HOVER} flex flex-col gap-5 p-5 md:p-6`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-cedar/10 text-cedar">
            <ShieldCheck className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id="google-connection-title" className={TYPE.title}>Google connection</h2>
            <p className={TYPE.body}>
              {status.kind === 'connected'
                ? 'Gmail and Calendar are used only when you click Send or Create event.'
                : 'Connect your cedargrowthco.com Google account to send email from Gmail and add meetings to your Calendar from the portal.'}
            </p>
          </div>
        </div>
        {status.kind === 'connected' ? <Chip tone="pass">Connected</Chip> : status.kind === 'disconnected' ? <Chip tone="neutral">Not connected</Chip> : <Chip tone="attention">Not set up</Chip>}
      </div>

      {message ? <p role={message.ok ? 'status' : 'alert'} className={`rounded-tile px-4 py-3 text-body-s ${message.ok ? 'bg-pass/10 text-primary' : 'bg-attention/10 text-primary'}`}>{message.text}</p> : null}

      {status.kind === 'not_configured' ? (
        <p className={`rounded-tile bg-parchment/70 px-4 py-3 ${TYPE.bodyStrong}`}>{NOT_SET_UP}. It turns on once the Google OAuth settings are added and migration 0156 is applied.</p>
      ) : null}
      {status.kind === 'unavailable' ? <p className={`rounded-tile bg-parchment/70 px-4 py-3 ${TYPE.bodyStrong}`}>The Google connection could not be read right now.</p> : null}

      {status.kind === 'disconnected' ? (
        <div className="flex flex-wrap items-center gap-3">
          <ConnectGoogleButton next={next} />
          <p className={TYPE.meta}>Asks for: your email address, Gmail send only, Calendar events. No access to read your mail.</p>
        </div>
      ) : null}

      {status.kind === 'connected' ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="flex flex-col gap-1 rounded-tile bg-parchment/70 px-4 py-3">
            <p className={TYPE.meta}>Account</p>
            <p className={`${TYPE.bodyStrong} break-all`}>{status.googleEmail}</p>
            {when(status.connectedAt) ? <p className={TYPE.meta}>Since {when(status.connectedAt)}</p> : null}
          </div>
          <div className="flex flex-col gap-2 rounded-tile bg-parchment/70 px-4 py-3 md:col-span-2">
            <p className={TYPE.meta}>Access granted</p>
            <div className="flex flex-wrap gap-1.5">
              {status.scopes.map((scope) => <Chip key={scope} tone={scope.includes('gmail') || scope.includes('calendar') ? 'cedar' : 'neutral'} dot={false}>{SCOPE_LABEL[scope] ?? scope}</Chip>)}
            </div>
            <div className="flex flex-wrap gap-3 pt-1">
              <span className={`inline-flex items-center gap-1.5 ${TYPE.meta}`}><Mail aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />{status.gmail ? 'Email from Sales accounts' : 'Gmail not granted'}</span>
              <span className={`inline-flex items-center gap-1.5 ${TYPE.meta}`}><CalendarDays aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />{status.calendar ? 'Schedule meetings' : 'Calendar not granted'}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 md:col-span-3">
            <button type="button" disabled={busy} onClick={disconnect} className={`${BTN_BASE} ${BTN_DANGER}`}>
              {busy ? <Spinner /> : <Unplug aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />}
              {busy ? 'Disconnecting' : 'Disconnect'}
            </button>
            <p className={TYPE.meta}>Disconnect revokes access at Google and deletes the saved connection.</p>
          </div>
        </div>
      ) : null}

      {team ? (
        <div className="flex flex-col gap-2 border-t border-hairline/60 pt-4">
          <p className={TYPE.label}>Team connections (admins see status only)</p>
          {team.length === 0 ? <p className={TYPE.meta}>Nobody has connected Google yet.</p> : (
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {team.map((row) => (
                <li key={row.ownerEmail} className="flex flex-wrap items-center justify-between gap-2 rounded-tile bg-parchment/70 px-4 py-2.5 hover:bg-bone/60 motion-safe:transition motion-safe:duration-hover">
                  <span className={`${TYPE.bodyStrong} min-w-0 break-all`}>{row.ownerEmail}</span>
                  <Chip tone={row.connected ? 'pass' : 'neutral'}>{row.connected ? 'Connected' : 'Not connected'}</Chip>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}
