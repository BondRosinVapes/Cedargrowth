// Field check-ins count as touches, and dates are compared in New York.

import { handleVisit } from '../src/lib/crm/handlers.ts';
import type { CrmStore } from '../src/lib/crm/store.ts';
import { planFieldTouch } from '../src/lib/crm/fieldTouch.ts';
import { actualFor } from '../src/lib/sales/targetMetrics.ts';
import { nyDay, nyToday } from '../src/lib/sales/nyDate.ts';
import { addDays } from '../src/lib/sales/stages.ts';
import { buildToday, type PortalAccount } from '../src/lib/sales/today.ts';
import type { Activity } from '../src/lib/crm/store.ts';

let failed = 0;
function check(ok: boolean, message: string) {
  if (!ok) {
    failed += 1;
    process.stderr.write(`FAIL: ${message}\n`);
  } else {
    process.stdout.write(`ok: ${message}\n`);
  }
}

check(nyDay('2026-12-14') === '2026-12-14', 'a date-only value stays a calendar day');
check(nyDay('2026-12-15T03:00:00.000Z') === '2026-12-14', '3am UTC is still the previous evening in New York');
check(/^\d{4}-\d{2}-\d{2}$/.test(nyToday(new Date('2026-12-15T03:00:00.000Z'))) && nyToday(new Date('2026-12-15T03:00:00.000Z')) === '2026-12-14', 'nyToday uses America/New_York');

const evening = actualFor('activities', 'rep1@cedargrowthco.com', { start: '2026-12-01', end: '2027-01-01' }, {
  accounts: [],
  opportunities: [],
  activity: [{ id: '1', publicId: 'p', brand: 'cedargrowth', accountId: null, kind: 'note', summary: 'x', actor: 'rep1@cedargrowthco.com', createdAt: '2026-12-01T03:30:00.000Z' } satisfies Activity],
  samples: [],
});
check(evening === 0, 'a timestamp that is still November in New York is outside December');
const morning = actualFor('activities', 'rep1@cedargrowthco.com', { start: '2026-12-01', end: '2027-01-01' }, {
  accounts: [],
  opportunities: [],
  activity: [{ id: '1', publicId: 'p', brand: 'cedargrowth', accountId: null, kind: 'note', summary: 'x', actor: 'rep1@cedargrowthco.com', createdAt: '2026-12-01T06:00:00.000Z' } satisfies Activity],
  samples: [],
});
check(morning === 1, 'a timestamp that is December in New York counts in December');

const quiet: PortalAccount = {
  id: '11111111-1111-4111-8111-111111111111',
  displayName: 'Late Touch',
  city: null,
  licenseRef: null,
  assignedRep: 'rep1@cedargrowthco.com',
  accountStage: 'pitched',
  wave: null,
  priority: 'A',
  prioritySource: null,
  nextStep: null,
  followUpOn: null,
  stageChangedAt: null,
  lastTouchAt: '2026-11-24T03:00:00.000Z',
  lastTouchBy: 'rep1@cedargrowthco.com',
};
const todayItems = buildToday([quiet], '2026-12-15');
check(todayItems.some((item) => item.accountId === quiet.id && item.reason === 'stale'), 'Today counts quiet days from the New York date of the last touch');

const order = planFieldTouch('order_taken', 'lapsed', '2026-12-14');
check(order?.accountStage === 'active_account' && order.followUpOn === addDays('2026-12-14', 21), 'an order on a lapsed store becomes an active account and sets the order follow-up');
const pitch = planFieldTouch('left_info', 'active_account', '2026-12-14');
check(pitch?.accountStage === null && pitch.followUpOn === addDays('2026-12-14', 10), 'leaving info does not move an active account backward, and still sets a follow-up');
const met = planFieldTouch('met_buyer', 'target', '2026-12-14');
check(met?.accountStage === 'buyer_identified' && met.followUpOn === addDays('2026-12-14', 7), 'meeting the buyer advances a target store');

const ACCOUNT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const touches: { actor: string; stage: string | null; followUpOn: string | null }[] = [];
const store = {
  async readSalesStage() {
    return { state: 'ok' as const, value: { accountStage: 'lapsed' as const } };
  },
  async checkIn() {
    return { state: 'ok' as const, value: { id: 'visit-1', accountId: ACCOUNT, outcome: 'order_taken' } };
  },
  async applyFieldTouch(_brand: string, actor: string, input: { accountStage: string | null; followUpOn: string | null }) {
    touches.push({ actor, stage: input.accountStage, followUpOn: input.followUpOn });
    return { state: 'ok' as const, value: true };
  },
} as unknown as CrmStore;

const res = await handleVisit({
  actorId: 'user-1',
  actorEmail: 'rep1@cedargrowthco.com',
  grants: [{ brand: 'cedargrowth', role: 'owner' }],
  request: new Request('https://www.cedargrowthco.com/api/admin/crm/visits', {
    method: 'POST',
    headers: { origin: 'https://www.cedargrowthco.com', 'x-cedargrowth-crm': '1', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
    body: JSON.stringify({ brand: 'cedargrowth', accountId: ACCOUNT, outcome: 'order_taken', notes: 'They ordered' }),
  }),
  store,
}, 'POST');
check(res.status === 201 && touches.length === 1 && touches[0].actor === 'rep1@cedargrowthco.com' && touches[0].stage === 'active_account' && touches[0].followUpOn === addDays(nyToday(), 21), 'a field check-in records the rep, the stage, and the follow-up');

if (failed > 0) {
  process.stderr.write(`${failed} failed\n`);
  process.exit(1);
}
process.stdout.write('field dates selftest passed\n');
