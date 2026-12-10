'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

// thenGoogle (P21): after a first password, sign-in continues to the optional
// "Connect Google" step instead of the portal; that step links on to the portal.
export function SignInForm({ nextPath, thenGoogle = false }: { nextPath: string; thenGoogle?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const res = await fetch('/api/sales/signin', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-cedargrowth-sales': '1' },
        body: JSON.stringify({ email, password, next: nextPath }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && typeof body.next === 'string') {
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
      <label className="flex flex-col gap-1">
        <span className="font-mono text-specimen uppercase tracking-specimen text-tertiary">Email</span>
        <input
          type="email"
          name="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
          className="rounded-[8px] border border-hairline bg-clinical px-3 py-3 text-body-m text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cedar"
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-mono text-specimen uppercase tracking-specimen text-tertiary">Password</span>
        <input
          type="password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
          className="rounded-[8px] border border-hairline bg-clinical px-3 py-3 text-body-m text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cedar"
        />
      </label>
      {error ? <p role="alert" className="text-caption text-fail">{error}</p> : null}
      <button type="submit" disabled={pending} className="rounded-[8px] border border-ink px-4 py-3 font-mono text-specimen uppercase focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cedar disabled:opacity-40">
        {pending ? 'Signing in' : 'Sign in'}
      </button>
    </form>
  );
}
