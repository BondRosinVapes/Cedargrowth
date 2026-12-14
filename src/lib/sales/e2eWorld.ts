// In-memory Sales world for the local end-to-end test only.
// Dead unless NODE_ENV is not production, SALES_E2E_MEMORY=1 and
// SALES_E2E_TOKEN is at least 24 characters. Never set those in a deployment.

import { resolvePortalAccess, type PortalAccess } from '@/lib/portals/access';
import { DEFAULT_PORTAL_CONFIG } from '@/lib/portals/model';
import type { RepIdentity } from '@/lib/portals/ownership';
import type { StoreResult } from '@/lib/crm/store';
import type { StoreMetrics } from './market';
import { MemoryPortalStore, type AccountCorePatch, type PortalStore } from './portalStore';
import type { SalesStore, SalesUpdateCall, SalesUpdateResult } from './store';
import type { AccountStage } from './stages';
import type { PortalAccount } from './today';

export type E2ERole = 'rep' | 'admin' | 'manager' | 'purchasing' | 'marketing';

type WorldAccount = PortalAccount & { street: string | null; county: string | null; postalCode: string | null; latitude: number | null; longitude: number | null; notes: string };

const TOKEN_NAME = 'cg-sales-e2e';

export function e2eEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const token = env.SALES_E2E_TOKEN;
  return env.NODE_ENV !== 'production' && env.SALES_E2E_MEMORY === '1' && typeof token === 'string' && token.length >= 24;
}

function uid(n: number): string {
  return `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

function seed(): { accounts: WorldAccount[]; metrics: StoreMetrics[]; portal: MemoryPortalStore } {
  const accounts: WorldAccount[] = [];
  const metrics: StoreMetrics[] = [];
  for (let n = 1; n <= 30; n += 1) {
    const priority = n <= 8 ? 'A' : n <= 16 ? 'B' : n <= 24 ? 'C' : 'verify_open';
    const stage: AccountStage | null = n === 3 ? 'pitched' : n === 4 ? 'sampling' : n === 5 ? 'active_account' : 'target';
    const county = n % 5 === 0 ? 'Monroe' : 'Erie';
    const city = county === 'Monroe' ? 'Rochester' : 'Buffalo';
    const license = `OCM-E2E-${String(n).padStart(3, '0')}`;
    const mine = n <= 26;
    accounts.push({
      id: uid(n),
      displayName: `Field Store ${String(n).padStart(2, '0')}`,
      city,
      licenseRef: license,
      assignedRep: mine ? 'rep1@cedargrowthco.com' : 'other@cedargrowthco.com',
      accountStage: stage,
      wave: county === 'Erie' ? 1 : 2,
      priority,
      prioritySource: 'manual',
      nextStep: null,
      followUpOn: n === 2 ? '2026-12-01' : null,
      stageChangedAt: null,
      lastTouchAt: n === 3 ? '2026-11-01T00:00:00Z' : null,
      lastTouchBy: null,
      street: `${n} Test Street`,
      county,
      postalCode: '14201',
      latitude: 42.89 + n * 0.01,
      longitude: -78.87 + (n % 7) * 0.01,
      notes: '',
    });
    const rosin = n === 1 ? 42 : n === 6 ? 18 : n === 10 ? 6 : n === 20 ? 1 : 0;
    metrics.push({
      license,
      storeName: `Field Store ${String(n).padStart(2, '0')}`,
      periodEndMonth: '2026-10-01',
      lookbackMonths: 12,
      storesInState: 30,
      totalLookbackK: rosin + 80 + n,
      totalRank: n,
      vapeLookbackK: 20 + n,
      vapeRank: n,
      vapeLastMonthK: 2,
      vapeLast3K: 6,
      vapePrior3K: 5,
      vapeSharePct: null,
      rosinLookbackK: rosin,
      rosinRank: n,
      rosinLastMonthK: rosin > 0 ? 1 : 0,
      rosinLast3K: rosin > 0 ? 4 : 0,
      rosinPrior3K: rosin > 0 ? 2 : 0,
    });
  }
  const portal = new MemoryPortalStore();
  portal.profiles.push({ accountId: uid(1), website: 'https://field-store-01.example', openingPackage: 'focused', buyerName: 'Avery Cole', storePhone: '7165550101', storeEmail: 'avery@field-store-01.example', licenseName: 'Field Store 01 LLC', isChain: false });
  portal.profiles.push({ accountId: uid(9), website: null, openingPackage: null, buyerName: null, storePhone: null, storeEmail: null, licenseName: null, isChain: true });
  portal.contacts.push({ id: uid(200), accountId: uid(1), name: 'Avery Cole', title: 'Buyer', email: 'avery@field-store-01.example', phone: '7165550101', notes: '', isBuyer: true, createdBy: 'rep1@cedargrowthco.com' });
  portal.contacts.push({ id: uid(201), accountId: null, name: 'Unlinked Buyer', title: 'Buyer', email: 'unlinked@example.com', phone: '5550100', notes: '', isBuyer: false, createdBy: 'rep1@cedargrowthco.com' });
  const apply = portal.patchAccount.bind(portal);
  portal.patchAccount = async (accountId: string, patch: AccountCorePatch, actor: string) => {
    const row = accounts.find((item) => item.id === accountId);
    if (row) {
      if (patch.accountStage !== undefined) row.accountStage = (patch.accountStage as AccountStage | null) ?? null;
      if (patch.nextStep !== undefined) row.nextStep = patch.nextStep;
      if (patch.followUpOn !== undefined) row.followUpOn = patch.followUpOn;
      if (patch.notes !== undefined) row.notes = patch.notes ?? '';
      if (patch.city !== undefined) row.city = patch.city;
      if (patch.county !== undefined) row.county = patch.county;
      if (patch.street !== undefined) row.street = patch.street;
      if (patch.postalCode !== undefined) row.postalCode = patch.postalCode;
      if (patch.lastTouchAt !== undefined) row.lastTouchAt = patch.lastTouchAt;
      if (patch.lastTouchBy !== undefined) row.lastTouchBy = patch.lastTouchBy;
    }
    return apply(accountId, patch, actor);
  };
  return { accounts, metrics, portal };
}

let world: ReturnType<typeof seed> | null = null;

function getWorld() {
  if (!world) world = seed();
  return world;
}

export function e2ePortalStore(): PortalStore | null {
  if (!e2eEnabled()) return null;
  return getWorld().portal;
}

export function e2eCreateAccount(): ((input: { displayName: string; city: string | null; county: string | null; street: string | null; postalCode: string | null; assignedRep: string; actor: string; notes: string }) => Promise<StoreResult<{ id: string }>>) | undefined {
  if (!e2eEnabled()) return undefined;
  return async (input) => {
    const { accounts } = getWorld();
    const id = uid(400 + accounts.length);
    accounts.push({
      id,
      displayName: input.displayName,
      city: input.city,
      licenseRef: null,
      assignedRep: input.assignedRep,
      accountStage: 'target',
      wave: null,
      priority: null,
      prioritySource: null,
      nextStep: null,
      followUpOn: null,
      stageChangedAt: null,
      lastTouchAt: null,
      lastTouchBy: null,
      street: input.street,
      county: input.county,
      postalCode: input.postalCode,
      latitude: 42.9,
      longitude: -78.85,
      notes: input.notes,
    });
    return { state: 'ok', value: { id } };
  };
}

export function e2eSalesStore(): SalesStore {
  const { accounts, metrics } = getWorld();
  const impl: Partial<SalesStore> = {
    async listAccounts() {
      return { state: 'ok', value: accounts };
    },
    async latestMetrics() {
      return { state: 'ok', value: metrics };
    },
    async salesUpdate(call: SalesUpdateCall): Promise<StoreResult<SalesUpdateResult>> {
      const row = accounts.find((item) => item.id === call.accountId);
      if (!row) return { state: 'ok', value: { ok: false, reason: 'not_found' } };
      if (call.enforceOwner && (row.assignedRep ?? '').toLowerCase() !== call.actorEmail.toLowerCase()) return { state: 'ok', value: { ok: false, reason: 'not_owner' } };
      if (call.accountStage) row.accountStage = call.accountStage as AccountStage;
      row.followUpOn = call.followUpOn;
      row.nextStep = call.nextStep;
      row.lastTouchAt = new Date().toISOString();
      row.lastTouchBy = call.actorEmail;
      return { state: 'ok', value: { ok: true, taskId: null, crossover: null } };
    },
    async setPriority(accountId, wave, priority) {
      const row = accounts.find((item) => item.id === accountId);
      if (!row) return { state: 'ok', value: false };
      row.wave = wave;
      row.priority = priority as WorldAccount['priority'];
      return { state: 'ok', value: true };
    },
  };
  return new Proxy(impl as SalesStore, {
    get(target, prop) {
      if (prop in target) return (target as unknown as Record<string | symbol, unknown>)[prop];
      return async () => ({ state: 'ok' as const, value: [] });
    },
  });
}

export function e2eSession(cookie: string | undefined, env: Record<string, string | undefined> = process.env): { access: PortalAccess; identity: RepIdentity; signedIn: boolean } | null {
  if (!e2eEnabled(env) || !cookie) return null;
  const token = env.SALES_E2E_TOKEN as string;
  const [secret, role] = cookie.split(':');
  if (secret !== token) return null;
  if (role === 'admin') {
    const access = resolvePortalAccess({ email: 'gary@cedargrowthco.com', emailConfirmed: true, userId: 'u-gary', memberships: [] });
    return { access, identity: { email: access.email, userId: 'u-gary' }, signedIn: true };
  }
  if (role === 'manager') {
    const access = resolvePortalAccess({ email: 'nick@cedargrowthco.com', emailConfirmed: true, userId: 'u-nick', memberships: [] });
    return { access, identity: { email: access.email, userId: 'u-nick' }, signedIn: true };
  }
  if (role === 'purchasing') {
    const access = resolvePortalAccess({ email: 'ben@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
    return { access, identity: { email: access.email, userId: null }, signedIn: true };
  }
  if (role === 'marketing') {
    const access = resolvePortalAccess(
      { email: 'marketing-e2e@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] },
      { ...DEFAULT_PORTAL_CONFIG, marketingEmails: ['marketing-e2e@cedargrowthco.com'] },
    );
    return { access, identity: { email: access.email, userId: null }, signedIn: true };
  }
  if (role === 'rep') {
    const access = resolvePortalAccess({ email: 'rep1@cedargrowthco.com', emailConfirmed: true, userId: 'u-rep', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
    return { access, identity: { email: access.email, userId: 'u-rep', repLabel: 'rep1@cedargrowthco.com' }, signedIn: true };
  }
  return null;
}

export const E2E_COOKIE = TOKEN_NAME;

export function resetE2EWorld(): void {
  world = null;
}
