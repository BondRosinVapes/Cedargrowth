import { resolveOutcomeStage } from './outcomeStage';

// Account stages, next-action wording and the one-tap Update outcomes. Pure.
// The deal stages on crm_opportunities stay exactly as they are; account
// stages sit alongside them on crm_accounts.account_stage (migration 0150).
// Functional rules only. CedarGrowth wording, no product prices, no talk tracks.

export const ACCOUNT_STAGES = [
  'target',
  'buyer_identified',
  'pitched',
  'sampling',
  'vendor_setup',
  'first_order',
  'active_account',
  'lapsed',
  'not_now',
  'not_a_fit',
] as const;
export type AccountStage = (typeof ACCOUNT_STAGES)[number];

export const ACCOUNT_STAGE_LABEL: Record<AccountStage, string> = {
  target: 'Target',
  buyer_identified: 'Buyer identified',
  pitched: 'Pitched',
  sampling: 'Sampling',
  vendor_setup: 'Vendor setup',
  first_order: 'First order',
  active_account: 'Active account',
  lapsed: 'Lapsed',
  not_now: 'Not now',
  not_a_fit: 'Not a fit',
};

// What to do next, shown beside the stage when the rep has not typed their own.
export const NEXT_ACTION: Record<AccountStage, string> = {
  target: 'Find the buyer and introduce CedarGrowth',
  buyer_identified: 'Book a sit-down with the buyer',
  pitched: 'Follow up on the pitch',
  sampling: 'Get feedback on samples',
  vendor_setup: 'Finish vendor setup',
  first_order: 'Check sell-through and reorder',
  active_account: 'Check stock and reorder',
  lapsed: 'Find out why orders stopped',
  not_now: 'Revisit when the timing is better',
  not_a_fit: 'No action',
};

// Days in a stage before the account shows as stale in Today.
export const STALE_DAYS: Partial<Record<AccountStage, number>> = {
  buyer_identified: 14,
  pitched: 21,
  sampling: 14,
  vendor_setup: 14,
  first_order: 30,
  active_account: 60,
};

export function isAccountStage(value: unknown): value is AccountStage {
  return typeof value === 'string' && (ACCOUNT_STAGES as readonly string[]).includes(value);
}

// Stage names used in the source spreadsheet, mapped onto account stages.
const LEGACY_STAGE: Record<string, AccountStage> = {
  'not contacted': 'target',
  target: 'target',
  contacted: 'buyer_identified',
  'buyer identified': 'buyer_identified',
  pitched: 'pitched',
  sampling: 'sampling',
  'samples left': 'sampling',
  'vendor setup': 'vendor_setup',
  'first order': 'first_order',
  ordered: 'first_order',
  active: 'active_account',
  'active account': 'active_account',
  lapsed: 'lapsed',
  'not now': 'not_now',
  'not right now': 'not_now',
  'not a fit': 'not_a_fit',
};

export function mapLegacyStage(value: unknown): AccountStage | null {
  if (typeof value !== 'string') return null;
  const key = value.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  return LEGACY_STAGE[key] ?? null;
}

export function nextActionFor(stage: AccountStage | null, typed: string | null): string {
  const own = typeof typed === 'string' ? typed.trim() : '';
  if (own) return own;
  return stage ? NEXT_ACTION[stage] : NEXT_ACTION.target;
}

export const UPDATE_CHANNELS = ['visit', 'call', 'text', 'email'] as const;
export type UpdateChannel = (typeof UPDATE_CHANNELS)[number];
export const CHANNEL_LABEL: Record<UpdateChannel, string> = { visit: 'Visit', call: 'Call', text: 'Text', email: 'Email' };

export type UpdateOutcome = {
  key: string;
  label: string;
  stage: AccountStage | null;
  followUpDays: number | null;
  nextStep: string;
};

export const UPDATE_OUTCOMES: readonly UpdateOutcome[] = [
  { key: 'pitched', label: 'Pitched the buyer', stage: 'pitched', followUpDays: 10, nextStep: 'Follow up on the pitch' },
  { key: 'left_samples', label: 'Left samples', stage: 'sampling', followUpDays: 8, nextStep: 'Get feedback on samples' },
  { key: 'buyer_not_in', label: 'Buyer not in', stage: null, followUpDays: 3, nextStep: 'Catch the buyer' },
  { key: 'got_buyer', label: 'Got the buyer', stage: 'buyer_identified', followUpDays: 7, nextStep: 'Book a sit-down with the buyer' },
  { key: 'vendor_setup', label: 'Vendor setup', stage: 'vendor_setup', followUpDays: 5, nextStep: 'Finish vendor setup' },
  { key: 'placed_order', label: 'Placed an order', stage: 'first_order', followUpDays: 21, nextStep: 'Check sell-through and reorder' },
  { key: 'reordered', label: 'Reordered', stage: 'active_account', followUpDays: 30, nextStep: 'Check stock and reorder' },
  { key: 'just_checked_in', label: 'Just checked in', stage: null, followUpDays: 14, nextStep: '' },
  { key: 'not_now', label: 'Not right now', stage: 'not_now', followUpDays: 60, nextStep: 'Revisit' },
  { key: 'not_a_fit', label: 'Not a fit', stage: 'not_a_fit', followUpDays: null, nextStep: '' },
];

export function outcomeByKey(key: unknown): UpdateOutcome | null {
  return UPDATE_OUTCOMES.find((row) => row.key === key) ?? null;
}

export { resolveOutcomeStage };

export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d) + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const t = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === value;
}

export type UpdatePlan = {
  channel: UpdateChannel;
  outcome: string;
  summary: string;
  note: string;
  accountStage: AccountStage | null;
  followUpOn: string | null;
  nextStep: string | null;
};

export type UpdateInput = {
  channel?: unknown;
  outcome?: unknown;
  note?: unknown;
  accountStage?: unknown;
  followUpOn?: unknown;
  nextStep?: unknown;
};

// Turns a one-tap Update into what the database call needs. The rep can
// override the stage, follow-up date and next step; otherwise the outcome's
// defaults apply. currentStage is the store's stage now. The outcome will
// not move that stage backward along the main pipeline. Follow-up value "3"
// is the "use the date field" option; with no date, the outcome default stays.
// Returns a reason string when the input is not usable.
export function planUpdate(input: UpdateInput, today: string, currentStage: AccountStage | null = null): UpdatePlan | { error: string } {
  const channel = (UPDATE_CHANNELS as readonly string[]).includes(String(input.channel)) ? (input.channel as UpdateChannel) : null;
  if (!channel) return { error: 'Pick how you were in touch.' };
  const outcome = outcomeByKey(input.outcome);
  if (!outcome) return { error: 'Pick what happened.' };
  const note = input.note === undefined || input.note === null ? '' : input.note;
  if (typeof note !== 'string' || note.length > 1000) return { error: 'The note is too long.' };

  let explicit: AccountStage | null = null;
  if (input.accountStage !== undefined && input.accountStage !== null && input.accountStage !== '') {
    if (!isAccountStage(input.accountStage)) return { error: 'That stage is not recognized.' };
    explicit = input.accountStage;
  }
  const stage = resolveOutcomeStage(currentStage, outcome.key, outcome.stage, explicit);

  let followUpOn: string | null = outcome.followUpDays === null ? null : addDays(today, outcome.followUpDays);
  const sentFollow = input.followUpOn;
  const dated = sentFollow !== undefined && sentFollow !== null && sentFollow !== '' && sentFollow !== '3';
  if (dated) {
    if (!isIsoDate(sentFollow)) return { error: 'The follow-up date could not be read.' };
    if (sentFollow < today) return { error: 'The follow-up date is in the past.' };
    followUpOn = sentFollow;
  }

  let nextStep: string | null = outcome.nextStep || null;
  if (input.nextStep !== undefined && input.nextStep !== null) {
    if (typeof input.nextStep !== 'string' || input.nextStep.length > 200) return { error: 'The next step is too long.' };
    const typed = input.nextStep.trim();
    if (typed) nextStep = typed;
  }

  const summary = `${CHANNEL_LABEL[channel]}: ${outcome.label}`;
  return { channel, outcome: outcome.key, summary, note: note.trim(), accountStage: stage, followUpOn, nextStep };
}
