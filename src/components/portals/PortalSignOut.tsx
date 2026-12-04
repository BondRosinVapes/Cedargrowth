'use client';

import { useState } from 'react';
import { LogOut } from 'lucide-react';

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
    <button type="button" onClick={signOut} disabled={pending} className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-pill border border-hairline bg-clinical px-4 py-2 text-body-s font-medium leading-none text-secondary enabled:hover:border-fail enabled:hover:bg-fail/10 enabled:hover:text-fail enabled:active:bg-fail/20 enabled:active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 motion-safe:transition motion-safe:duration-hover">
      <LogOut aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
      {pending ? 'Signing out' : 'Sign out'}
    </button>
  );
}
