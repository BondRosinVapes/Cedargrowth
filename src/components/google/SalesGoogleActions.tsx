'use client';

// Sales account "Email" and "Schedule meeting" panels (P21). Nothing is sent
// or created until the rep clicks Send or Create event; each click makes one
// server call, which sends through the rep's own Gmail or Calendar and logs a
// touch on the account. Plain text email, up to five recipients, no Cc/Bcc.

import { useState } from 'react';
import { CalendarPlus, Send } from 'lucide-react';
import { BTN_BASE, BTN_PRIMARY, BTN_QUIET, MODERN_LOOK, TYPE } from '@/components/sales/look';
import { Spinner } from '@/components/sales/ui';
import { MAX_BODY, MAX_RECIPIENTS, MAX_SUBJECT, MEETING_DURATIONS } from '@/lib/google/shared';

const input = MODERN_LOOK.input;
const PANEL = 'flex w-full max-w-editorial flex-col gap-4 rounded-card border border-cedar/40 bg-clinical p-5 shadow-lift md:p-6';

async function post(path: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  try {
    const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' }, body: JSON.stringify(body) });
    return (await res.json().catch(() => ({ ok: false, reason: 'The reply could not be read.' }))) as Record<string, unknown>;
  } catch {
    return { ok: false, reason: 'That did not resolve. Nothing was sent.' };
  }
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className={TYPE.label}>{label}</span>
      {children}
    </label>
  );
}

export function EmailPanel({ accountId, accountName, from, onDone, onCancel }: { accountId: string; accountName: string; from: string; onDone: (text: string) => void; onCancel: () => void }) {
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className={PANEL}
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError(null);
        const res = await post('/api/sales/google/email', { accountId, to, subject, body });
        setBusy(false);
        if (!res.ok) { setError(String(res.reason ?? 'Nothing was sent.')); return; }
        onDone(String(res.message ?? 'Sent.'));
      }}
    >
      <div className="flex flex-col gap-1">
        <p className={TYPE.title}>Email · {accountName}</p>
        <p className={TYPE.meta}>Sends from {from} through your Gmail only when you click Send, then logs a touch on this account.</p>
      </div>
      <Field label={`To (up to ${MAX_RECIPIENTS}, comma separated)`}>
        <input className={input} type="text" inputMode="email" autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} placeholder="buyer@dispensary.com" required />
      </Field>
      <Field label="Subject">
        <input className={input} type="text" maxLength={MAX_SUBJECT} value={subject} onChange={(e) => setSubject(e.target.value)} required />
      </Field>
      <Field label="Message">
        <textarea className={input} rows={7} maxLength={MAX_BODY} value={body} onChange={(e) => setBody(e.target.value)} required />
      </Field>
      {error ? <p role="alert" className={TYPE.bodyStrong}>{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={`${BTN_BASE} ${BTN_PRIMARY}`}>{busy ? <Spinner /> : <Send aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />}{busy ? 'Sending' : 'Send'}</button>
        <button type="button" onClick={onCancel} disabled={busy} className={`${BTN_BASE} ${BTN_QUIET}`}>Cancel</button>
      </div>
    </form>
  );
}

export function MeetingPanel({ accountId, accountName, today, onDone, onCancel }: { accountId: string; accountName: string; today: string; onDone: (text: string) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(`Meeting: ${accountName}`.slice(0, 200));
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('10:00');
  const [minutes, setMinutes] = useState(30);
  const [attendees, setAttendees] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [sendInvites, setSendInvites] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className={PANEL}
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError(null);
        const res = await post('/api/sales/google/meeting', { accountId, title, date, time, minutes, attendees, location, description, sendInvites });
        setBusy(false);
        if (!res.ok) { setError(String(res.reason ?? 'Nothing was created.')); return; }
        onDone(String(res.message ?? 'Added to your calendar.'));
      }}
    >
      <div className="flex flex-col gap-1">
        <p className={TYPE.title}>Schedule meeting · {accountName}</p>
        <p className={TYPE.meta}>Adds one event to your Google Calendar when you click Create event, then logs it on this account. Times are New York time.</p>
      </div>
      <Field label="Title">
        <input className={input} type="text" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} required />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Date"><input className={input} type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
        <Field label="Start"><input className={input} type="time" value={time} onChange={(e) => setTime(e.target.value)} required /></Field>
        <Field label="Length">
          <select className={input} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            {MEETING_DURATIONS.map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60} hr`}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Attendees (optional, comma separated)">
        <input className={input} type="text" inputMode="email" autoComplete="off" value={attendees} onChange={(e) => setAttendees(e.target.value)} placeholder="buyer@dispensary.com" />
      </Field>
      <label className={`flex items-center gap-2 ${TYPE.body}`}>
        <input type="checkbox" className="h-4 w-4 accent-cedar" checked={sendInvites} onChange={(e) => setSendInvites(e.target.checked)} disabled={!attendees.trim()} />
        Have Google email the invite to attendees
      </label>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Location (optional)"><input className={input} type="text" maxLength={300} value={location} onChange={(e) => setLocation(e.target.value)} /></Field>
        <Field label="Notes (optional)"><input className={input} type="text" maxLength={4000} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      </div>
      {error ? <p role="alert" className={TYPE.bodyStrong}>{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={`${BTN_BASE} ${BTN_PRIMARY}`}>{busy ? <Spinner /> : <CalendarPlus aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />}{busy ? 'Creating' : 'Create event'}</button>
        <button type="button" onClick={onCancel} disabled={busy} className={`${BTN_BASE} ${BTN_QUIET}`}>Cancel</button>
      </div>
    </form>
  );
}
