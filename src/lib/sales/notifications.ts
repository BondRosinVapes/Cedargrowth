// B10: in-app opportunity alerts for Gary and Nick (and the other admins who
// open the Admin portal). Built from findOpportunities (unworked high-rosin,
// rising-rosin and vape-gap stores) and the two-reps-on-one-account crossover
// alerts. In-app only: nothing is emailed, texted or sent to Slack, and the
// crm_intel_alerts activated = false rule is not touched.

import { canSetTargets } from '@/lib/portals/access';
import type { CrossoverAlert } from './crossover';
import { findOpportunities, type Opportunity, type StoreMetrics } from './market';
import { isResult, me, readJson, salesGate, storeFail, visibleAccounts, workedLicenses, writeCheck, type SalesResult } from './handlers';
import { normalizeLicense } from './seedParsers';
import { activeCuts } from './cuts';
import type { OpportunityAck } from './signoffStore';
import type { SignoffCtx } from './signoff';

export const NOTIFICATION_DELIVERY = 'In-app only. Nothing is emailed, texted or sent to Slack.';

export type Notification = {
  key: string;
  source: 'opportunity' | 'crossover';
  title: string;
  detail: string;
  since: string | null;
  acknowledged: boolean;
  ackedBy: string | null;
  ackedAt: string | null;
};

const OPP_TITLE: Record<Opportunity['kind'], string> = {
  top_rosin_unworked: 'Top rosin store, nobody in contact',
  rising_rosin: 'Rosin rising, nobody in contact',
  vape_gap: 'Strong vape store with little rosin',
};

const KEY_RE = /^opp:[a-z_]{1,40}:[A-Za-z0-9._-]{1,80}:[0-9A-Za-z-]{1,20}$/;
const CROSS_RE = /^crossover:[0-9a-f-]{36}$/i;

export function opportunityKey(o: Opportunity, period: string | null): string | null {
  const license = normalizeLicense(o.license);
  if (!license) return null;
  const p = (period ?? 'none').replace(/[^0-9A-Za-z-]/g, '').slice(0, 20) || 'none';
  const key = `opp:${o.kind}:${license}:${p}`;
  return KEY_RE.test(key) ? key : null;
}

export function isNotificationKey(key: unknown): key is string {
  return typeof key === 'string' && (KEY_RE.test(key) || CROSS_RE.test(key));
}

// working_rep is the rep doing the touching or trying to contact; other_rep is
// the account's owner or the earlier toucher (see crm_sales_update and
// crm_record_contact_attempt in 0150). The wording must follow that order.
export function crossoverDetail(a: CrossoverAlert): string {
  if (a.reason === 'contact_attempt_on_other_rep_account') return `${a.accountLabel}: ${a.workingRep} tried to contact an account worked by ${a.otherRep}`;
  return `${a.accountLabel}: ${a.workingRep} updated an account ${a.otherRep} touched in the last 30 days`;
}

export function buildNotifications(
  opportunities: readonly Opportunity[],
  period: string | null,
  acks: readonly OpportunityAck[],
  alerts: readonly CrossoverAlert[],
): Notification[] {
  const ackByKey = new Map(acks.map((a) => [a.key, a]));
  const out: Notification[] = [];
  for (const o of opportunities) {
    const key = opportunityKey(o, period);
    if (!key) continue;
    const ack = ackByKey.get(key) ?? null;
    out.push({ key, source: 'opportunity', title: OPP_TITLE[o.kind], detail: `${o.storeName ?? o.license}: ${o.detail}`, since: period, acknowledged: !!ack, ackedBy: ack?.ackedBy ?? null, ackedAt: ack?.ackedAt ?? null });
  }
  for (const a of alerts) {
    const acked = a.delivery === 'acknowledged';
    out.push({
      key: `crossover:${a.id}`,
      source: 'crossover',
      title: 'Two reps on one account',
      detail: crossoverDetail(a),
      since: a.detectedOn,
      acknowledged: acked,
      ackedBy: null,
      ackedAt: null,
    });
  }
  return out.sort((x, y) => Number(x.acknowledged) - Number(y.acknowledged));
}

function managerGate(ctx: SignoffCtx): SalesResult | null {
  const gate = salesGate(ctx);
  if (gate) return gate;
  if (!canSetTargets(ctx.access)) return { status: 404, body: { ok: false, reason: 'Not found' } };
  return null;
}

export async function handleNotifications(ctx: SignoffCtx, method: 'GET' | 'POST'): Promise<SalesResult> {
  const gate = managerGate(ctx);
  if (gate) return gate;
  if (method === 'GET') {
    const [accountsRes, metricsRes, alertsRes] = await Promise.all([ctx.store.listAccounts(), ctx.store.latestMetrics(), ctx.store.listAlerts(200)]);
    if (accountsRes.state !== 'ok') return storeFail(accountsRes.state);
    const metrics: StoreMetrics[] = metricsRes.state === 'ok' ? metricsRes.value : [];
    const period = metrics[0]?.periodEndMonth ?? null;
    const worked = workedLicenses(visibleAccounts(ctx, accountsRes.value));
    const active = await activeCuts(ctx.signoff);
    const opportunities = findOpportunities(metrics, worked, 25, active.market);
    const keys = opportunities.map((o) => opportunityKey(o, period)).filter((k): k is string => !!k);
    const acksRes = await ctx.signoff.opportunityAcks(keys);
    const acks = acksRes.state === 'ok' ? acksRes.value : [];
    const alerts = alertsRes.state === 'ok' ? alertsRes.value : [];
    const items = buildNotifications(opportunities, period, acks, alerts);
    return {
      status: 200,
      body: {
        ok: true,
        items,
        unacknowledged: items.filter((i) => !i.acknowledged).length,
        marketReviewed: metrics.length > 0,
        acksReadable: acksRes.state === 'ok',
        acksNote: acksRes.state === 'absent' ? 'Opportunity acknowledgements arrive with migration 0153; until then they cannot be saved.' : null,
        alertsReadable: alertsRes.state === 'ok',
        delivery: NOTIFICATION_DELIVERY,
      },
    };
  }
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request);
  if (isResult(body)) return body;
  const key = body.key;
  if (!isNotificationKey(key)) return { status: 400, body: { ok: false, reason: 'Alert not found.' } };
  if (key.startsWith('crossover:')) {
    const res = await ctx.store.ackAlert(key.slice('crossover:'.length), me(ctx));
    if (res.state !== 'ok') return storeFail(res.state === 'rejected' || res.state === 'missing' ? 'unavailable' : res.state);
    return { status: res.value ? 200 : 404, body: { ok: res.value } };
  }
  const res = await ctx.signoff.ackOpportunity(key, me(ctx));
  if (res.state === 'absent') return { status: 503, body: { ok: false, configured: false, reason: 'Acknowledging opportunity alerts needs migration 0153, which is not applied yet.', detail: 'schema_absent' } };
  if (res.state !== 'ok') return res.state === 'rejected' ? { status: 400, body: { ok: false, reason: 'Alert not found.' } } : storeFail(res.state);
  return { status: 200, body: { ok: true } };
}
