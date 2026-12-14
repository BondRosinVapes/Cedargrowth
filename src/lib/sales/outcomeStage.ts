// One-tap outcome stages. The account list is not a single line:
// lapsed, not_now and not_a_fit sit after active_account, so "only move the
// index up" would block a real re-engagement. This rule is the one both the
// portal quick update and the field check-in use.
//
// - A stage the rep picked on purpose is kept, even if it moves backward.
// - not_now and not_a_fit apply as chosen.
// - Placed an order or Reordered on an active account, a lapsed store, a
//   not_now or not_a_fit store, or a store already at first order becomes
//   active_account. Earlier stores follow the outcome (first order, or
//   active account for a reorder).
// - Any other outcome moves forward along target -> active_account, and
//   never backward. From lapsed, not_now or not_a_fit it applies as chosen,
//   so a pitch can bring a lapsed store back.
// - No stage (buyer not in, just checked in) leaves the current stage alone.
// A null result means "do not change the stage".

import type { AccountStage } from './stages';

const PIPELINE: readonly AccountStage[] = [
  'target',
  'buyer_identified',
  'pitched',
  'sampling',
  'vendor_setup',
  'first_order',
  'active_account',
];

const ORDER_KEYS = new Set(['placed_order', 'reordered']);
const EXIT_KEYS = new Set(['not_now', 'not_a_fit']);

export function resolveOutcomeStage(
  current: AccountStage | null,
  outcomeKey: string,
  outcomeStage: AccountStage | null,
  explicit: AccountStage | null,
): AccountStage | null {
  if (explicit) return explicit;
  if (!outcomeStage) return null;
  if (EXIT_KEYS.has(outcomeKey)) return outcomeStage;
  if (ORDER_KEYS.has(outcomeKey)) {
    if (current === 'lapsed' || current === 'not_now' || current === 'not_a_fit' || current === 'active_account' || current === 'first_order') {
      return 'active_account';
    }
    return outcomeStage;
  }
  if (current === null || current === 'lapsed' || current === 'not_now' || current === 'not_a_fit') return outcomeStage;
  const from = PIPELINE.indexOf(current);
  const to = PIPELINE.indexOf(outcomeStage);
  if (from < 0 || to < 0) return outcomeStage;
  if (to < from) return null;
  return outcomeStage;
}
