// Proposed Wave and priority thresholds. Pure.
// STATUS: PROPOSAL. Auto-approval is OFF and stays off until Gary and Nick
// confirm the numbers by reply. The database enforces the same thing
// (crm_priority_settings.auto_approval_enabled must be false in 0150). Until
// then a suggestion is shown to the sales manager, who sets Wave and priority
// by hand; nothing here writes to an account.

import type { StoreKind, StoreMetrics, Priority } from './market';
import { gapFlag } from './market';

export const AUTO_APPROVAL_ENABLED = false as const;

// Region to wave, as the source sheet does it today (geography from the
// Rochester base outward).
export const WAVE_BY_REGION: Record<string, 1 | 2 | 3> = {
  'western ny': 1,
  'finger lakes': 1,
  'central ny': 1,
  'mid-hudson': 2,
  'capital district': 2,
  'capital region': 2,
  'southern tier': 2,
  'mohawk valley': 2,
  'north country': 2,
  'new york city': 3,
  nyc: 3,
  manhattan: 3,
  brooklyn: 3,
  queens: 3,
  bronx: 3,
  'the bronx': 3,
  'staten island': 3,
  richmond: 3,
  'long island': 3,
};

export function waveForRegion(region: unknown): 1 | 2 | 3 | null {
  if (typeof region !== 'string') return null;
  return WAVE_BY_REGION[region.trim().toLowerCase()] ?? null;
}

// $K over the 12-month lookback. Cut points come from the staged store-sales
// file (589 stores, Nov 2025 to Oct 2026): rosin p50 ~16, p75 ~44 (40 is about the 73rd percentile and is the cut the sheet already uses), p90 ~100;
// vape p75 ~919. See threshold-proposal.md for counts per bucket.
export const PROPOSED_THRESHOLDS = {
  rosinTopK: 100,
  rosinStrongK: 40,
  rosinMedianK: 16,
  vapeGapMinK: 919,
  rosinGapMaxK: 16,
} as const;

export type CutPoints = { readonly rosinTopK: number; readonly rosinStrongK: number; readonly rosinMedianK: number; readonly vapeGapMinK: number; readonly rosinGapMaxK: number };

export type ThresholdSuggestion = {
  priority: Priority;
  reasons: string[];
};

export function suggestPriority(
  wave: 1 | 2 | 3 | null,
  kind: StoreKind,
  m: StoreMetrics | null,
  t: CutPoints = PROPOSED_THRESHOLDS,
): ThresholdSuggestion {
  const rosin = m?.rosinLookbackK ?? 0;
  const reasons: string[] = [];
  if (!m) return { priority: wave === 1 ? 'B' : 'C', reasons: ['No reviewed market data; wave only'] };
  const gap = gapFlag(m, t.vapeGapMinK, t.rosinGapMaxK);
  if (kind === 'independent' && (wave === 1 || wave === 2) && rosin >= t.rosinTopK) {
    reasons.push(`Rosin ${t.rosinTopK}K+ over 12 months (top 10% of NY stores)`);
    return { priority: 'A', reasons };
  }
  if (kind === 'independent' && wave === 1 && rosin >= t.rosinStrongK) {
    reasons.push(`Wave 1 independent with rosin ${t.rosinStrongK}K+ over 12 months`);
    return { priority: 'A', reasons };
  }
  if (wave === 1 && kind === 'independent') {
    reasons.push('Wave 1 independent');
    if (gap) reasons.push('strong vape store with little rosin');
    return { priority: 'B', reasons };
  }
  if (wave === 1 && kind === 'chain' && rosin >= t.rosinStrongK) {
    reasons.push(`Wave 1 chain with rosin ${t.rosinStrongK}K+ over 12 months`);
    return { priority: 'B', reasons };
  }
  if (wave === 2 && kind === 'independent' && (rosin >= t.rosinStrongK || gap)) {
    reasons.push(gap ? 'Wave 2 independent, strong vape store with little rosin' : `Wave 2 independent with rosin ${t.rosinStrongK}K+ over 12 months`);
    return { priority: 'B', reasons };
  }
  reasons.push(wave === 3 ? 'Wave 3 (later territory)' : 'Below the proposed cut points');
  return { priority: 'C', reasons };
}

export function percentile(sorted: readonly number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))));
  return sorted[idx];
}

export function distribution(values: readonly (number | null)[]): { n: number; zeros: number; p25: number | null; p50: number | null; p75: number | null; p90: number | null; p95: number | null; max: number | null } {
  const xs = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  return {
    n: xs.length,
    zeros: xs.filter((v) => v === 0).length,
    p25: percentile(xs, 25),
    p50: percentile(xs, 50),
    p75: percentile(xs, 75),
    p90: percentile(xs, 90),
    p95: percentile(xs, 95),
    max: xs.length ? xs[xs.length - 1] : null,
  };
}
