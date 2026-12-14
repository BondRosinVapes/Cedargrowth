// Sales portal reads and writes. Sales gate first. A salesperson sees only
// their own accounts. The sales manager and admins see every CedarGrowth
// account. Purchasing and marketing are refused by salesGate (403, no rows).

import { memoryHelpCrm, type HelpActivity, type HelpContact, type HelpCrm } from './helpLookup';
import { randomUUID } from 'node:crypto';
import { canSetTargets } from '@/lib/portals/access';
import { parseAccountPhone, parseAccountWebsite } from '@/lib/crm/accountContact';
import { COUNTY_REGION, NY_REGIONS, parseCounty, regionForCounty } from '@/lib/crm/nyRegions';
import { ADMIN_EMAILS, PURCHASING_EMAILS, SALES_MANAGER_EMAILS } from '@/lib/portals/model';
import type { StoreResult } from '@/lib/crm/store';
import { metricsByLicense, me, portalAuthGate, readJson, storeFail, visibleAccounts, writeCheck, isResult, type SalesCtx, type SalesResult } from './handlers';
import { normalizeLicense } from './seedParsers';
import { crossoverRecipients } from './crossover';
import { planUpdate } from './stages';
import { waveForRegion } from './thresholds';
import {
  START_POINTS,
  accountsCsv,
  addDaysIso,
  enrichAccount,
  filterAccounts,
  isAccountStage,
  isOpeningPackage,
  optimizeStops,
  pipelineColumns,
  planStops,
  priorityRows,
  tierCounts,
  todayStats,
  vapeSummary,
  weekDates,
  type FieldProfile,
  type PortalRow,
} from './portalModel';
import type { ContactPatch, FieldActivity, FieldRoute, PortalContact, PortalStore, RouteStop, SampleDrop, SampleLine } from './portalStore';
import type { PortalAccount } from './today';
import type { MarketSeries } from './market';
import { PITCH_PRICE_NOTE, pitchPoints } from './pitch';
import { isOtherPortalRoute } from './routeLabels';
import { PAYMENT_TERMS_LABEL, PLAN_FILE_MAX_BYTES, PLAN_FILE_TYPES, PLAN_MAX_STOPS, matchPlanStores, planFileKind, planFileText, rankPlanStops, type PaymentTerms } from './routePlanFile';
import { EMPTY_COMMERCIAL, applyCommercial, commercialChanged, commercialHistory, discountDisplay, parseCommercialPatch, wholesaleDisplay, type AccountCommercial } from './commercial';

export type PortalCtx = SalesCtx & {
  portal: PortalStore;
  createAccount?: (input: { displayName: string; city: string | null; county: string | null; street: string | null; postalCode: string | null; assignedRep: string; actor: string; notes: string }) => Promise<StoreResult<{ id: string }>>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().replace(/\s+/g, ' ');
  if (!v || v.length > max) return v && v.length > max ? null : null;
  return v;
}

function optionalText(value: unknown, max: number): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  return text(value, max);
}

type Loaded = {
  rows: PortalRow[];
  fieldReady: boolean;
  fieldReason: string | null;
  contacts: PortalContact[];
  drops: SampleDrop[];
  routes: FieldRoute[];
  office: { ownerEmail: string; day: string }[];
  activity: FieldActivity[];
  market: MarketSeries | null;
  storesInState: number | null;
};

async function load(ctx: PortalCtx): Promise<Loaded | SalesResult> {
  const gate = portalAuthGate(ctx);
  if (gate) return gate;
  const [accountsRes, metricsRes, profilesRes, contactsRes, dropsRes, routesRes, officeRes, activityRes, prerollRes, marketRes] = await Promise.all([
    ctx.store.listAccounts(),
    ctx.store.latestMetrics(),
    ctx.portal.listProfiles(),
    ctx.portal.listContacts(),
    ctx.portal.listDrops(),
    ctx.portal.listRoutes(),
    ctx.portal.listOffice(),
    ctx.portal.listActivity(),
    ctx.store.latestPrerolls ? ctx.store.latestPrerolls() : Promise.resolve({ state: 'ok' as const, value: [] }),
    ctx.store.latestMarket ? ctx.store.latestMarket() : Promise.resolve({ state: 'ok' as const, value: null }),
  ]);
  if (accountsRes.state !== 'ok') return storeFail(accountsRes.state);
  const metrics = metricsRes.state === 'ok' ? metricsByLicense(metricsRes.value) : new Map();
  const fieldReady = profilesRes.state === 'ok';
  const profiles = new Map((profilesRes.state === 'ok' ? profilesRes.value : []).map((row) => [row.accountId, row]));
  const mine = visibleAccounts(ctx, accountsRes.value);
  const prerolls = new Map((prerollRes.state === 'ok' ? prerollRes.value : []).map((row) => [normalizeLicense(row.license) ?? '', row]));
  const market = marketRes.state === 'ok' ? marketRes.value : null;
  const rows = mine.map((account) => {
    const key = account.licenseRef ? normalizeLicense(account.licenseRef) ?? '' : '';
    const pre = key ? prerolls.get(key) ?? null : null;
    // A store missing from a published menu snapshot counts as 0 listings.
    const preroll = pre ?? (prerolls.size > 0 ? { license: key, menuWeek: [...prerolls.values()][0].menuWeek, skus: 0, brands: [] } : null);
    return enrichAccount(account, profiles.get(account.id) ?? null, key ? metrics.get(key) ?? null : null, preroll);
  });
  const ids = new Set(rows.map((row) => row.id));
  const scope = rows;
  // Contacts not yet placed on a store: the sales manager and admins see all
  // of them; a salesperson sees only the ones they added themselves.
  const seesUnplaced = canSetTargets(ctx.access);
  const self = me(ctx);
  const contacts = contactsRes.state === 'ok' ? contactsRes.value.filter((row) => (row.accountId === null ? seesUnplaced || row.createdBy === self : ids.has(row.accountId))) : [];
  const drops = dropsRes.state === 'ok' ? dropsRes.value.filter((row) => ids.has(row.accountId)) : [];
  const owner = me(ctx);
  // Routes made in the Marketing or Purchasing portal stay out of Sales.
  const routes = routesRes.state === 'ok' ? routesRes.value.filter((row) => !isOtherPortalRoute(row) && (ctx.access.roles.includes('admin') || ctx.access.roles.includes('sales_manager') || row.ownerEmail === owner)) : [];
  const office = officeRes.state === 'ok' ? officeRes.value.filter((row) => row.ownerEmail === owner || ctx.access.roles.includes('admin') || ctx.access.roles.includes('sales_manager')) : [];
  const activity = activityRes.state === 'ok' ? activityRes.value.filter((row) => row.accountId === null || ids.has(row.accountId)) : [];
  return {
    rows: scope,
    fieldReady,
    fieldReason: fieldReady ? null : 'Sample drops, routes and extra account fields need migration 0157. Account stage, priority and follow-up still save.',
    contacts,
    drops,
    routes,
    office,
    activity,
    market,
    storesInState: (metricsRes.state === 'ok' ? metricsRes.value.find((row) => row.storesInState)?.storesInState : null) ?? null,
  };
}

function isLoad(value: unknown): value is SalesResult {
  return !!value && typeof value === 'object' && 'body' in value && typeof (value as SalesResult).status === 'number';
}

export async function handlePortalRead(ctx: PortalCtx): Promise<SalesResult> {
  const loaded = await load(ctx);
  if (isLoad(loaded)) return loaded;
  // Future contacts: only the sales manager and admins see or restore them.
  const futureRes = canSetTargets(ctx.access) && ctx.portal.listFuture ? await ctx.portal.listFuture() : null;
  const future = futureRes && futureRes.state === 'ok' ? futureRes.value : null;
  const districts = canSetTargets(ctx.access) ? await districtsFor(ctx, loaded.rows) : null;
  const visible = new Set(loaded.rows.map((row) => row.id));
  const commercial = await commercialFor(ctx);
  const paymentTerms = commercial
    ? Object.fromEntries([...commercial].filter(([id, row]) => visible.has(id) && row.paymentTerms).map(([id, row]) => [id, row.paymentTerms]))
    : null;
  const discounts = commercial
    ? Object.fromEntries([...commercial].filter(([id, row]) => visible.has(id) && row.discountPercent !== null).map(([id, row]) => [id, discountDisplay(row.discountPercent)]))
    : null;
  const wholesalePrices = commercial
    ? Object.fromEntries([...commercial].filter(([id, row]) => visible.has(id) && row.wholesalePriceCents !== null).map(([id, row]) => [id, wholesaleDisplay(row.wholesalePriceCents)]))
    : null;
  const stats = todayStats(loaded.rows, ctx.today);
  const todayRoute = loaded.routes.find((row) => row.kind === 'day' && row.routeOn === ctx.today && row.status !== 'cleared' && row.status !== 'deleted') ?? null;
  const past = loaded.routes.filter((row) => row.status === 'finished' || row.routeOn < ctx.today).slice(0, 12);
  const monthDrops = loaded.drops.filter((row) => row.droppedOn.slice(0, 7) === ctx.today.slice(0, 7));
  const units = monthDrops.reduce((sum, row) => sum + row.lines.reduce((inner, line) => inner + line.units, 0), 0);
  const awaiting = loaded.drops.filter((row) => row.followUpOn && row.followUpOn >= ctx.today);
  return {
    status: 200,
    body: {
      ok: true,
      scope: ctx.access.roles.includes('admin') || ctx.access.roles.includes('sales_manager') ? 'all' : 'own',
      canSetPriority: canSetTargets(ctx.access),
      fieldReady: loaded.fieldReady,
      fieldReason: loaded.fieldReason,
      today: ctx.today,
      pitchNote: PITCH_PRICE_NOTE,
      stats,
      rows: loaded.rows,
      pipeline: pipelineColumns(loaded.rows),
      tiers: tierCounts(loaded.rows),
      contacts: loaded.contacts,
      drops: loaded.drops,
      samples: {
        units,
        drops: monthDrops.length,
        awaiting: awaiting.length,
        stores: new Set(monthDrops.map((row) => row.accountId)).size,
        orderingShare: null,
      },
      routes: loaded.routes,
      todayRoute,
      pastRoutes: past,
      officeToday: loaded.office.some((row) => row.ownerEmail === me(ctx) && row.day === ctx.today),
      activity: loaded.activity.slice(0, 30),
      vapeAll: vapeSummary(loaded.rows, null),
      starts: START_POINTS.map((item) => ({ id: item.id, label: item.label })),
      market: loaded.market,
      storesInState: loaded.storesInState,
      future,
      districts,
      paymentTerms,
      discounts,
      wholesalePrices,
      me: me(ctx),
    },
  };
}

async function ownedRow(ctx: PortalCtx, accountId: string): Promise<PortalAccount | SalesResult> {
  const gate = portalAuthGate(ctx);
  if (gate) return gate;
  if (!UUID.test(accountId)) return { status: 400, body: { ok: false, reason: 'Pick an account.' } };
  const accounts = await ctx.store.listAccounts();
  if (accounts.state !== 'ok') return storeFail(accounts.state);
  const row = visibleAccounts(ctx, accounts.value).find((item) => item.id === accountId);
  if (!row) return { status: 404, body: { ok: false, reason: 'That account is not one of yours.' } };
  return row;
}

export async function handlePortalWrite(ctx: PortalCtx): Promise<SalesResult> {
  const gate = portalAuthGate(ctx);
  if (gate) return gate;
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request, 80_000);
  if (isResult(body)) return body;
  const action = typeof body.action === 'string' ? body.action : '';

  if (action === 'quick_update') return quickUpdate(ctx, body);
  if (action === 'save_account') return saveAccount(ctx, body);
  if (action === 'add_store') return addStore(ctx, body);
  if (action === 'add_contact') return addContact(ctx, body);
  if (action === 'edit_contact') return editContact(ctx, body);
  if (action === 'log_activity') return logActivity(ctx, body);
  if (action === 'drop_samples') return dropSamples(ctx, body);
  if (action === 'plan_route') return planRoute(ctx, body);
  if (action === 'optimize_route') return optimizeRoute(ctx, body);
  if (action === 'route_edit') return editRoute(ctx, body);
  if (action === 'reuse_route') return reuseRoute(ctx, body);
  if (action === 'delete_route') return deleteRoute(ctx, body);
  if (action === 'office_day') return officeDay(ctx, body);
  if (action === 'restore_future') return restoreFuture(ctx, body);
  if (action === 'assign_district') return assignDistrict(ctx, body);
  if (action === 'unassign_district') return unassignDistrict(ctx, body);
  return { status: 400, body: { ok: false, reason: 'Unknown action.' } };
}

async function quickUpdate(ctx: PortalCtx, body: Record<string, unknown>): Promise<SalesResult> {
  const accountId = typeof body.accountId === 'string' ? body.accountId : '';
  const owned = await ownedRow(ctx, accountId);
  if (isLoad(owned)) return owned;
  const plan = planUpdate(body, ctx.today, owned.accountStage);
  if ('error' in plan) return { status: 400, body: { ok: false, reason: plan.error } };
  const scopeAll = canSetTargets(ctx.access);
  const saved = await ctx.store.salesUpdate({
    accountId,
    actorId: ctx.identity.userId ?? me(ctx),
    actorEmail: me(ctx),
    enforceOwner: !scopeAll,
    detectCrossover: !scopeAll,
    channel: plan.channel,
    outcome: plan.outcome,
    summary: plan.summary,
    note: plan.note,
    accountStage: plan.accountStage,
    followUpOn: plan.followUpOn,
    nextStep: plan.nextStep,
    recipients: crossoverRecipients(ctx.env),
  });
  if (saved.state !== 'ok') return storeFail(saved.state);
  if (!saved.value.ok) return { status: 404, body: { ok: false, reason: 'That account is not one of yours.' } };
  await ctx.portal.saveActivity({ accountId, kind: plan.channel, summary: plan.summary, note: plan.note, happenedOn: ctx.today, actor: me(ctx) });
  return { status: 200, body: { ok: true, summary: plan.summary, stage: plan.accountStage, followUpOn: plan.followUpOn, nextStep: plan.nextStep, persisted: true } };
}

async function saveAccount(ctx: PortalCtx, body: Record<string, unknown>): Promise<SalesResult> {
  const accountId = typeof body.accountId === 'string' ? body.accountId : '';
  const owned = await ownedRow(ctx, accountId);
  if (isLoad(owned)) return owned;
  const patch: Record<string, unknown> = {};
  if (body.accountStage !== undefined && body.accountStage !== '') {
    if (!isAccountStage(body.accountStage)) return { status: 400, body: { ok: false, reason: 'That stage is not recognized.' } };
    patch.accountStage = body.accountStage;
  }
  if (body.nextStep !== undefined) {
    if (typeof body.nextStep !== 'string' || body.nextStep.length > 200) return { status: 400, body: { ok: false, reason: 'The next step is too long.' } };
    patch.nextStep = body.nextStep.trim() || null;
  }
  if (body.followUpOn !== undefined && body.followUpOn !== '') {
    if (typeof body.followUpOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.followUpOn)) return { status: 400, body: { ok: false, reason: 'The follow-up date could not be read.' } };
    patch.followUpOn = body.followUpOn;
  }
  if (body.followUpOn === '') patch.followUpOn = null;
  if (body.notes !== undefined) {
    if (typeof body.notes !== 'string' || body.notes.length > 4000) return { status: 400, body: { ok: false, reason: 'The note is too long.' } };
    patch.notes = body.notes;
  }
  if (body.openingPackage && body.openingPackage !== '' && !isOpeningPackage(body.openingPackage)) return { status: 400, body: { ok: false, reason: 'That opening package is not recognized.' } };
  const phoneParsed = body.storePhone === undefined ? null : parseAccountPhone(body.storePhone);
  if (phoneParsed && !phoneParsed.ok) return { status: 400, body: { ok: false, reason: 'Phone can use digits, spaces, and + ( ) - . x, up to 32 characters.' } };
  const siteParsed = body.website === undefined ? null : parseAccountWebsite(body.website);
  if (siteParsed && !siteParsed.ok) return { status: 400, body: { ok: false, reason: 'Website must start with http:// or https:// and be at most 500 characters.' } };
  const buyerName = body.buyerName === undefined ? undefined : optionalText(body.buyerName, 160) ?? null;
  const storeEmail = body.storeEmail === undefined ? undefined : optionalText(body.storeEmail, 200) ?? null;
  const licenseName = body.licenseName === undefined ? undefined : optionalText(body.licenseName, 200) ?? null;
  let wave: 1 | 2 | 3 | null | undefined;
  let priority: string | null | undefined;
  let priorityReason: string | null = null;
  if (body.priority !== undefined || body.wave !== undefined) {
    if (!canSetTargets(ctx.access)) priorityReason = 'Only the sales manager or an admin sets wave and priority.';
    else {
      wave = body.wave === null || body.wave === '' || body.wave === undefined ? owned.wave : body.wave as 1 | 2 | 3 | null;
      priority = body.priority === null || body.priority === '' || body.priority === undefined ? owned.priority : body.priority as string | null;
      if (wave !== null && wave !== 1 && wave !== 2 && wave !== 3) return { status: 400, body: { ok: false, reason: 'Wave must be 1, 2 or 3.' } };
      if (priority !== null && priority !== 'A' && priority !== 'B' && priority !== 'C' && priority !== 'verify_open') return { status: 400, body: { ok: false, reason: 'Priority must be A, B, C or verify open.' } };
    }
  }
  let termsReason: string | null = null;
  let pricingReason: string | null = null;
  const commercialSent = body.paymentTerms !== undefined || body.discountPercent !== undefined || body.wholesalePrice !== undefined;
  const parsedCommercial = commercialSent ? parseCommercialPatch(body) : null;
  if (parsedCommercial && !parsedCommercial.ok) return { status: 400, body: { ok: false, reason: parsedCommercial.reason } };
  if (parsedCommercial && parsedCommercial.ok && !canSetTargets(ctx.access)) {
    const current = await currentCommercial(ctx, accountId);
    if (commercialChanged(current, applyCommercial(current, parsedCommercial.patch))) {
      return { status: 403, body: { ok: false, reason: 'Only the sales manager or an admin sets payment terms, discount, and wholesale price.' } };
    }
  }

  const saved = await ctx.portal.patchAccount(accountId, patch, me(ctx));
  if (saved.state !== 'ok') return storeFail(saved.state);
  const profileSent = body.storePhone !== undefined || body.website !== undefined || body.openingPackage !== undefined || body.buyerName !== undefined || body.storeEmail !== undefined || body.licenseName !== undefined || body.isChain !== undefined;
  let profileSaved: StoreResult<boolean> = { state: 'ok', value: false };
  let profileChanged = false;
  if (profileSent) {
    const existingProfiles = await ctx.portal.listProfiles();
    const current = existingProfiles.state === 'ok' ? existingProfiles.value.find((row) => row.accountId === accountId) ?? null : null;
    const profile: FieldProfile = {
      accountId,
      website: siteParsed ? siteParsed.value : current?.website ?? null,
      openingPackage: body.openingPackage === undefined ? current?.openingPackage ?? null : body.openingPackage === '' || body.openingPackage === null ? null : isOpeningPackage(body.openingPackage) ? body.openingPackage : null,
      buyerName: buyerName === undefined ? current?.buyerName ?? null : buyerName,
      storePhone: phoneParsed ? phoneParsed.value : current?.storePhone ?? null,
      storeEmail: storeEmail === undefined ? current?.storeEmail ?? null : storeEmail,
      licenseName: licenseName === undefined ? current?.licenseName ?? null : licenseName,
      isChain: body.isChain === undefined ? current?.isChain ?? false : body.isChain === true,
    };
    profileChanged = !current
      || profile.website !== current.website
      || profile.openingPackage !== current.openingPackage
      || profile.buyerName !== current.buyerName
      || profile.storePhone !== current.storePhone
      || profile.storeEmail !== current.storeEmail
      || profile.licenseName !== current.licenseName
      || profile.isChain !== current.isChain;
    profileSaved = await ctx.portal.saveProfile(profile, me(ctx));
    if (profileSaved.state !== 'ok' && profileSaved.state !== 'absent') return storeFail(profileSaved.state);
  }
  let prioritySaved = false;
  if (wave !== undefined || priority !== undefined) {
    const set = await ctx.store.setPriority(accountId, (wave === undefined ? owned.wave : wave) as 1 | 2 | 3 | null, (priority === undefined ? owned.priority : priority) as string | null, me(ctx));
    if (set.state !== 'ok') return storeFail(set.state);
    prioritySaved = set.value === true;
  }
  let termsSaved = false;
  if (parsedCommercial && parsedCommercial.ok) {
    const current = await currentCommercial(ctx, accountId);
    const next = applyCommercial(current, parsedCommercial.patch);
    if (commercialChanged(current, next)) {
      const actor = me(ctx);
      if (ctx.portal.saveCommercial) {
        const set = await ctx.portal.saveCommercial(accountId, next, actor);
        if (set.state === 'ok' && set.value === 'saved') {
          termsSaved = true;
          for (const summary of commercialHistory(current, next, actor)) {
            await ctx.portal.saveActivity({ accountId, kind: 'note', summary, note: actor, happenedOn: ctx.today, actor });
          }
        } else if (set.state === 'ok' && set.value === 'terms_only') {
          if (current.paymentTerms !== next.paymentTerms) {
            termsSaved = true;
            for (const summary of commercialHistory(current, { ...current, paymentTerms: next.paymentTerms }, actor)) {
              await ctx.portal.saveActivity({ accountId, kind: 'note', summary, note: actor, happenedOn: ctx.today, actor });
            }
          }
          if (current.discountPercent !== next.discountPercent || current.wholesalePriceCents !== next.wholesalePriceCents) {
            pricingReason = 'Discount and wholesale price are not set up yet.';
          }
        } else termsReason = 'Payment terms are not set up yet.';
      } else if (ctx.portal.savePaymentTerms && parsedCommercial.patch.paymentTerms !== undefined) {
        const set = await ctx.portal.savePaymentTerms(accountId, next.paymentTerms, actor);
        if (set.state === 'ok') {
          termsSaved = true;
          for (const summary of commercialHistory(current, { ...current, paymentTerms: next.paymentTerms }, actor)) {
            await ctx.portal.saveActivity({ accountId, kind: 'note', summary, note: actor, happenedOn: ctx.today, actor });
          }
        } else termsReason = 'Payment terms are not set up yet.';
        if (current.discountPercent !== next.discountPercent || current.wholesalePriceCents !== next.wholesalePriceCents) {
          pricingReason = 'Discount and wholesale price are not set up yet.';
        }
      } else termsReason = 'Payment terms are not set up yet.';
    }
  }
  const coreChanged = (patch.accountStage !== undefined && patch.accountStage !== owned.accountStage)
    || (patch.nextStep !== undefined && (patch.nextStep ?? null) !== (owned.nextStep ?? null))
    || (patch.followUpOn !== undefined && patch.followUpOn !== owned.followUpOn)
    || (patch.notes !== undefined && patch.notes !== (owned.notes ?? ''))
    || (prioritySaved && (wave !== owned.wave || priority !== owned.priority))
    || profileChanged
    || termsSaved;
  if (coreChanged) await ctx.portal.saveActivity({ accountId, kind: 'note', summary: 'Account details saved', note: '', happenedOn: ctx.today, actor: me(ctx) });
  return { status: 200, body: { ok: true, persisted: true, prioritySaved, priorityReason, termsSaved, termsReason, pricingReason, profileSaved: profileSaved.state === 'ok' && profileSent } };
}

async function commercialFor(ctx: PortalCtx): Promise<Map<string, AccountCommercial> | null> {
  if (ctx.portal.listCommercial) {
    const listed = await ctx.portal.listCommercial();
    if (listed.state === 'ok') return listed.value;
  }
  if (!ctx.portal.listPaymentTerms) return null;
  const terms = await ctx.portal.listPaymentTerms();
  if (terms.state !== 'ok') return null;
  const out = new Map<string, AccountCommercial>();
  for (const [id, paymentTerms] of terms.value) out.set(id, { ...EMPTY_COMMERCIAL, paymentTerms });
  return out;
}

async function currentCommercial(ctx: PortalCtx, accountId: string): Promise<AccountCommercial> {
  const rows = await commercialFor(ctx);
  return rows?.get(accountId) ?? { ...EMPTY_COMMERCIAL };
}

async function addStore(ctx: PortalCtx, body: Record<string, unknown>): Promise<SalesResult> {
  const displayName = text(body.displayName, 160);
  if (!displayName) return { status: 400, body: { ok: false, reason: 'Enter the store name.' } };
  const city = optionalText(body.city, 80) ?? null;
  const countyParsed = parseCounty(body.county);
  if (!countyParsed.ok) return { status: 400, body: { ok: false, reason: countyParsed.reason } };
  const street = optionalText(body.street, 120) ?? null;
  const postalCode = optionalText(body.postalCode, 10) ?? null;
  if (!ctx.createAccount) return { status: 503, body: { ok: false, reason: 'Adding a store needs CRM storage.' } };
  const actor = me(ctx);
  let assignedRep = actor;
  if (canSetTargets(ctx.access) && typeof body.assignedRep === 'string' && body.assignedRep.trim() !== '') {
    const parsed = parseRepEmail(body.assignedRep);
    if (!parsed.ok) return { status: 400, body: { ok: false, reason: parsed.reason } };
    assignedRep = parsed.email;
  }
  const created = await ctx.createAccount({ displayName, city: city ?? null, county: countyParsed.county, street, postalCode, assignedRep, actor, notes: '' });
  if (created.state !== 'ok') return created.state === 'rejected' ? { status: 400, body: { ok: false, reason: 'The store could not be saved.' } } : storeFail(created.state === 'missing' ? 'unavailable' : created.state);
  if (street || postalCode || countyParsed.county || city) {
    await ctx.portal.patchAccount(created.value.id, { street, postalCode, county: countyParsed.county, city }, me(ctx));
  }
  let prioritySaved = false;
  let priorityReason: string | null = null;
  const waveGuess = countyParsed.county ? waveForCounty(countyParsed.county) : null;
  if (body.priority !== undefined || body.wave !== undefined) {
    if (!canSetTargets(ctx.access)) priorityReason = 'The store was added. Only the sales manager or an admin sets wave and priority.';
    else {
      const wave = body.wave === 1 || body.wave === 2 || body.wave === 3 ? body.wave : waveGuess;
      const priority = body.priority === 'A' || body.priority === 'B' || body.priority === 'C' || body.priority === 'verify_open' ? body.priority : null;
      const set = await ctx.store.setPriority(created.value.id, wave, priority, me(ctx));
      prioritySaved = set.state === 'ok' && set.value === true;
    }
  }
  return { status: 201, body: { ok: true, id: created.value.id, persisted: true, prioritySaved, priorityReason } };
}

function waveForCounty(county: string): 1 | 2 | 3 | null {
  const region = regionForCounty(county);
  const alias: Record<string, string> = {
    'Western New York': 'western ny',
    'Finger Lakes': 'finger lakes',
    'Central New York': 'central ny',
    'Southern Tier': 'southern tier',
    'North Country': 'north country',
    'Mohawk Valley': 'mohawk valley',
    'Capital Region': 'capital region',
    'Mid-Hudson': 'mid-hudson',
    'New York City': 'new york city',
    'Long Island': 'long island',
  };
  return waveForRegion(alias[region] ?? region);
}

async function addContact(ctx: PortalCtx, body: Record<string, unknown>): Promise<SalesResult> {
  const name = text(body.name, 160);
  if (!name) return { status: 400, body: { ok: false, reason: 'Enter the contact name.' } };
  const accountId = body.accountId === null || body.accountId === undefined || body.accountId === '' ? null : String(body.accountId);
  if (accountId) {
    const owned = await ownedRow(ctx, accountId);
    if (isLoad(owned)) return owned;
  }
  const saved = await ctx.portal.saveContact({
    accountId,
    name,
    title: optionalText(body.title, 120) ?? null,
    email: optionalText(body.email, 200) ?? null,
    phone: optionalText(body.phone, 40) ?? null,
    notes: typeof body.notes === 'string' ? body.notes.slice(0, 4000) : '',
    isBuyer: body.isBuyer !== false,
    createdBy: me(ctx),
  });
  if (saved.state !== 'ok') return storeFail(saved.state);
  return { status: 201, body: { ok: true, id: saved.value.id, persisted: true } };
}

// Edits a contact or links it to a store (Nick, Dec 11 2026). Who may edit:
// the sales manager and admins, any contact; a salesperson, contacts on their
// own stores and the unplaced contacts they added. A new store must be one the
// editor can see. The author of the contact is kept.
async function editContact(ctx: PortalCtx, body: Record<string, unknown>): Promise<SalesResult> {
  const id = typeof body.id === 'string' ? body.id : '';
  if (!UUID.test(id)) return { status: 400, body: { ok: false, reason: 'Pick a contact.' } };
  if (!ctx.portal.updateContact) return { status: 503, body: { ok: false, reason: 'Editing contacts is not available yet.' } };
  const listed = await ctx.portal.listContacts();
  if (listed.state !== 'ok') return storeFail(listed.state);
  const found = listed.value.find((row) => row.id === id);
  const notYours = { status: 404, body: { ok: false, reason: 'That contact is not one of yours.' } };
  if (!found) return notYours;
  if (found.accountId === null) {
    if (!canSetTargets(ctx.access) && found.createdBy !== me(ctx)) return notYours;
  } else {
    const owned = await ownedRow(ctx, found.accountId);
    if (isLoad(owned)) return notYours;
  }

  const patch: ContactPatch = {};
  if ('accountId' in body) {
    const next = body.accountId === null || body.accountId === '' ? null : typeof body.accountId === 'string' ? body.accountId : undefined;
    if (next === undefined) return { status: 400, body: { ok: false, reason: 'Pick a store.' } };
    if (next !== null) {
      const owned = await ownedRow(ctx, next);
      if (isLoad(owned)) return owned;
    }
    if (next !== found.accountId) patch.accountId = next;
  }
  if ('name' in body) {
    const name = text(body.name, 160);
    if (!name) return { status: 400, body: { ok: false, reason: 'Enter the contact name.' } };
    patch.name = name;
  }
  const limits: [keyof ContactPatch & ('title' | 'email' | 'phone'), number, string][] = [['title', 120, 'Role'], ['email', 200, 'Email'], ['phone', 40, 'Phone']];
  for (const [key, max, label] of limits) {
    if (!(key in body)) continue;
    const raw = body[key];
    if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) { patch[key] = null; continue; }
    const value = text(raw, max);
    if (!value) return { status: 400, body: { ok: false, reason: `${label} is too long.` } };
    patch[key] = value;
  }
  if (typeof body.notes === 'string') patch.notes = body.notes.slice(0, 4000);
  if (typeof body.isBuyer === 'boolean') patch.isBuyer = body.isBuyer;
  if (Object.keys(patch).length === 0) return { status: 400, body: { ok: false, reason: 'Nothing to change.' } };

  const saved = await ctx.portal.updateContact(id, patch);
  if (saved.state !== 'ok') return storeFail(saved.state);
  if (!saved.value) return notYours;
  if (patch.accountId) {
    await ctx.portal.saveActivity({ accountId: patch.accountId, kind: 'note', summary: `Contact linked: ${saved.value.name}`, note: '', happenedOn: ctx.today, actor: me(ctx) });
  }
  return { status: 200, body: { ok: true, id, linked: patch.accountId !== undefined, persisted: true } };
}

async function logActivity(ctx: PortalCtx, body: Record<string, unknown>): Promise<SalesResult> {
  const accountId = typeof body.accountId === 'string' ? body.accountId : '';
  const owned = await ownedRow(ctx, accountId);
  if (isLoad(owned)) return owned;
  const kind = text(body.kind, 40);
  const summary = text(body.summary, 400);
  if (!kind || !summary) return { status: 400, body: { ok: false, reason: 'Say what happened.' } };
  const happenedOn = typeof body.happenedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.happenedOn) ? body.happenedOn : ctx.today;
  const saved = await ctx.portal.saveActivity({ accountId, kind, summary, note: typeof body.note === 'string' ? body.note.slice(0, 1000) : '', happenedOn, actor: me(ctx) });
  if (saved.state !== 'ok') return storeFail(saved.state);
  if (body.touch === true) await ctx.portal.patchAccount(accountId, { lastTouchAt: new Date().toISOString(), lastTouchBy: me(ctx) }, me(ctx));
  return { status: 201, body: { ok: true, id: saved.value.id, persisted: true } };
}

async function dropSamples(ctx: PortalCtx, body: Record<string, unknown>): Promise<SalesResult> {
  const accountId = typeof body.accountId === 'string' ? body.accountId : '';
  const owned = await ownedRow(ctx, accountId);
  if (isLoad(owned)) return owned;
  const givenTo = text(body.givenTo, 160);
  if (!givenTo) return { status: 400, body: { ok: false, reason: 'Who received the samples?' } };
  const rawLines = Array.isArray(body.lines) ? body.lines : [];
  const parsed: SampleLine[] = [];
  for (const item of rawLines) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const product = text(row.product, 80);
    const units = typeof row.units === 'number' ? row.units : Number(row.units);
    if (!product || !Number.isInteger(units) || units < 0 || units > 500) return { status: 400, body: { ok: false, reason: 'Sample counts are whole numbers from 0 to 500.' } };
    if (units > 0) parsed.push({ product, units });
  }
  if (parsed.length === 0) return { status: 400, body: { ok: false, reason: 'Enter a count for at least one product.' } };
  const droppedOn = typeof body.droppedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.droppedOn) ? body.droppedOn : ctx.today;
  const followUpOn = body.followUp === false ? null : addDaysIso(droppedOn, 8);
  const saved = await ctx.portal.saveDrop({ accountId, droppedOn, givenTo, lines: parsed, notes: typeof body.notes === 'string' ? body.notes.slice(0, 2000) : '', followUpOn, createdBy: me(ctx) });
  if (saved.state !== 'ok') return storeFail(saved.state);
  if (followUpOn) await ctx.portal.patchAccount(accountId, { followUpOn, accountStage: owned.accountStage && owned.accountStage !== 'target' ? undefined : 'sampling' }, me(ctx));
  await ctx.portal.saveActivity({ accountId, kind: 'sample', summary: `Samples left with ${givenTo}`, note: '', happenedOn: droppedOn, actor: me(ctx) });
  return { status: 201, body: { ok: true, id: saved.value.id, followUpOn, persisted: true } };
}

function startPoint(id: string): { lat: number; lng: number; label: string } | null {
  const found = START_POINTS.find((item) => item.id === id);
  return found ? { lat: found.lat, lng: found.lng, label: found.label } : null;
}

async function rowsForPlan(ctx: PortalCtx): Promise<PortalRow[] | SalesResult> {
  const loaded = await load(ctx);
  if (isLoad(loaded)) return loaded;
  return loaded.rows;
}

async function planRoute(ctx: PortalCtx, body: Record<string, unknown>): Promise<SalesResult> {
  const rows = await rowsForPlan(ctx);
  if (isLoad(rows)) return rows;
  const start = startPoint(typeof body.startFrom === 'string' ? body.startFrom : 'buffalo');
  if (!start) return { status: 400, body: { ok: false, reason: 'Pick where the day starts.' } };
  const count = STOP_OK(body.stops) ? body.stops : 8;
  const radius = RADIUS_OK(body.radius) ? body.radius : 40;
  const kind = body.kind === 'week' || body.kind === 'month' ? body.kind : 'day';
  const routeOn = typeof body.routeOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.routeOn) ? body.routeOn : ctx.today;
  const dates = kind === 'day' ? [routeOn] : kind === 'week' ? weekDates(routeOn, [1, 2, 3, 4, 5]) : weekDates(routeOn, [1, 2, 3, 4, 5]).concat(weekDates(addDaysIso(routeOn, 7), [1, 2, 3, 4, 5]), weekDates(addDaysIso(routeOn, 14), [1, 2, 3, 4, 5]), weekDates(addDaysIso(routeOn, 21), [1, 2, 3, 4, 5]));
  const used = new Set<string>();
  const savedIds: string[] = [];
  let message: string | null = null;
  for (const date of dates) {
    const planned = planStops(rows, start, count as number, radius as number, used);
    if ('error' in planned) {
      message = planned.error;
      break;
    }
    for (const stop of planned.stops) used.add(stop.accountId);
    const route: FieldRoute = {
      id: randomUUID(),
      ownerEmail: me(ctx),
      kind,
      routeOn: date,
      label: `${start.label} · ${date}`,
      startFrom: start.label,
      radiusMiles: radius as number,
      returnToStart: body.returnToStart === true,
      miles: planned.miles,
      driveMinutes: planned.driveMinutes,
      status: 'planned',
      stops: planned.stops.map((stop) => ({ accountId: stop.accountId, visited: false, milesFromPrev: stop.milesFromPrev })),
    };
    const saved = await ctx.portal.saveRoute(route);
    if (saved.state !== 'ok') return storeFail(saved.state);
    savedIds.push(saved.value.id);
    if (planned.skippedNoCoordinates > 0) message = `${planned.skippedNoCoordinates} stores have no coordinates and were left off the route.`;
  }
  if (savedIds.length === 0) return { status: 200, body: { ok: true, persisted: false, ids: [], message: message ?? 'No route was planned.' } };
  return { status: 200, body: { ok: true, persisted: true, ids: savedIds, message } };
}

function STOP_OK(value: unknown): value is number {
  return value === 4 || value === 5 || value === 6 || value === 7 || value === 8 || value === 10 || value === 12;
}
function RADIUS_OK(value: unknown): value is number {
  return value === 15 || value === 25 || value === 40 || value === 60 || value === 90;
}

async function findRoute(ctx: PortalCtx, id: string): Promise<FieldRoute | SalesResult> {
  if (!UUID.test(id)) return { status: 400, body: { ok: false, reason: 'Route not found.' } };
  const routes = await ctx.portal.listRoutes();
  if (routes.state !== 'ok') return storeFail(routes.state);
  const route = routes.value.find((row) => row.id === id);
  if (!route) return { status: 404, body: { ok: false, reason: 'Route not found.' } };
  if (route.ownerEmail !== me(ctx) && !canSetTargets(ctx.access)) return { status: 404, body: { ok: false, reason: 'Route not found.' } };
  return route;
}

async function optimizeRoute(ctx: PortalCtx, body: Record<string, unknown>): Promise<SalesResult> {
  const route = await findRoute(ctx, typeof body.routeId === 'string' ? body.routeId : '');
  if (isLoad(route)) return route;
  const rows = await rowsForPlan(ctx);
  if (isLoad(rows)) return rows;
  const start = START_POINTS.find((item) => item.label === route.startFrom) ?? START_POINTS[0];
  const ordered = optimizeStops(rows, start, route.stops.map((stop) => stop.accountId));
  if ('error' in ordered) return { status: 200, body: { ok: true, persisted: false, message: ordered.error } };
  const visited = new Map(route.stops.map((stop) => [stop.accountId, stop.visited]));
  const next: FieldRoute = { ...route, stops: ordered.map((stop) => ({ accountId: stop.accountId, visited: visited.get(stop.accountId) === true, milesFromPrev: stop.milesFromPrev })), miles: Math.round(ordered.reduce((sum, stop) => sum + stop.milesFromPrev, 0) * 10) / 10 };
  const saved = await ctx.portal.saveRoute(next);
  if (saved.state !== 'ok') return storeFail(saved.state);
  return { status: 200, body: { ok: true, persisted: true, id: saved.value.id } };
}

async function editRoute(ctx: PortalCtx, body: Record<string, unknown>): Promise<SalesResult> {
  const route = await findRoute(ctx, typeof body.routeId === 'string' ? body.routeId : '');
  if (isLoad(route)) return route;
  let stops: RouteStop[] = route.stops.map((stop) => ({ ...stop }));
  if (body.op === 'visit' && typeof body.accountId === 'string') {
    stops = stops.map((stop) => (stop.accountId === body.accountId ? { ...stop, visited: body.visited !== false } : stop));
  } else if (body.op === 'remove' && typeof body.accountId === 'string') {
    stops = stops.filter((stop) => stop.accountId !== body.accountId);
  } else if (body.op === 'add' && typeof body.accountId === 'string') {
    const owned = await ownedRow(ctx, body.accountId);
    if (isLoad(owned)) return owned;
    if (!stops.some((stop) => stop.accountId === body.accountId)) stops.push({ accountId: body.accountId, visited: false });
  } else if (body.op === 'move' && typeof body.accountId === 'string' && (body.direction === 'up' || body.direction === 'down')) {
    const index = stops.findIndex((stop) => stop.accountId === body.accountId);
    const next = body.direction === 'up' ? index - 1 : index + 1;
    if (index >= 0 && next >= 0 && next < stops.length) {
      const copy = stops.slice();
      const [item] = copy.splice(index, 1);
      copy.splice(next, 0, item);
      stops = copy;
    }
  } else if (body.op === 'clear') {
    const saved = await ctx.portal.saveRoute({ ...route, status: 'cleared', stops: [] });
    if (saved.state !== 'ok') return storeFail(saved.state);
    return { status: 200, body: { ok: true, persisted: true } };
  } else if (body.op === 'finish') {
    const saved = await ctx.portal.saveRoute({ ...route, status: 'finished' });
    if (saved.state !== 'ok') return storeFail(saved.state);
    return { status: 200, body: { ok: true, persisted: true } };
  } else return { status: 400, body: { ok: false, reason: 'That route edit is not recognized.' } };
  const saved = await ctx.portal.saveRoute({ ...route, stops });
  if (saved.state !== 'ok') return storeFail(saved.state);
  return { status: 200, body: { ok: true, persisted: true, stops: stops.length } };
}

async function reuseRoute(ctx: PortalCtx, body: Record<string, unknown>): Promise<SalesResult> {
  const route = await findRoute(ctx, typeof body.routeId === 'string' ? body.routeId : '');
  if (isLoad(route)) return route;
  const routeOn = typeof body.routeOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.routeOn) ? body.routeOn : ctx.today;
  const copy: FieldRoute = { ...route, id: randomUUID(), routeOn, status: 'planned', kind: 'day', label: `${route.startFrom} · ${routeOn}`, stops: route.stops.map((stop) => ({ ...stop, visited: false })), ownerEmail: me(ctx) };
  const saved = await ctx.portal.saveRoute(copy);
  if (saved.state !== 'ok') return storeFail(saved.state);
  return { status: 201, body: { ok: true, id: saved.value.id, persisted: true } };
}

async function deleteRoute(ctx: PortalCtx, body: Record<string, unknown>): Promise<SalesResult> {
  const route = await findRoute(ctx, typeof body.routeId === 'string' ? body.routeId : '');
  if (isLoad(route)) return route;
  const saved = await ctx.portal.saveRoute({ ...route, status: 'deleted' });
  if (saved.state !== 'ok') return storeFail(saved.state);
  return { status: 200, body: { ok: true, persisted: true } };
}

async function officeDay(ctx: PortalCtx, body: Record<string, unknown>): Promise<SalesResult> {
  const on = body.on !== false;
  const day = typeof body.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.day) ? body.day : ctx.today;
  const saved = await ctx.portal.setOffice(me(ctx), day, on);
  if (saved.state !== 'ok') return storeFail(saved.state);
  return { status: 200, body: { ok: true, persisted: true, office: on, day } };
}

export async function handlePortalExport(ctx: PortalCtx): Promise<{ status: number; csv?: string; body?: Record<string, unknown> }> {
  const loaded = await load(ctx);
  if (isLoad(loaded)) return { status: loaded.status, body: loaded.body };
  const priority = typeof ctx.request.url === 'string' ? new URL(ctx.request.url).searchParams.get('priority') : null;
  const rows = filterAccounts(loaded.rows, { priority: priority || null, sort: 'priority' });
  return { status: 200, csv: accountsCsv(rows) };
}

// CRM Questions reads the same rows the portal page shows: already scoped to
// the signed-in person (own accounts for reps, all for managers and admins),
// closed accounts left out. Read-only. Null when the portal data can't load.
export async function helpCrmFor(ctx: PortalCtx): Promise<HelpCrm | null> {
  const loaded = await load(ctx);
  if (isLoad(loaded)) return null;
  const contactsBy = new Map<string, HelpContact[]>();
  for (const row of loaded.contacts) {
    if (!row.accountId) continue;
    const list = contactsBy.get(row.accountId) ?? [];
    list.push({ id: row.id, name: row.name, title: row.title, phone: row.phone });
    contactsBy.set(row.accountId, list);
  }
  const activityBy = new Map<string, HelpActivity[]>();
  const recent = [...loaded.activity].sort((a, b) => (b.happenedOn || b.createdAt).localeCompare(a.happenedOn || a.createdAt));
  for (const row of recent) {
    if (!row.accountId) continue;
    const list = activityBy.get(row.accountId) ?? [];
    list.push({ id: row.id, kind: row.kind, summary: row.summary, when: row.happenedOn || row.createdAt });
    activityBy.set(row.accountId, list);
  }
  return memoryHelpCrm({
    scope: 'all',
    email: me(ctx),
    accounts: loaded.rows.map((row) => ({
      id: row.id,
      name: row.displayName,
      city: row.city,
      region: row.county,
      status: row.stageLabel || null,
      owner: row.assignedRep,
      lastActivity: row.lastTouchAt,
      phone: row.storePhone,
      website: row.website,
      contacts: contactsBy.get(row.id) ?? [],
      activity: activityBy.get(row.id) ?? [],
    })),
  });
}

export { filterAccounts, priorityRows, pitchPoints };

// Future contacts back to the working list. Sales manager and admins only.
async function restoreFuture(ctx: PortalCtx, body: Record<string, unknown>): Promise<SalesResult> {
  if (!canSetTargets(ctx.access)) return { status: 403, body: { ok: false, reason: 'Only the sales manager or an admin can move Future contacts.' } };
  const accountId = typeof body.accountId === 'string' ? body.accountId : '';
  if (!UUID.test(accountId)) return { status: 400, body: { ok: false, reason: 'Pick a store.' } };
  if (!ctx.portal.restoreFuture) return { status: 503, body: { ok: false, reason: 'Future contacts are not available yet.' } };
  const res = await ctx.portal.restoreFuture(accountId, me(ctx), ctx.today);
  if (res.state !== 'ok') return storeFail(res.state);
  if (!res.value) return { status: 404, body: { ok: false, reason: 'That store is not in Future contacts.' } };
  return { status: 200, body: { ok: true, persisted: true } };
}

// Sales districts (0164). The sales manager and admins give a salesperson a
// region or counties; the open stores there become that rep's accounts, and
// new stores there go to the rep. One rep per county.
type DistrictRep = { email: string; counties: string[]; stores: number };
type Districts = { ready: boolean; reps: DistrictRep[]; openCounties: { county: string; region: string; stores: number }[] };

async function districtsFor(ctx: PortalCtx, rows: readonly PortalRow[]): Promise<Districts> {
  const res = ctx.portal.listTerritories ? await ctx.portal.listTerritories() : null;
  const territories = res && res.state === 'ok' ? res.value : [];
  const storesByRep = new Map<string, number>();
  const storesByCounty = new Map<string, number>();
  for (const row of rows) {
    if (row.assignedRep) storesByRep.set(row.assignedRep, (storesByRep.get(row.assignedRep) ?? 0) + 1);
    if (row.county) storesByCounty.set(row.county, (storesByCounty.get(row.county) ?? 0) + 1);
  }
  const reps = new Map<string, DistrictRep>();
  for (const row of territories) {
    const rep = reps.get(row.repEmail) ?? { email: row.repEmail, counties: [], stores: storesByRep.get(row.repEmail) ?? 0 };
    rep.counties.push(row.county);
    reps.set(row.repEmail, rep);
  }
  const taken = new Set(territories.map((row) => row.county));
  const openCounties = Object.keys(COUNTY_REGION).filter((county) => !taken.has(county) && (storesByCounty.get(county) ?? 0) > 0)
    .map((county) => ({ county, region: COUNTY_REGION[county], stores: storesByCounty.get(county) ?? 0 }))
    .sort((a, b) => NY_REGIONS.indexOf(a.region) - NY_REGIONS.indexOf(b.region) || a.county.localeCompare(b.county));
  return { ready: !!res && res.state === 'ok', reps: [...reps.values()].sort((a, b) => a.email.localeCompare(b.email)), openCounties };
}

const NOT_A_REP = new Set([...ADMIN_EMAILS, ...SALES_MANAGER_EMAILS, ...PURCHASING_EMAILS].map((e) => e.toLowerCase()));

export function parseRepEmail(value: unknown): { ok: true; email: string } | { ok: false; reason: string } {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!/^[^@\s]+@cedargrowthco\.com$/.test(email) || email.length > 320) return { ok: false, reason: 'Use the salesperson\'s cedargrowthco.com email.' };
  if (NOT_A_REP.has(email)) return { ok: false, reason: 'Admins, the sales manager and purchasing are not given districts.' };
  return { ok: true, email };
}

export function districtCounties(body: Record<string, unknown>): { ok: true; counties: string[] } | { ok: false; reason: string } {
  const out = new Set<string>();
  if (body.region !== undefined && body.region !== '') {
    if (typeof body.region !== 'string' || !(NY_REGIONS as readonly string[]).includes(body.region)) return { ok: false, reason: 'That region is not recognized.' };
    for (const [county, region] of Object.entries(COUNTY_REGION)) if (region === body.region) out.add(county);
  }
  if (body.counties !== undefined) {
    if (!Array.isArray(body.counties) || body.counties.length > 62) return { ok: false, reason: 'Pick counties from the list.' };
    for (const item of body.counties) {
      const parsed = parseCounty(item);
      if (!parsed.ok || !parsed.county) return { ok: false, reason: 'County is not a New York county.' };
      out.add(parsed.county);
    }
  }
  if (out.size === 0) return { ok: false, reason: 'Pick a region or at least one county.' };
  return { ok: true, counties: [...out].sort() };
}

async function assignDistrict(ctx: PortalCtx, body: Record<string, unknown>): Promise<SalesResult> {
  if (!canSetTargets(ctx.access)) return { status: 403, body: { ok: false, reason: 'Only the sales manager or an admin can assign districts.' } };
  const rep = parseRepEmail(body.repEmail);
  if (!rep.ok) return { status: 400, body: { ok: false, reason: rep.reason } };
  const counties = districtCounties(body);
  if (!counties.ok) return { status: 400, body: { ok: false, reason: counties.reason } };
  if (!ctx.portal.assignTerritory) return { status: 503, body: { ok: false, reason: 'Districts need migration 0164.' } };
  const res = await ctx.portal.assignTerritory(rep.email, counties.counties, me(ctx));
  if (res.state === 'rejected') return { status: 400, body: { ok: false, reason: 'That district could not be saved.' } };
  if (res.state !== 'ok') return res.state === 'absent' ? { status: 503, body: { ok: false, reason: 'Districts need migration 0164.' } } : storeFail(res.state);
  return { status: 200, body: { ok: true, persisted: true, counties: counties.counties, stores: res.value, message: `${res.value} stores moved to ${rep.email}.` } };
}

async function unassignDistrict(ctx: PortalCtx, body: Record<string, unknown>): Promise<SalesResult> {
  if (!canSetTargets(ctx.access)) return { status: 403, body: { ok: false, reason: 'Only the sales manager or an admin can remove districts.' } };
  const parsed = parseCounty(body.county);
  if (!parsed.ok || !parsed.county) return { status: 400, body: { ok: false, reason: 'County is not a New York county.' } };
  if (!ctx.portal.unassignTerritory) return { status: 503, body: { ok: false, reason: 'Districts need migration 0164.' } };
  const res = await ctx.portal.unassignTerritory(parsed.county, me(ctx));
  if (res.state !== 'ok') return res.state === 'absent' ? { status: 503, body: { ok: false, reason: 'Districts need migration 0164.' } } : storeFail(res.state);
  return { status: 200, body: { ok: true, persisted: true, stores: res.value, message: `${res.value} stores no longer have a rep.` } };
}


// Route from a drafted plan (Gary, Dec 10 2026). Reads the file, finds the
// stores it names among the stores this person may see, orders them best
// payers first then by Hoodie total sales, and saves a planned day route.
// The file itself is not kept.
export async function handleRoutePlanFile(ctx: PortalCtx): Promise<SalesResult> {
  const gate = portalAuthGate(ctx);
  if (gate) return gate;
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request, 4_400_000);
  if (isResult(body)) return body.status === 413 ? { status: 413, body: { ok: false, reason: 'That file is over 3 MB.' } } : body;
  const name = typeof body.name === 'string' ? body.name.split(/[\\/]/).pop()!.slice(0, 200) : '';
  const mime = typeof body.type === 'string' ? body.type.toLowerCase() : null;
  const kind = planFileKind(name, mime);
  if (!kind) return { status: 400, body: { ok: false, reason: `Use a ${PLAN_FILE_TYPES} file. Save an old .doc or .xls as .docx or .xlsx first.` } };
  const raw = typeof body.data === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(body.data) ? Buffer.from(body.data, 'base64') : null;
  if (!raw || raw.length === 0) return { status: 400, body: { ok: false, reason: 'That file is empty or could not be read.' } };
  if (raw.length > PLAN_FILE_MAX_BYTES) return { status: 413, body: { ok: false, reason: 'That file is over 3 MB.' } };
  let text: string;
  try {
    text = await planFileText(kind, raw);
  } catch {
    return { status: 400, body: { ok: false, reason: 'That file could not be read. Try saving it again, or as a PDF.' } };
  }
  const rows = await rowsForPlan(ctx);
  if (isLoad(rows)) return rows;
  const matched = matchPlanStores(text, rows);
  if (matched.stops.length === 0) {
    return { status: 200, body: { ok: true, persisted: false, stops: 0, unmatched: matched.unmatched, ambiguous: matched.ambiguous, message: 'No stores in that file match your stores. Check the names, or add the city or license number.' } };
  }
  const termsRes = ctx.portal.listPaymentTerms ? await ctx.portal.listPaymentTerms() : null;
  const terms = termsRes && termsRes.state === 'ok' ? termsRes.value : new Map<string, PaymentTerms>();
  const ranked = rankPlanStops(matched.stops, terms);
  const kept = ranked.slice(0, PLAN_MAX_STOPS);
  const routeOn = typeof body.routeOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.routeOn) ? body.routeOn : ctx.today;
  const start = startPoint(typeof body.startFrom === 'string' ? body.startFrom : 'buffalo') ?? START_POINTS[0];
  const base = name.replace(/\.[a-z0-9]+$/i, '').trim() || 'Drafted plan';
  const route: FieldRoute = {
    id: randomUUID(),
    ownerEmail: me(ctx),
    kind: 'day',
    routeOn,
    label: `${base} · ${routeOn}`.slice(0, 200),
    startFrom: start.label,
    radiusMiles: 90,
    returnToStart: body.returnToStart === true,
    miles: null,
    driveMinutes: null,
    status: 'planned',
    stops: kept.map((row) => ({ accountId: row.id, visited: false })),
  };
  const saved = await ctx.portal.saveRoute(route);
  if (saved.state !== 'ok') return storeFail(saved.state);
  return {
    status: 201,
    body: {
      ok: true,
      persisted: true,
      id: saved.value.id,
      stops: kept.length,
      leftOff: ranked.length - kept.length,
      order: kept.map((row) => ({ accountId: row.id, name: row.displayName, terms: terms.has(row.id) ? PAYMENT_TERMS_LABEL[terms.get(row.id)!] : null, totalK: row.totalK })),
      unmatched: matched.unmatched,
      ambiguous: matched.ambiguous,
      message: null,
    },
  };
}
