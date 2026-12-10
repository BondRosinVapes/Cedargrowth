'use client';

// Set-password and reset-password forms for portal users. Email and password
// only. The reset form never sends anything yet: the server replies that
// password emails are not set up.

import Link from 'next/link';
import { useState } from 'react';

const input = 'rounded-[8px] border border-hairline bg-clinical px-3 py-3 text-body-m text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cedar';
const label = 'font-mono text-specimen uppercase tracking-specimen text-tertiary';
const button = 'rounded-[8px] border border-ink px-4 py-3 font-mono text-specimen uppercase focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cedar disabled:opacity-40';

async function post(path: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  try {
    const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-cedargrowth-sales': '1' }, body: JSON.stringify(payload) });
    return (await res.json().catch(() => ({ ok: false, reason: 'That did not resolve.' }))) as Record<string, unknown>;
  } catch {
    return { ok: false, reason: 'That did not resolve.' };
  }
}

export function SetPasswordForm({ tokenHash, type, required = false }: { tokenHash: string | null; type: 'recovery' | 'invite' | null; required?: boolean }) {
  const mode = required ? 'required' : tokenHash && type ? 'token' : 'change';
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage(null);
    const payload = mode === 'token'
      ? { mode, tokenHash, type, password, confirm }
      : { mode, currentPassword: current, password, confirm };
    const res = await post('/api/sales/password/set', payload);
    setMessage({ ok: res.ok === true, text: String(res.message ?? res.reason ?? (res.ok ? 'Saved.' : 'That did not resolve.')) });
    if (res.ok) {
      setCurrent('');
      setPassword('');
      setConfirm('');
      if (mode === 'required' && typeof res.next === 'string' && res.next.startsWith('/') && !res.next.startsWith('//')) {
        window.location.assign(res.next);
      }
    }
    setPending(false);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-body-s text-secondary">
        {mode === 'required'
          ? 'Enter the temporary password from the invite email, then set your own. It must be different from the temporary one. At least 12 characters. Email and password only.'
          : mode === 'token'
            ? 'Choose a password for your portal sign-in. At least 12 characters. Email and password only.'
            : 'Change the password you use to sign in. You need to be signed in and know your current password. At least 12 characters. Email and password only.'}
      </p>
      {mode === 'change' || mode === 'required' ? (
        <label className="flex flex-col gap-1">
          <span className={label}>{mode === 'required' ? 'Temporary password' : 'Current password'}</span>
          <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required className={input} />
        </label>
      ) : null}
      <label className="flex flex-col gap-1">
        <span className={label}>New password</span>
        <input type="password" autoComplete="new-password" minLength={12} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} required className={input} />
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>New password again</span>
        <input type="password" autoComplete="new-password" minLength={12} maxLength={128} value={confirm} onChange={(e) => setConfirm(e.target.value)} required className={input} />
      </label>
      {message ? <p role={message.ok ? 'status' : 'alert'} className={`text-caption ${message.ok ? 'text-primary' : 'text-fail'}`}>{message.text}</p> : null}
      {/* P21: optional next step after a first password. Skippable. */}
      {message?.ok && mode === 'token' ? <Link href="/sales/signin?then=google" className="text-caption text-primary underline">Sign in, then connect Google for Gmail and Calendar (optional)</Link> : null}
      <button type="submit" disabled={pending} className={button}>{pending ? 'Saving' : mode === 'change' ? 'Change password' : 'Set password'}</button>
      <Link href="/sales/signin" className="text-caption text-secondary underline">Back to sign in</Link>
    </form>
  );
}

export function ResetPasswordForm() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    const res = await post('/api/sales/password/reset', { email });
    setMessage(String(res.reason ?? res.message ?? 'That did not resolve.'));
    setPending(false);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-body-s text-secondary">Enter your work email to get a reset link.</p>
      <label className="flex flex-col gap-1">
        <span className={label}>Email</span>
        <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required className={input} />
      </label>
      {message ? <p role="status" className="text-caption text-primary">{message}</p> : null}
      <button type="submit" disabled={pending} className={button}>{pending ? 'Sending' : 'Send reset link'}</button>
      <Link href="/sales/signin" className="text-caption text-secondary underline">Back to sign in</Link>
    </form>
  );
}
