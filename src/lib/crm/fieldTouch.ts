// A field check-in counts as a touch the same way a portal quick update does.
// Visit outcomes map onto the portal outcomes, then the shared stage rule.

import { addDays, outcomeByKey, type AccountStage } from '@/lib/sales/stages';
import { resolveOutcomeStage } from '@/lib/sales/outcomeStage';
import type { VisitOutcome } from './field';

const FIELD_TO_PORTAL: Record<VisitOutcome, string> = {
  met_buyer: 'got_buyer',
  left_info: 'pitched',
  no_answer: 'buyer_not_in',
  order_taken: 'placed_order',
  other: 'just_checked_in',
};

export type FieldTouchPlan = {
  outcomeKey: string;
  accountStage: AccountStage | null;
  followUpOn: string | null;
  nextStep: string | null;
  summary: string;
};

export function planFieldTouch(outcome: VisitOutcome, current: AccountStage | null, today: string): FieldTouchPlan | null {
  const key = FIELD_TO_PORTAL[outcome];
  const portal = outcomeByKey(key);
  if (!portal) return null;
  return {
    outcomeKey: key,
    accountStage: resolveOutcomeStage(current, key, portal.stage, null),
    followUpOn: portal.followUpDays === null ? null : addDays(today, portal.followUpDays),
    nextStep: portal.nextStep || null,
    summary: `Visit: ${portal.label}`,
  };
}
