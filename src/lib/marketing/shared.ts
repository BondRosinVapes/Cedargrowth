// Small helpers shared by the Marketing handlers. Read only.

import type { SalesStore } from '@/lib/sales/store';
import type { StoreMetrics } from '@/lib/sales/market';

export const BRAND_CEDAR = 'cedargrowth' as const;

// Published market data is optional: absent or unpublished means "no reviewed
// market data", never a failure.
export async function readMetrics(store: SalesStore): Promise<StoreMetrics[]> {
  const res = await store.latestMetrics();
  return res.state === 'ok' ? res.value : [];
}

// Accounts where two reps were flagged and the alert is still open.
export async function listTwoRepIds(store: SalesStore): Promise<Set<string>> {
  const res = await store.listAlerts(200);
  if (res.state !== 'ok') return new Set();
  return new Set(res.value.filter((a) => a.delivery !== 'acknowledged').map((a) => a.accountId));
}
