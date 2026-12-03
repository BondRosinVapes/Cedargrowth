// State-aware "market share" label for the CRM territory view (gap E5).
// Replaces the hard-coded "Needs Hoodie" with what is actually true:
//   needs_data   no Hoodie file has been staged or published
//   not_reviewed a file is staged but no named approver has published it
//   published    a file was published by a named approver; the regional dollar
//                share itself is not computed yet, so no number is shown
//   unknown      the state could not be read (never guessed)
// Reads counts and dates only. No store-level numbers leave this module.

import type { SupabaseClient } from '@supabase/supabase-js';

export type MarketDataState = {
  state: 'needs_data' | 'not_reviewed' | 'published' | 'unknown';
  publishedOn: string | null; // YYYY-MM-DD of the latest publish
  stagedCount: number; // files waiting for review
};

export type MarketStateReader = () => Promise<MarketDataState>;

export const MARKET_STATE_UNKNOWN: MarketDataState = { state: 'unknown', publishedOn: null, stagedCount: 0 };

type Snapshot = { publishedAt: string | null; stagedCount: number };

export function combineMarketState(parts: readonly (Snapshot | null)[]): MarketDataState {
  const known = parts.filter((p): p is Snapshot => p !== null);
  if (known.length === 0) return MARKET_STATE_UNKNOWN;
  const publishedAt = known.map((p) => p.publishedAt).filter((v): v is string => !!v).sort().at(-1) ?? null;
  const stagedCount = known.reduce((sum, p) => sum + Math.max(0, Math.floor(p.stagedCount || 0)), 0);
  if (publishedAt) return { state: 'published', publishedOn: publishedAt.slice(0, 10), stagedCount };
  if (stagedCount > 0) return { state: 'not_reviewed', publishedOn: null, stagedCount };
  return { state: 'needs_data', publishedOn: null, stagedCount: 0 };
}

export function marketShareLabel(value: MarketDataState): string {
  switch (value.state) {
    case 'needs_data':
      return 'Needs Hoodie data';
    case 'not_reviewed':
      return value.stagedCount === 1 ? 'Hoodie file staged, not yet reviewed' : `${value.stagedCount} Hoodie files staged, not yet reviewed`;
    case 'published': {
      const waiting = value.stagedCount > 0 ? `; ${value.stagedCount === 1 ? 'a newer file is' : `${value.stagedCount} newer files are`} waiting for review` : '';
      return `Hoodie data published ${value.publishedOn}; regional share not computed yet${waiting}`;
    }
    default:
      return 'Hoodie data state could not be read';
  }
}

function snapshotFrom(value: unknown, publishedKey: string, stagedKey: string): Snapshot | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const at = row[publishedKey];
  const staged = row[stagedKey];
  return { publishedAt: typeof at === 'string' && at ? at : null, stagedCount: typeof staged === 'number' ? staged : Number(staged ?? 0) || 0 };
}

// Supabase reader. Prefers crm_market_data_state() (migration 0151), which sees
// both the 0142 Hoodie runs and the 0150 store_sales seed runs. Before 0151 is
// applied it falls back to the 0150 seed runs alone (service_role can select
// them); the 0142 runs are invisible to service_role, so that half is unknown.
export function supabaseMarketStateReader(client: SupabaseClient | null): MarketStateReader {
  return async () => {
    if (!client) return MARKET_STATE_UNKNOWN;
    try {
      const rpc = await client.rpc('crm_market_data_state');
      if (!rpc.error && rpc.data) {
        return combineMarketState([
          snapshotFrom(rpc.data, 'hoodie_published_at', 'hoodie_staged'),
          snapshotFrom(rpc.data, 'seed_published_at', 'seed_staged'),
        ]);
      }
    } catch {
      // fall through to the 0150 table
    }
    try {
      const res = await client.from('crm_seed_runs').select('status, approved_at').eq('kind', 'store_sales').eq('brand', 'cedargrowth');
      if (res.error || !Array.isArray(res.data)) return MARKET_STATE_UNKNOWN;
      const rows = res.data as { status: string; approved_at: string | null }[];
      const publishedAt = rows.filter((r) => r.status === 'published' && r.approved_at).map((r) => r.approved_at as string).sort().at(-1) ?? null;
      const stagedCount = rows.filter((r) => r.status === 'staged').length;
      const seed = combineMarketState([{ publishedAt, stagedCount }]);
      // Without 0151 the 0142 Hoodie runs cannot be read, so "needs data" is not
      // provable from here; only a positive seed-run state is reported.
      return seed.state === 'needs_data' ? MARKET_STATE_UNKNOWN : seed;
    } catch {
      return MARKET_STATE_UNKNOWN;
    }
  };
}
