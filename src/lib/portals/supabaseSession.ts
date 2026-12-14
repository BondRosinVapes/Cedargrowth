// Supabase session calls for the sales cookies. The publishable key only.
// No service key, and nothing here is logged.

import { createClient } from '@supabase/supabase-js';
import type { RefreshGrant } from './salesSession';

function client() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function revokeLocalSalesSession(tokens: { accessToken: string | null; refreshToken: string | null }): Promise<boolean> {
  const auth = client();
  if (!auth) return false;
  try {
    if (tokens.accessToken && tokens.refreshToken) {
      const set = await auth.auth.setSession({ access_token: tokens.accessToken, refresh_token: tokens.refreshToken });
      if (set.error) {
        const refreshed = await auth.auth.refreshSession({ refresh_token: tokens.refreshToken });
        if (refreshed.error || !refreshed.data.session) return true;
      }
    } else if (tokens.refreshToken) {
      const refreshed = await auth.auth.refreshSession({ refresh_token: tokens.refreshToken });
      if (refreshed.error || !refreshed.data.session) return true;
    } else {
      return true;
    }
    const { error } = await auth.auth.signOut({ scope: 'local' });
    return !error;
  } catch {
    return false;
  }
}

export async function refreshSalesSession(refreshToken: string): Promise<RefreshGrant | 'rejected' | 'unavailable'> {
  const auth = client();
  if (!auth) return 'unavailable';
  try {
    const { data, error } = await auth.auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data.session) return 'rejected';
    return {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresIn: data.session.expires_in ?? 3600,
    };
  } catch {
    return 'unavailable';
  }
}

export async function revokeOtherSalesSessions(session: { accessToken: string; refreshToken: string }): Promise<boolean> {
  const auth = client();
  if (!auth) return false;
  try {
    const set = await auth.auth.setSession({ access_token: session.accessToken, refresh_token: session.refreshToken });
    if (set.error) return false;
    const { error } = await auth.auth.signOut({ scope: 'others' });
    return !error;
  } catch {
    return false;
  }
}
