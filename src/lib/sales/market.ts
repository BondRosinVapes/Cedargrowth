// Market tiers, priority ranking and the short "why" line. Pure.
// Input is published store metrics only (market_intel.store_metrics after a
// named approver confirmed Hoodie provenance). Staged files never reach here.
// Wording is CedarGrowth's own: market position, no product prices, no talk
// tracks, no brand names.

export type StoreMetrics = {
  license: string;
  storeName: string | null;
  periodEndMonth: string | null;
  lookbackMonths: number;
  storesInState: number | null;
  totalLookbackK: number | null;
  totalRank: number | null;
  vapeLookbackK: number | null;
  vapeRank: number | null;
  vapeLastMonthK: number | null;
  vapeLast3K: number | null;
  vapePrior3K: number | null;
  vapeSharePct: number | null;
  rosinLookbackK: number | null;
  rosinRank: number | null;
  rosinLastMonthK: number | null;
  rosinLast3K: number | null;
  rosinPrior3K: number | null;
  // Top rosin vape brands at this store over the lookback, [name, $K].
  topBrands?: [string, number][];
};

// Hoodie store-menu pre-roll listings for one store (listings, not sales).
export type StorePreroll = { license: string; menuWeek: string; skus: number; brands: [string, number][] };

// One brand row in the market brand table. t = lookback $K, o = last month $K,
// l3 / p3 = last three months / the three before, n = stores carrying.
export type MarketBrand = { b: string; t: number; o: number; l3: number; p3: number; n: number };

// Market series published with a store_sales run (stats.market). All in $K.
export type MarketSeries = {
  months: string[];
  monthly: { rosin: Record<string, number[]>; vape: Record<string, number[]> };
  brands: Record<string, MarketBrand[]>;
  prerollBrands: string[];
  prerollKief: string[];
  updated: string | null;
};

export type Tier = 1 | 2 | 3 | 4 | 5;

// Today's tier rule from the source sheet, kept as-is. Figures are $K over the
// lookback window.
export function tierFor(m: StoreMetrics | null): Tier {
  if (!m) return 5;
  const rosin = m.rosinLookbackK ?? 0;
  const vape = m.vapeLookbackK ?? 0;
  if (m.rosinLookbackK === null && m.vapeLookbackK === null) return 5;
  if (rosin >= 40) return 1;
  if (rosin >= 15 || vape >= 800) return 2;
  if (vape >= 300 || rosin >= 5) return 3;
  return 4;
}

export type StoreKind = 'independent' | 'chain';
export type Priority = 'A' | 'B' | 'C';

// Today's priority rule from the source sheet, kept as-is.
export function priorityFor(wave: 1 | 2 | 3 | null, kind: StoreKind, m: StoreMetrics | null): Priority {
  const rosin = m?.rosinLookbackK ?? 0;
  if (wave === 1 && kind === 'independent') return rosin >= 40 ? 'A' : 'B';
  if (wave === 1 && kind === 'chain') return rosin >= 40 ? 'B' : 'C';
  if (wave === 2 && kind === 'independent' && rosin >= 40) return 'B';
  return 'C';
}

export type Momentum = 'rising' | 'steady' | 'falling' | 'unknown';

// Last three months against the three before. Ignored below a small base so a
// store going from $0.2K to $0.5K does not read as "rising 150%".
export function momentum(last3: number | null, prior3: number | null, minBaseK = 3): { trend: Momentum; pct: number | null } {
  if (last3 === null || prior3 === null) return { trend: 'unknown', pct: null };
  if (prior3 < minBaseK && last3 < minBaseK) return { trend: 'unknown', pct: null };
  if (prior3 <= 0) return { trend: 'rising', pct: null };
  const pct = Math.round(((last3 - prior3) / prior3) * 100);
  if (pct >= 20) return { trend: 'rising', pct };
  if (pct <= -20) return { trend: 'falling', pct };
  return { trend: 'steady', pct };
}

function topShare(rank: number | null, of: number | null): string | null {
  if (!rank || !of || rank > of) return null;
  const pct = (rank / of) * 100;
  if (pct <= 5) return 'top 5%';
  if (pct <= 10) return 'top 10%';
  if (pct <= 25) return 'top quarter';
  if (pct <= 50) return 'top half';
  return null;
}

// Short reason a rep sees. Ranks and trends, never dollar figures.
export function whyLine(m: StoreMetrics | null): string {
  if (!m) return 'No reviewed market data yet.';
  const parts: string[] = [];
  const rosin = topShare(m.rosinRank, m.storesInState);
  const vape = topShare(m.vapeRank, m.storesInState);
  if (rosin && m.rosinRank) parts.push(`Rosin sales ${rosin} in NY (#${m.rosinRank})`);
  else if (vape && m.vapeRank) parts.push(`Vape sales ${vape} in NY (#${m.vapeRank})`);
  else if ((m.rosinLookbackK ?? 0) === 0) parts.push('No rosin sales on record');
  else parts.push('Smaller store for our categories');
  const trend = momentum(m.rosinLast3K, m.rosinPrior3K);
  if (trend.trend === 'rising') parts.push(trend.pct === null ? 'rosin picking up' : `rosin up ${trend.pct}% last 3 months`);
  if (trend.trend === 'falling' && trend.pct !== null) parts.push(`rosin down ${Math.abs(trend.pct)}% last 3 months`);
  if (gapFlag(m)) parts.push('strong vape store with little rosin');
  return parts.join('; ') + '.';
}

// High vape sales, little rosin: a store whose shoppers buy concentrates in
// vape form but where rosin is underdeveloped.
export function gapFlag(m: StoreMetrics, vapeMinK = 919, rosinMaxK = 16): boolean {
  return (m.vapeLookbackK ?? 0) >= vapeMinK && (m.rosinLookbackK ?? 0) < rosinMaxK;
}

export type RankedStore = {
  license: string;
  storeName: string | null;
  tier: Tier;
  score: number;
  why: string;
  momentum: Momentum;
  gap: boolean;
};

// Score for ordering within the same priority. Rosin weighs most because it is
// the category we sell; vape and momentum break ties.
export function marketScore(m: StoreMetrics): number {
  const rosin = m.rosinLookbackK ?? 0;
  const vape = m.vapeLookbackK ?? 0;
  const trend = momentum(m.rosinLast3K, m.rosinPrior3K);
  const bonus = trend.trend === 'rising' ? 10 : trend.trend === 'falling' ? -5 : 0;
  return Math.round((rosin + vape / 20 + bonus) * 10) / 10;
}

// The cut points that decide a "gap" store or a top-rosin store. Defaults are
// the built-in proposal; callers on manager surfaces pass the recorded
// sign-off version so one set of numbers drives every manager view.
export type MarketCuts = { rosinTopK: number; vapeGapMinK: number; rosinGapMaxK: number };
export const DEFAULT_MARKET_CUTS: MarketCuts = { rosinTopK: 100, vapeGapMinK: 919, rosinGapMaxK: 16 };

export function rankStores(metrics: readonly StoreMetrics[], cuts: MarketCuts = DEFAULT_MARKET_CUTS): RankedStore[] {
  return metrics
    .map((m) => ({
      license: m.license,
      storeName: m.storeName,
      tier: tierFor(m),
      score: marketScore(m),
      why: whyLine(m),
      momentum: momentum(m.rosinLast3K, m.rosinPrior3K).trend,
      gap: gapFlag(m, cuts.vapeGapMinK, cuts.rosinGapMaxK),
    }))
    .sort((a, b) => a.tier - b.tier || b.score - a.score || a.license.localeCompare(b.license));
}

export type Opportunity = {
  license: string;
  storeName: string | null;
  kind: 'top_rosin_unworked' | 'rising_rosin' | 'vape_gap';
  detail: string;
};

// Possible opportunities for Nick and Gary: strong stores where nobody on the
// team has made contact. `worked` holds normalized licenses with any touch.
export function findOpportunities(metrics: readonly StoreMetrics[], worked: ReadonlySet<string>, limit = 25, cuts: MarketCuts = DEFAULT_MARKET_CUTS): Opportunity[] {
  const out: Opportunity[] = [];
  for (const m of metrics) {
    if (worked.has(m.license)) continue;
    const trend = momentum(m.rosinLast3K, m.rosinPrior3K);
    if ((m.rosinLookbackK ?? 0) >= cuts.rosinTopK) out.push({ license: m.license, storeName: m.storeName, kind: 'top_rosin_unworked', detail: `Rosin #${m.rosinRank ?? '?'} in NY, nobody in contact yet` });
    else if (trend.trend === 'rising' && (m.rosinLast3K ?? 0) >= 13) out.push({ license: m.license, storeName: m.storeName, kind: 'rising_rosin', detail: `Rosin up ${trend.pct ?? ''}% last 3 months, nobody in contact yet`.replace('up % ', 'picking up ') });
    else if (gapFlag(m, cuts.vapeGapMinK, cuts.rosinGapMaxK)) out.push({ license: m.license, storeName: m.storeName, kind: 'vape_gap', detail: `Vape #${m.vapeRank ?? '?'} in NY with little rosin` });
  }
  const order = { top_rosin_unworked: 0, rising_rosin: 1, vape_gap: 2 } as const;
  return out.sort((a, b) => order[a.kind] - order[b.kind]).slice(0, limit);
}
