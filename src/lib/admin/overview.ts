// Admin bento dashboard: counts built only from data already in the CRM.
// Accounts, stages, activity, tasks, regions, Wave/priority, reps, alerts, the
// import review queue and Hoodie/Canix connection state. Every panel says when
// its source is missing instead of showing a zero. No figure is invented.
// CedarGrowth only: Bond rows are dropped before anything is counted.

import { NY_REGIONS, REGION_UNKNOWN, regionForCounty } from '@/lib/crm/nyRegions';
import { CANIX_NOT_CONNECTED, OPPORTUNITY_STAGES, type OpportunityStage } from '@/lib/crm/engine';
import type { Account, Activity, CrmStore, Opportunity, Task } from '@/lib/crm/store';
import { MARKET_STATE_UNKNOWN, marketShareLabel, type MarketDataState, type MarketStateReader } from '@/lib/crm/marketState';
import { normalizeEmail } from '@/lib/portals/model';
import { ACCOUNT_STAGES, ACCOUNT_STAGE_LABEL } from '@/lib/sales/stages';
import type { PortalAccount } from '@/lib/sales/today';
import type { CrossoverAlert } from '@/lib/sales/crossover';
import type { ReviewItem, SeedRun } from '@/lib/sales/store';
import { STAGE_LABEL } from '@/lib/sales/desk';
import { denyUnlessAdmin } from '@/lib/portals/adminOnly';
import type { SalesCtx, SalesResult } from '@/lib/sales/handlers';

const BRAND = 'cedargrowth';
const DAY = 86_400_000;

export type Section<T> = { available: true; value: T } | { available: false; reason: string };
const missing = <T,>(reason: string): Section<T> => ({ available: false, reason });
const have = <T,>(value: T): Section<T> => ({ available: true, value });

export type RepRow = {
  rep: string; // email, or "Unassigned"
  accounts: number;
  active: number;
  prospects: number;
  openTasks: number;
  lastTouchAt: string | null;
  target: null; // metric undecided: scaffold only
};

export type Overview = {
  today: string;
  accounts: Section<{ total: number; byStatus: Record<string, number>; byStage: { stage: string; label: string; count: number }[]; noStage: number }>;
  prospects: Section<{ total: number; byWave: { wave: string; count: number }[]; byPriority: { priority: string; count: number }[]; neverTouched: number }>;
  sales: Section<{ deals: { stage: OpportunityStage; label: string; count: number; forecastCents: number }[]; wonLast30: number; activityLast7: number; activityLast30: number; activityTruncated: boolean }>;
  targets: Section<{ metric: null; note: string; reps: RepRow[] }>;
  regions: Section<{ region: string; accounts: number; active: number }[]>;
  tasks: Section<{ open: number; overdue: number; dueToday: number; noDate: number }>;
  alerts: Section<{ queued: number; acknowledged: number }>;
  imports: Section<{ staged: number; published: number; rejected: number; reviewOpen: number }>;
  connections: { hoodie: { state: MarketDataState['state']; label: string }; canix: { connected: false; label: string } };
};

export type OverviewInput = {
  today: string;
  crm: { accounts: Account[]; opportunities: Opportunity[]; tasks: Task[]; activity: Activity[]; truncated: boolean } | null;
  portal: PortalAccount[] | null; // 0150 stage/wave/priority columns
  alerts: CrossoverAlert[] | null;
  seedRuns: SeedRun[] | null;
  review: ReviewItem[] | null;
  market: MarketDataState;
};

function tally<T extends string>(values: readonly T[]): Map<T, number> {
  const map = new Map<T, number>();
  for (const v of values) map.set(v, (map.get(v) ?? 0) + 1);
  return map;
}

const NO_CRM = 'CRM storage could not be read.';
const NO_SALES = 'Sales tables (migration 0150) could not be read.';

export function buildOverview(input: OverviewInput): Overview {
  const todayMs = Date.parse(`${input.today}T00:00:00Z`);
  const crm = input.crm
    ? {
        accounts: input.crm.accounts.filter((a) => a.brand === BRAND && a.recordMarker !== 'test'),
        opportunities: input.crm.opportunities.filter((o) => o.brand === BRAND),
        tasks: input.crm.tasks.filter((t) => t.brand === BRAND),
        activity: input.crm.activity.filter((a) => a.brand === BRAND),
        truncated: input.crm.truncated,
      }
    : null;
  const accountIds = new Set(crm?.accounts.map((a) => a.id) ?? []);
  const portal = input.portal ? input.portal.filter((p) => accountIds.size === 0 || accountIds.has(p.id)) : null;
  const portalById = new Map((portal ?? []).map((p) => [p.id, p]));

  const accounts: Overview['accounts'] = crm
    ? have({
        total: crm.accounts.length,
        byStatus: Object.fromEntries(['active', 'prospect', 'paused', 'closed'].map((s) => [s, crm.accounts.filter((a) => a.status === s).length])),
        byStage: portal
          ? ACCOUNT_STAGES.map((stage) => ({ stage, label: ACCOUNT_STAGE_LABEL[stage], count: portal.filter((p) => p.accountStage === stage).length })).filter((row) => row.count > 0)
          : [],
        noStage: portal ? portal.filter((p) => !p.accountStage).length : crm.accounts.length,
      })
    : missing(NO_CRM);

  const prospectRows = crm ? crm.accounts.filter((a) => a.status === 'prospect') : [];
  const prospects: Overview['prospects'] = !crm
    ? missing(NO_CRM)
    : have({
        total: prospectRows.length,
        byWave: portal ? [...tally(prospectRows.map((a) => { const w = portalById.get(a.id)?.wave; return w ? `Wave ${w}` : 'No wave'; })).entries()].map(([wave, count]) => ({ wave, count })).sort((a, b) => a.wave.localeCompare(b.wave)) : [],
        byPriority: portal ? [...tally(prospectRows.map((a) => { const p = portalById.get(a.id)?.priority; return p ? (p === 'verify_open' ? 'Verify open' : p) : 'No priority'; })).entries()].map(([priority, count]) => ({ priority, count })).sort((a, b) => a.priority.localeCompare(b.priority)) : [],
        neverTouched: portal ? prospectRows.filter((a) => !portalById.get(a.id)?.lastTouchAt).length : 0,
      });

  const sales: Overview['sales'] = !crm
    ? missing(NO_CRM)
    : have({
        deals: OPPORTUNITY_STAGES.map((stage) => {
          const rows = crm.opportunities.filter((o) => o.stage === stage);
          return { stage, label: STAGE_LABEL[stage], count: rows.length, forecastCents: rows.reduce((sum, o) => sum + (o.forecastCents ?? 0), 0) };
        }),
        wonLast30: crm.opportunities.filter((o) => o.stage === 'won' && o.updatedAt && todayMs - Date.parse(o.updatedAt) <= 30 * DAY).length,
        activityLast7: crm.activity.filter((a) => todayMs - Date.parse(a.createdAt) <= 7 * DAY).length,
        activityLast30: crm.activity.filter((a) => todayMs - Date.parse(a.createdAt) <= 30 * DAY).length,
        activityTruncated: crm.truncated,
      });

  let targets: Overview['targets'] = missing(NO_CRM);
  if (crm) {
    const byRep = new Map<string, RepRow>();
    const row = (rep: string) => {
      if (!byRep.has(rep)) byRep.set(rep, { rep, accounts: 0, active: 0, prospects: 0, openTasks: 0, lastTouchAt: null, target: null });
      return byRep.get(rep) as RepRow;
    };
    const repOf = new Map<string, string>();
    for (const a of crm.accounts) {
      const rep = normalizeEmail(a.assignedRep) ?? 'Unassigned';
      repOf.set(a.id, rep);
      const r = row(rep);
      r.accounts += 1;
      if (a.status === 'active') r.active += 1;
      if (a.status === 'prospect') r.prospects += 1;
      const touch = portalById.get(a.id)?.lastTouchAt ?? null;
      if (touch && (!r.lastTouchAt || touch > r.lastTouchAt)) r.lastTouchAt = touch;
    }
    for (const t of crm.tasks) {
      if (t.status !== 'open' || !t.accountId) continue;
      const rep = repOf.get(t.accountId);
      if (rep) row(rep).openTasks += 1;
    }
    targets = have({
      metric: null,
      note: 'Per-rep workload. Targets and attainment are on the Targets tab: an admin picks the metric, Nick or an admin sets each rep\'s target.',
      reps: [...byRep.values()].sort((a, b) => (a.rep === 'Unassigned' ? 1 : b.rep === 'Unassigned' ? -1 : a.rep.localeCompare(b.rep))),
    });
  }

  const regions: Overview['regions'] = !crm
    ? missing(NO_CRM)
    : have(
        [...NY_REGIONS, REGION_UNKNOWN]
          .map((region) => {
            const rows = crm.accounts.filter((a) => regionForCounty(a.county) === region);
            return { region, accounts: rows.length, active: rows.filter((a) => a.status === 'active').length };
          })
          .filter((r) => r.accounts > 0),
      );

  const tasks: Overview['tasks'] = !crm
    ? missing(NO_CRM)
    : (() => {
        const open = crm.tasks.filter((t) => t.status === 'open');
        return have({
          open: open.length,
          overdue: open.filter((t) => t.dueOn && t.dueOn < input.today).length,
          dueToday: open.filter((t) => t.dueOn === input.today).length,
          noDate: open.filter((t) => !t.dueOn).length,
        });
      })();

  const alerts: Overview['alerts'] = input.alerts
    ? have({ queued: input.alerts.filter((a) => a.delivery !== 'acknowledged').length, acknowledged: input.alerts.filter((a) => a.delivery === 'acknowledged').length })
    : missing(NO_SALES);

  const imports: Overview['imports'] = input.seedRuns && input.review
    ? have({
        staged: input.seedRuns.filter((r) => r.status === 'staged').length,
        published: input.seedRuns.filter((r) => r.status === 'published').length,
        rejected: input.seedRuns.filter((r) => r.status === 'rejected').length,
        reviewOpen: input.review.length,
      })
    : missing(NO_SALES);

  return {
    today: input.today,
    accounts,
    prospects,
    sales,
    targets,
    regions,
    tasks,
    alerts,
    imports,
    connections: {
      hoodie: { state: input.market.state, label: marketShareLabel(input.market) },
      canix: { connected: false, label: CANIX_NOT_CONNECTED },
    },
  };
}

export type OverviewCtx = SalesCtx & { crm: CrmStore; marketState?: MarketStateReader };

export async function handleAdminOverview(ctx: OverviewCtx): Promise<SalesResult> {
  const denied = denyUnlessAdmin(ctx.enabled, ctx.access);
  if (denied) return denied;
  if (!normalizeEmail(ctx.access.email ?? ctx.identity.email)) return { status: 403, body: { ok: false, reason: 'Your sign-in has no confirmed address.' } };
  const [exported, portal, alerts, runs, review, market] = await Promise.all([
    ctx.crm.exportBrand(BRAND),
    ctx.store.listAccounts(),
    ctx.store.listAlerts(500),
    ctx.store.listSeedRuns(200),
    ctx.store.reviewOpen(1000),
    ctx.marketState ? ctx.marketState().catch(() => MARKET_STATE_UNKNOWN) : Promise.resolve(MARKET_STATE_UNKNOWN),
  ]);
  const overview = buildOverview({
    today: ctx.today,
    crm: exported.state === 'ok' ? exported.value : null,
    portal: portal.state === 'ok' ? portal.value : null,
    alerts: alerts.state === 'ok' ? alerts.value : null,
    seedRuns: runs.state === 'ok' ? runs.value : null,
    review: review.state === 'ok' ? review.value : null,
    market,
  });
  return { status: 200, body: { ok: true, overview } };
}
