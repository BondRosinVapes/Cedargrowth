// Pure Sales portal model: filters, pipeline, priority tiers, CSV, route
// planning and vape totals. No network. Figures come from the caller. Missing
// market data stays missing.

import { regionForCounty, NY_REGIONS, type NyRegion } from '@/lib/crm/nyRegions';
import { PRODUCTS } from '@/lib/products';
import { momentum, tierFor, whyLine, type StoreMetrics, type StorePreroll, type Tier } from './market';
import { formatThousands } from './money';
import { ACCOUNT_STAGE_LABEL, ACCOUNT_STAGES, STALE_DAYS, isAccountStage, nextActionFor, type AccountStage } from './stages';
import type { PortalAccount } from './today';

export const PORTAL_TABS = ['today', 'pipeline', 'accounts', 'contacts', 'priority', 'route', 'samples', 'data', 'prerolls', 'future', 'salespeople'] as const;
export type PortalTab = (typeof PORTAL_TABS)[number];

export const OPENING_PACKAGES = [
  { id: 'none', label: 'None yet' },
  { id: 'focused', label: 'Focused introduction' },
  { id: 'assortment', label: 'Assortment test' },
  { id: 'full', label: 'Full-lineup opening' },
] as const;
export type OpeningPackage = (typeof OPENING_PACKAGES)[number]['id'];

export function isOpeningPackage(value: unknown): value is OpeningPackage {
  return OPENING_PACKAGES.some((item) => item.id === value);
}
export function packageLabel(id: string | null): string {
  return OPENING_PACKAGES.find((item) => item.id === id)?.label ?? 'None yet';
}

export const SAMPLE_PRODUCTS = PRODUCTS.map((item) => ({ id: item.slug, label: item.name }));

export const START_POINTS = [
  { id: 'buffalo', label: 'Buffalo', lat: 42.8864, lng: -78.8784 },
  { id: 'rochester', label: 'Rochester', lat: 43.1566, lng: -77.6088 },
  { id: 'syracuse', label: 'Syracuse', lat: 43.0481, lng: -76.1474 },
  { id: 'albany', label: 'Albany', lat: 42.6526, lng: -73.7562 },
  { id: 'binghamton', label: 'Binghamton', lat: 42.0987, lng: -75.918 },
  { id: 'utica', label: 'Utica', lat: 43.1009, lng: -75.2327 },
  { id: 'poughkeepsie', label: 'Poughkeepsie', lat: 41.7004, lng: -73.921 },
  { id: 'new-york-city', label: 'New York City', lat: 40.7128, lng: -74.006 },
] as const;

export const STOP_CHOICES = [4, 5, 6, 7, 8, 10, 12] as const;
export const RADIUS_CHOICES = [15, 25, 40, 60, 90] as const;
export const STOP_MINUTES = 25;
export const PAGE_SIZE = 25;

export type PortalExtras = {
  street?: string | null;
  county?: string | null;
  postalCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  notes?: string | null;
};

export type FieldProfile = {
  accountId: string;
  website: string | null;
  openingPackage: OpeningPackage | null;
  buyerName: string | null;
  storePhone: string | null;
  storeEmail: string | null;
  licenseName: string | null;
  isChain: boolean;
};

export type PortalRow = {
  id: string;
  displayName: string;
  city: string | null;
  county: string | null;
  region: NyRegion | 'Region unknown';
  street: string | null;
  postalCode: string | null;
  latitude: number | null;
  longitude: number | null;
  licenseRef: string | null;
  licenseName: string | null;
  assignedRep: string | null;
  stage: AccountStage | null;
  stageLabel: string;
  nextStep: string;
  followUpOn: string | null;
  wave: 1 | 2 | 3 | null;
  priority: PortalAccount['priority'];
  lastTouchAt: string | null;
  notes: string;
  website: string | null;
  openingPackage: OpeningPackage | null;
  packageLabel: string;
  buyerName: string | null;
  storePhone: string | null;
  storeEmail: string | null;
  isChain: boolean;
  tier: Tier | null;
  why: string;
  rosinK: number | null;
  vapeK: number | null;
  totalK: number | null;
  rosinLastK: number | null;
  vapeLastK: number | null;
  vapeRank: number | null;
  rosinRank: number | null;
  totalRank: number | null;
  storesInState: number | null;
  vapeSharePct: number | null;
  vapeL3: number | null;
  vapeP3: number | null;
  rosinL3: number | null;
  rosinP3: number | null;
  hoodieName: string | null;
  brands: [string, number][];
  preroll: { n: number; br: [string, number][]; week: string } | null;
  trend: string;
  trendPct: number | null;
};

const PRIORITY_ORDER: Record<string, number> = { A: 0, B: 1, C: 2, verify_open: 3 };

export function enrichAccount(account: PortalAccount & PortalExtras, profile: FieldProfile | null, metrics: StoreMetrics | null, preroll: StorePreroll | null = null): PortalRow {
  const trend = metrics ? momentum(metrics.rosinLast3K, metrics.rosinPrior3K) : { trend: 'unknown' as const, pct: null };
  return {
    id: account.id,
    displayName: account.displayName,
    city: account.city,
    county: account.county ?? null,
    region: regionForCounty(account.county),
    street: account.street ?? null,
    postalCode: account.postalCode ?? null,
    latitude: account.latitude ?? null,
    longitude: account.longitude ?? null,
    licenseRef: account.licenseRef,
    licenseName: profile?.licenseName ?? null,
    assignedRep: account.assignedRep,
    stage: account.accountStage,
    stageLabel: account.accountStage ? ACCOUNT_STAGE_LABEL[account.accountStage] : 'Not set',
    nextStep: nextActionFor(account.accountStage, account.nextStep),
    followUpOn: account.followUpOn,
    wave: account.wave,
    priority: account.priority,
    lastTouchAt: account.lastTouchAt,
    notes: account.notes ?? '',
    website: profile?.website ?? null,
    openingPackage: profile?.openingPackage ?? null,
    packageLabel: packageLabel(profile?.openingPackage ?? null),
    buyerName: profile?.buyerName ?? null,
    storePhone: profile?.storePhone ?? null,
    storeEmail: profile?.storeEmail ?? null,
    isChain: profile?.isChain ?? false,
    tier: metrics ? tierFor(metrics) : null,
    why: whyLine(metrics),
    rosinK: metrics?.rosinLookbackK ?? null,
    vapeK: metrics?.vapeLookbackK ?? null,
    totalK: metrics?.totalLookbackK ?? null,
    rosinLastK: metrics?.rosinLastMonthK ?? null,
    vapeLastK: metrics?.vapeLastMonthK ?? null,
    vapeRank: metrics?.vapeRank ?? null,
    rosinRank: metrics?.rosinRank ?? null,
    totalRank: metrics?.totalRank ?? null,
    storesInState: metrics?.storesInState ?? null,
    vapeSharePct: metrics?.vapeSharePct ?? null,
    vapeL3: metrics?.vapeLast3K ?? null,
    vapeP3: metrics?.vapePrior3K ?? null,
    rosinL3: metrics?.rosinLast3K ?? null,
    rosinP3: metrics?.rosinPrior3K ?? null,
    hoodieName: metrics?.storeName ?? null,
    brands: metrics?.topBrands ?? [],
    preroll: preroll ? { n: preroll.skus, br: preroll.brands, week: preroll.menuWeek } : null,
    trend: trend.trend,
    trendPct: trend.pct,
  };
}

export type AccountQuery = {
  q?: string;
  priority?: string | null;
  wave?: number | null;
  region?: string | null;
  stage?: string | null;
  website?: 'has' | 'none' | null;
  sort?: 'priority' | 'rosin' | 'vape' | 'total' | 'name' | 'preroll';
};

export function filterAccounts(rows: readonly PortalRow[], query: AccountQuery): PortalRow[] {
  const q = (query.q ?? '').trim().toLowerCase();
  const filtered = rows.filter((row) => {
    if (query.priority && row.priority !== query.priority) return false;
    if (query.wave && row.wave !== query.wave) return false;
    if (query.region && row.region !== query.region) return false;
    if (query.stage && row.stage !== query.stage) return false;
    if (query.website === 'has' && !row.website) return false;
    if (query.website === 'none' && row.website) return false;
    if (!q) return true;
    const hay = [row.displayName, row.city, row.buyerName, row.licenseRef, row.id].filter(Boolean).join(' ').toLowerCase();
    return hay.includes(q);
  });
  const sort = query.sort ?? 'priority';
  return [...filtered].sort((a, b) => {
    if (sort === 'name') return a.displayName.localeCompare(b.displayName);
    if (sort === 'preroll') return (b.preroll?.n ?? -1) - (a.preroll?.n ?? -1) || a.displayName.localeCompare(b.displayName);
    if (sort === 'rosin') return (b.rosinK ?? -1) - (a.rosinK ?? -1) || a.displayName.localeCompare(b.displayName);
    if (sort === 'vape') return (b.vapeK ?? -1) - (a.vapeK ?? -1) || a.displayName.localeCompare(b.displayName);
    if (sort === 'total') return (b.totalK ?? -1) - (a.totalK ?? -1) || a.displayName.localeCompare(b.displayName);
    return (PRIORITY_ORDER[a.priority ?? ''] ?? 9) - (PRIORITY_ORDER[b.priority ?? ''] ?? 9) || (b.rosinK ?? -1) - (a.rosinK ?? -1) || a.displayName.localeCompare(b.displayName);
  });
}

export function accountsCsv(rows: readonly PortalRow[]): string {
  const header = ['Priority', 'Store', 'City', 'Region', 'Stage', 'Next step', 'Rosin vapes', 'All vapes', 'Follow-up', 'Package', 'Website'];
  const lines = [header.join(',')];
  for (const row of rows) {
    lines.push([
      row.priority === 'verify_open' ? 'Verify open' : row.priority ?? '',
      row.displayName,
      row.city ?? '',
      row.region,
      row.stageLabel,
      row.nextStep,
      formatThousands(row.rosinK),
      formatThousands(row.vapeK),
      row.followUpOn ?? '',
      row.packageLabel,
      row.website ?? '',
    ].map(csvCell).join(','));
  }
  return `${lines.join('\n')}\n`;
}

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function pipelineColumns(rows: readonly PortalRow[]): { stage: AccountStage; label: string; count: number; cards: PortalRow[]; more: number }[] {
  return ACCOUNT_STAGES.map((stage) => {
    // BOND CRM order: priority A, B, C, Verify open, then rosin and vape sales.
    const rank: Record<string, number> = { A: 0, B: 1, C: 2, verify_open: 3 };
    const all = rows
      .filter((row) => (row.stage ?? 'target') === stage)
      .sort((a, b) => (rank[a.priority ?? ''] ?? 4) - (rank[b.priority ?? ''] ?? 4) || (b.rosinK ?? 0) - (a.rosinK ?? 0) || (b.vapeK ?? 0) - (a.vapeK ?? 0));
    const cap = stage === 'target' ? 25 : 200;
    return { stage, label: ACCOUNT_STAGE_LABEL[stage], count: all.length, cards: all.slice(0, cap), more: Math.max(0, all.length - cap) };
  });
}

export type PriorityQuery = { wave?: number | null; region?: string | null; chains?: 'independents' | 'all'; ordering?: 'not_yet' | 'any'; tier?: Tier | null };

export function priorityRows(rows: readonly PortalRow[], query: PriorityQuery): PortalRow[] {
  return filterAccounts(rows, { wave: query.wave, region: query.region, sort: 'rosin' }).filter((row) => {
    if (query.chains === 'independents' && row.isChain) return false;
    if (query.ordering === 'not_yet' && row.stage && row.stage !== 'target') return false;
    if (query.tier && row.tier !== query.tier) return false;
    if (query.tier && row.tier === null) return false;
    return row.tier !== null && row.tier <= 4;
  });
}

export function tierCounts(rows: readonly PortalRow[]): Record<1 | 2 | 3 | 4, { count: number; rosinK: number }> {
  const out = { 1: { count: 0, rosinK: 0 }, 2: { count: 0, rosinK: 0 }, 3: { count: 0, rosinK: 0 }, 4: { count: 0, rosinK: 0 } };
  for (const row of rows) {
    if (row.tier === 1 || row.tier === 2 || row.tier === 3 || row.tier === 4) {
      out[row.tier].count += 1;
      out[row.tier].rosinK += row.rosinK ?? 0;
    }
  }
  return out;
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(fromIso.length === 10 ? `${fromIso}T00:00:00Z` : fromIso);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.floor((b - a) / 86_400_000);
}

export function todayStats(rows: readonly PortalRow[], today: string) {
  let followUps = 0;
  let stale = 0;
  let aUntouched = 0;
  let ordering = 0;
  const attention: PortalRow[] = [];
  const targets: PortalRow[] = [];
  for (const row of rows) {
    if (row.stage === 'not_a_fit') continue;
    if (row.stage === 'first_order' || row.stage === 'active_account') ordering += 1;
    if (row.followUpOn && row.followUpOn <= today) {
      followUps += 1;
      attention.push(row);
      continue;
    }
    const limit = row.stage ? STALE_DAYS[row.stage] : undefined;
    if (row.stage && limit !== undefined && row.lastTouchAt && !row.followUpOn && daysBetween(row.lastTouchAt, today) >= limit) {
      stale += 1;
      attention.push(row);
      continue;
    }
    if ((row.stage === null || row.stage === 'target') && !row.lastTouchAt && row.priority === 'A') {
      aUntouched += 1;
      targets.push(row);
    }
  }
  targets.sort((a, b) => (b.rosinK ?? -1) - (a.rosinK ?? -1) || a.displayName.localeCompare(b.displayName));
  return { followUps, stale, aUntouched, ordering, attention: attention.slice(0, 12), targets: targets.slice(0, 8) };
}

export function vapeSummary(rows: readonly PortalRow[], region: string | null) {
  const pool = region && region !== 'all' ? rows.filter((row) => row.region === region) : rows;
  const withSales = pool.filter((row) => row.rosinK !== null || row.vapeK !== null);
  const rosinK = withSales.reduce((sum, row) => sum + (row.rosinK ?? 0), 0);
  const vapeK = withSales.reduce((sum, row) => sum + (row.vapeK ?? 0), 0);
  const lastK = withSales.reduce((sum, row) => sum + (row.rosinLastK ?? 0), 0);
  const cities = new Map<string, { city: string; stores: number; selling: number; rosinK: number; vapeK: number }>();
  for (const row of pool) {
    const city = row.city ?? 'City not on file';
    const entry = cities.get(city) ?? { city, stores: 0, selling: 0, rosinK: 0, vapeK: 0 };
    entry.stores += 1;
    if ((row.rosinK ?? 0) > 0) entry.selling += 1;
    entry.rosinK += row.rosinK ?? 0;
    entry.vapeK += row.vapeK ?? 0;
    cities.set(city, entry);
  }
  const rising = withSales.filter((row) => row.trend === 'rising').sort((a, b) => (b.trendPct ?? 0) - (a.trendPct ?? 0)).slice(0, 8);
  const heavy = withSales
    .filter((row) => (row.vapeK ?? 0) > 0)
    .map((row) => ({ ...row, share: (row.vapeK ?? 0) / ((row.totalK ?? row.vapeK) || 1) }))
    .sort((a, b) => b.share - a.share)
    .slice(0, 12);
  const aStores = pool.filter((row) => row.priority === 'A');
  return {
    region: region && region !== 'all' ? region : 'All of New York',
    matched: withSales.length,
    stores: pool.length,
    rosinK,
    vapeK,
    lastK,
    share: vapeK > 0 ? rosinK / vapeK : null,
    top: [...withSales].sort((a, b) => (b.rosinK ?? -1) - (a.rosinK ?? -1)).slice(0, 15),
    littleRosin: withSales.filter((row) => (row.vapeK ?? 0) >= 100 && (row.rosinK ?? 0) < 16).slice(0, 8),
    rising,
    heavy,
    cities: [...cities.values()].sort((a, b) => b.rosinK - a.rosinK),
    launch: {
      a: aStores.length,
      contacted: aStores.filter((row) => !!row.lastTouchAt || (row.stage && row.stage !== 'target')).length,
      withBuyer: aStores.filter((row) => !!row.buyerName || !!row.storePhone || !!row.storeEmail).length,
      ordered: aStores.filter((row) => row.stage === 'first_order' || row.stage === 'active_account').length,
    },
    gaps: [
      'Supplier brand share is not in the published store file, so there is no brand table.',
      'A month by month series is not in the published store file. Totals are the lookback window on the latest reviewed file.',
    ],
  };
}

export function regionChoices(): string[] {
  return ['All of New York', ...NY_REGIONS, 'Region unknown'];
}

function haversine(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = 3958.8;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(s)));
}

export type PlannedStop = { accountId: string; milesFromPrev: number };

export function planStops(rows: readonly PortalRow[], start: { lat: number; lng: number }, count: number, radius: number, exclude: ReadonlySet<string> = new Set()): { stops: PlannedStop[]; miles: number; driveMinutes: number; skippedNoCoordinates: number } | { error: string } {
  const pool = rows.filter((row) => !exclude.has(row.id) && row.stage !== 'not_a_fit' && row.stage !== 'not_now');
  const located = pool.filter((row) => row.latitude !== null && row.longitude !== null);
  const skippedNoCoordinates = pool.length - located.length;
  if (located.length === 0) return { error: 'No stores in view have coordinates, so a route cannot be planned. Geocode is not guessed.' };
  let cursor = start;
  const picked: PlannedStop[] = [];
  const left = [...located];
  while (picked.length < count && left.length > 0) {
    let best = 0;
    let bestMiles = Infinity;
    for (let i = 0; i < left.length; i += 1) {
      const miles = haversine(cursor.lat, cursor.lng, left[i].latitude as number, left[i].longitude as number);
      const priority = PRIORITY_ORDER[left[i].priority ?? ''] ?? 9;
      const score = miles + priority * 0.01;
      if (score < bestMiles) {
        bestMiles = score;
        best = i;
      }
    }
    const miles = haversine(cursor.lat, cursor.lng, left[best].latitude as number, left[best].longitude as number);
    if (picked.length === 0 && miles > radius) break;
    if (picked.length > 0 && miles > radius) break;
    const row = left.splice(best, 1)[0];
    picked.push({ accountId: row.id, milesFromPrev: Math.round(miles * 10) / 10 });
    cursor = { lat: row.latitude as number, lng: row.longitude as number };
  }
  if (picked.length === 0) return { error: `No store with coordinates is within ${radius} miles of the start.` };
  const miles = Math.round(picked.reduce((sum, stop) => sum + stop.milesFromPrev, 0) * 10) / 10;
  const driveMinutes = Math.round((miles / 35) * 60);
  return { stops: picked, miles, driveMinutes, skippedNoCoordinates };
}

export function optimizeStops(rows: readonly PortalRow[], start: { lat: number; lng: number }, ids: readonly string[]): PlannedStop[] | { error: string } {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const located = ids.map((id) => byId.get(id)).filter((row): row is PortalRow => !!row && row.latitude !== null && row.longitude !== null);
  if (located.length === 0) return { error: 'These stops have no coordinates to reorder.' };
  const planned = planStops(located, start, located.length, 500);
  if ('error' in planned) return planned;
  return planned.stops;
}

export function mapsLinks(startLabel: string, stops: { label: string; address: string }[]): { part: number; href: string }[] {
  const points = [startLabel, ...stops.map((stop) => stop.address || stop.label)].filter(Boolean);
  const chunks: string[][] = [];
  for (let i = 0; i < points.length; i += 10) chunks.push(points.slice(i, i + 10));
  return chunks.map((chunk, index) => {
    const origin = encodeURIComponent(chunk[0]);
    const destination = encodeURIComponent(chunk[chunk.length - 1]);
    const waypoints = chunk.slice(1, -1).map(encodeURIComponent).join('|');
    const href = `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}${waypoints ? `&waypoints=${waypoints}` : ''}`;
    return { part: index + 1, href };
  });
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * 86_400_000).toISOString().slice(0, 10);
}

export function weekDates(start: string, days: readonly number[]): string[] {
  const [y, m, d] = start.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const out: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const cursor = new Date(date.getTime() + i * 86_400_000);
    const dow = cursor.getUTCDay();
    if (days.includes(dow)) out.push(cursor.toISOString().slice(0, 10));
  }
  return out;
}

export { ACCOUNT_STAGES, isAccountStage };
