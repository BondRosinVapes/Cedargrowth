'use client';

import { useEffect } from 'react';

const PING_MS = 10 * 60 * 1000;

// Asks the server to rotate the sales cookies before the one-hour access
// token expires. Renders nothing. The server no-ops while the token is fresh.
export function SessionKeepAlive() {
  useEffect(() => {
    let stopped = false;
    let last = 0;
    const ping = () => {
      if (stopped || document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - last < 60_000) return;
      last = now;
      void fetch('/api/sales/refresh', {
        method: 'POST',
        headers: { 'x-cedargrowth-sales': '1' },
        credentials: 'same-origin',
      });
    };
    ping();
    const id = window.setInterval(ping, PING_MS);
    document.addEventListener('visibilitychange', ping);
    return () => {
      stopped = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', ping);
    };
  }, []);
  return null;
}
