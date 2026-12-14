'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

const EMAIL_KEY = 'cg-sales-email';

// thenGoogle (P21): after a first password, sign-in continues to the optional
// "Connect Google" step instead of the portal; that step links on to the portal.
export function SignInForm({ nextPath, thenGoogle = false }: { nextPath: string; thenGoogle?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(EMAIL_KEY);
      if (saved) setEmail(saved);
    } catch {
      // A private window can refuse localStorage. The field stays empty.
    }
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const res = await fetch('/api/sales/signin', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-cedargrowth-sales': '1' },
        body: JSON.stringify({ email, password, next: nextPath, remember }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && typeof body.next === 'string') {
        try {
          if (remember) localStorage.setItem(EMAIL_KEY, email.trim());
          else localStorage.removeItem(EMAIL_KEY);
        } catch {
          // The session cookies are already set. A blocked localStorage only skips the email prefill.
        }
        const mustChange = body.mustChangePassword === true;
        router.replace(mustChange ? body.next : thenGoogle ? '/sales/signin/connect-google' : body.next);
        router.refresh();
        return;
      }
      setError(typeof body.error === 'string' ? body.error : 'That did not resolve.');
      setPending(false);
    } catch {
      setError('That did not resolve.');
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1" htmlFor="sales-email">
        <span className="font-mono text-specimen uppercase tracking-specimen text-tertiary">Email</span>
        <input
          id="sales-email"
          type="email"
          name="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
          className="rounded-[8px] border border-hairline bg-clinical px-3 py-3 text-body-m text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cedar"
        />
      </label>
      <label className="flex flex-col gap-1" htmlFor="sales-password">
        <span className="font-mono text-specimen uppercase tracking-specimen text-tertiary">Password</span>
        <input
          id="sales-password"
          type="password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
          className="rounded-[8px] border border-hairline bg-clinical px-3 py-3 text-body-m text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cedar"
        />
      </label>
      <label className="flex items-center gap-2 text-body-m text-primary" htmlFor="sales-remember">
        <input
          id="sales-remember"
          name="remember"
          type="checkbox"
          checked={remember}
          onChange={(event) => setRemember(event.target.checked)}
          className="h-4 w-4 rounded-[8px] border border-hairline"
        />
        Remember me
      </label>
      {error ? <p role="alert" className="text-caption text-fail">{error}</p> : null}
      <button type="submit" disabled={pending} className="rounded-[8px] border border-ink px-4 py-3 font-mono text-specimen uppercase focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cedar disabled:opacity-40">
        {pending ? 'Signing in' : 'Sign in'}
      </button>
    </form>
  );
}
