// Sales reporting for the Admin portal: the same funnel, aged-deal and
// workload counts as the desk Reports wing, for CedarGrowth only. Admins only
// (kevin@ and ops@ have no desk grant, so the desk wing is closed to them).
// Counts only; invoiced and paid stay "not connected" (Nabis owns them).
// Bond rows and TEST ONLY accounts never count.

import { STAGE_LABELS } from '@/lib/crm/dashboard';
import { OPPORTUNITY_STAGES, buildAging, buildFunnel, buildWorkload } from '@/lib/crm/engine';
import type { CrmStore } from '@/lib/crm/store';
import { denyUnlessAdmin } from '@/lib/portals/adminOnly';
import type { SalesCtx, SalesResult } from '@/lib/sales/handlers';
import { normalizeEmail } from '@/lib/portals/model';

export type ReportsCtx = SalesCtx & { crm: CrmStore };

export async function handleAdminReports(ctx: ReportsCtx): Promise<SalesResult> {
  const denied = denyUnlessAdmin(ctx.enabled, ctx.access);
  if (denied) return denied;
  if (!normalizeEmail(ctx.access.email ?? ctx.identity.email)) return { status: 403, body: { ok: false, reason: 'Your sign-in has no confirmed address.' } };
  const exported = await ctx.crm.exportBrand('cedargrowth').catch(() => ({ state: 'unavailable' as const }));
  if (exported.state !== 'ok') {
    return { status: 503, body: { ok: false, reason: exported.state === 'absent' ? 'CRM storage is not set up.' : 'CRM records could not be read.' } };
  }
  const { accounts, opportunities, tasks, truncated } = exported.value;
  const live = new Set(accounts.filter((a) => a.brand === 'cedargrowth' && a.recordMarker !== 'test').map((a) => a.id));
  const testIds = new Set(accounts.filter((a) => a.recordMarker === 'test').map((a) => a.id));
  const opps = opportunities.filter((o) => o.brand === 'cedargrowth' && live.has(o.accountId));
  const work = tasks.filter((t) => t.brand === 'cedargrowth' && !(t.accountId && testIds.has(t.accountId)));
  const funnel = buildFunnel(opps.map((o) => ({ brand: o.brand, stage: o.stage, expectedCloseOn: o.expectedCloseOn })), 'cedargrowth');
  const aging = buildAging(opps.map((o) => ({ brand: o.brand, stage: o.stage, expectedCloseOn: o.expectedCloseOn })), 'cedargrowth', ctx.today);
  const workload = buildWorkload(work.map((t) => ({ brand: t.brand, ownerActor: t.ownerActor, status: t.status })), 'cedargrowth');
  if (!funnel.ok || !aging.ok || !workload.ok) return { status: 500, body: { ok: false, reason: 'Reports could not be built.' } };
  const forecastByStage = OPPORTUNITY_STAGES.map((stage) => ({
    stage,
    label: STAGE_LABELS[stage],
    count: funnel.stages.find((s) => s.stage === stage)?.count ?? 0,
    forecastCents: opps.filter((o) => o.stage === stage).reduce((sum, o) => sum + (typeof o.forecastCents === 'number' ? o.forecastCents : 0), 0),
  }));
  return {
    status: 200,
    body: {
      ok: true,
      brand: 'cedargrowth',
      funnel: forecastByStage,
      agedOpenOpportunities: aging.aged,
      workload: workload.owners.sort((a, b) => b.openTasks - a.openTasks),
      accounts: live.size,
      invoicedCents: null,
      paidCents: null,
      truncated,
      note: 'CedarGrowth CRM records only. Forecast is the rep\'s estimate, not revenue. Invoiced and paid are not connected (Nabis owns them), so they are not shown as zero.',
    },
  };
}
