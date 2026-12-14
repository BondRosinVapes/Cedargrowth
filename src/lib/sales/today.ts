// The Today queue for a rep (or every rep, for an admin). Pure.
// Three kinds of item, in this order: follow-ups due, accounts gone quiet in a
// stage, and priority targets nobody has contacted yet.

import { nyDay } from './nyDate';
import { ACCOUNT_STAGE_LABEL, STALE_DAYS, nextActionFor, type AccountStage } from './stages';

export type PortalAccount = {
  id: string;
  displayName: string;
  city: string | null;
  licenseRef: string | null;
  assignedRep: string | null;
  accountStage: AccountStage | null;
  wave: 1 | 2 | 3 | null;
  priority: 'A' | 'B' | 'C' | 'verify_open' | null;
  prioritySource: string | null;
  nextStep: string | null;
  followUpOn: string | null;
  stageChangedAt: string | null;
  lastTouchAt: string | null;
  lastTouchBy: string | null;
  street?: string | null;
  county?: string | null;
  postalCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  notes?: string | null;
};

export type TodayReason = 'follow_up_due' | 'stale' | 'priority_target';

export type TodayItem = {
  accountId: string;
  displayName: string;
  city: string | null;
  reason: TodayReason;
  detail: string;
  nextAction: string;
  overdueDays: number;
  priority: PortalAccount['priority'];
};

const PRIORITY_ORDER: Record<string, number> = { A: 0, B: 1, C: 2, verify_open: 3 };

function daysBetween(fromIso: string, toIso: string): number {
  const from = nyDay(fromIso);
  const to = nyDay(toIso);
  if (!from || !to) return 0;
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.floor((b - a) / 86_400_000);
}

export function buildToday(accounts: readonly PortalAccount[], today: string, limit = 40): TodayItem[] {
  const due: TodayItem[] = [];
  const stale: TodayItem[] = [];
  const targets: TodayItem[] = [];
  for (const account of accounts) {
    const stage = account.accountStage;
    if (stage === 'not_a_fit') continue;
    const nextAction = nextActionFor(stage, account.nextStep);
    if (account.followUpOn && account.followUpOn <= today) {
      const overdue = daysBetween(account.followUpOn, today);
      due.push({
        accountId: account.id,
        displayName: account.displayName,
        city: account.city,
        reason: 'follow_up_due',
        detail: overdue === 0 ? 'Follow-up due today' : `Follow-up ${overdue} day${overdue === 1 ? '' : 's'} overdue`,
        nextAction,
        overdueDays: overdue,
        priority: account.priority,
      });
      continue;
    }
    const limitDays = stage ? STALE_DAYS[stage] : undefined;
    const since = account.lastTouchAt ?? account.stageChangedAt;
    if (stage && limitDays !== undefined && since && !account.followUpOn) {
      const quiet = daysBetween(since, today);
      if (quiet >= limitDays) {
        stale.push({
          accountId: account.id,
          displayName: account.displayName,
          city: account.city,
          reason: 'stale',
          detail: `${ACCOUNT_STAGE_LABEL[stage]} with no touch for ${quiet} days`,
          nextAction,
          overdueDays: quiet - limitDays,
          priority: account.priority,
        });
        continue;
      }
    }
    if ((stage === null || stage === 'target') && !account.lastTouchAt && (account.priority === 'A' || account.priority === 'B')) {
      targets.push({
        accountId: account.id,
        displayName: account.displayName,
        city: account.city,
        reason: 'priority_target',
        detail: `Priority ${account.priority} target, not contacted yet`,
        nextAction,
        overdueDays: 0,
        priority: account.priority,
      });
    }
  }
  const byPriority = (a: TodayItem, b: TodayItem) =>
    (PRIORITY_ORDER[a.priority ?? ''] ?? 9) - (PRIORITY_ORDER[b.priority ?? ''] ?? 9) || a.displayName.localeCompare(b.displayName);
  due.sort((a, b) => b.overdueDays - a.overdueDays || byPriority(a, b));
  stale.sort((a, b) => b.overdueDays - a.overdueDays || byPriority(a, b));
  targets.sort(byPriority);
  return [...due, ...stale, ...targets].slice(0, limit);
}
