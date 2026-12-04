// One set of A/B/C cut points for every manager surface (Market ranking
// suggestions and possible-opportunity alerts). When Nick and Gary record a
// version on the Threshold sign-off screen, that recorded version is what the
// suggestions use; before anything is recorded the built-in proposal applies.
// Pure apart from the injected store. Suggestions are never written to an
// account: the sales manager still sets Wave and priority by hand.

import { PROPOSED_THRESHOLDS } from './thresholds';
import type { MarketCuts } from './market';
import type { SignoffStore, ThresholdCuts } from './signoffStore';

export type ActiveCuts = {
  cuts: ThresholdCuts;
  market: MarketCuts;
  // null while nothing is recorded (built-in proposal in use).
  version: number | null;
  source: 'recorded' | 'built_in';
};

export function toMarketCuts(c: ThresholdCuts): MarketCuts {
  return { rosinTopK: c.rosinTopK, vapeGapMinK: c.vapeGapMinK, rosinGapMaxK: c.rosinGapMaxK };
}

export async function activeCuts(signoff: SignoffStore | undefined): Promise<ActiveCuts> {
  const builtIn: ActiveCuts = { cuts: { ...PROPOSED_THRESHOLDS }, market: toMarketCuts(PROPOSED_THRESHOLDS), version: null, source: 'built_in' };
  if (!signoff) return builtIn;
  try {
    const res = await signoff.thresholdState();
    if (res.state !== 'ok' || !res.value.current) return builtIn;
    const cuts = res.value.current.cuts;
    return { cuts, market: toMarketCuts(cuts), version: res.value.current.version, source: 'recorded' };
  } catch {
    return builtIn;
  }
}
