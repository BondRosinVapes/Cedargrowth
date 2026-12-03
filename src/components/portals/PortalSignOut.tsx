'use client';

import { useState } from 'react';

// Posts to the existing sign-out route (clears the sales cookies) and returns
// to the sign-in page. No new endpoint.
export function PortalSignOut() {
  const [pending, setPending] = useState(false);
  async function signOut() {
    setPending(true);
    try {
      await fetch('/api/sales/signout', { method: 'POST', headers: { 'x-cedargrowth-sales': '1' } });
    } finally {
      window.location.assign('/sales/signin');
    }
  }
  return (
    <button type="button" onClick={signOut} disabled={pending} className="min-h-[44px] border border-hairline px-3 font-mono text-specimen uppercase text-primary disabled:opacity-40">
      {pending ? 'Signing out' : 'Sign out'}
    </button>
  );
}
