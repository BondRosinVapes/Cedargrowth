// Marketing portal, slice M1: target search and home over existing CRM data.
// Pure. No I/O. Rows are built field by field from CedarGrowth accounts and
// the published market ranking. Dollar figures never enter a row: only tier,
// rank numbers, trend and the short "why" line (the same view a rep gets).
// Nothing here writes. CedarGrowth only; Bond rows are dropped.

import { ACCOUNT_STAGE_LABEL, ACCOUNT_STAGES, type AccountStage } from '@/lib/sales/stages';
import { momentum, tierFor, whyLine, type StoreMetrics } from '@/lib/sales/market';
import { normalizeLicense } from '@/lib/sales/seedParsers';
import { normalizeEmail } from '@/lib/portals/model';

export const ACCOUNT_STATUSES = ['prospect', 'active', 'paused', 'closed'] as const;
export type AccountStatusValue = (typeof ACCOUNT_STATUSES)[number];
export const STATUS_LABEL: Record<AccountStatusValue, string> = { prospect: 'Prospect', active: 'Active', paused: 'Paused', closed: 'Closed' };

// A marketing note is an ordinary CRM note whose text starts with this
// marker. It lets the Marketing screens list only their own notes and lets
// Sales see where a note came from.
export const MARKETING_NOTE_PREFIX = 'Marketing: ';

export type TargetAccount = {
  id: string;
  displayName: string;
  city: string | null;
  county: string | null;
  status: AccountStatusValue;
  licenseRef: string | null;
  assignedRep: string | null;
  accountStage: AccountStage | null;
  wave: 1 | 2 | 3 | null;
  priority: 'A' | 'B' | 'C' | 'verify_open' | null;
  lastTouchAt: string | null;
};

export type InContact = 'two_reps' | 'recent_touch' | null;

export type TargetRow = {
  id: string;
  displayName: string;
  city: string | null;
  county: string | null;
  status: AccountStatusValue;
  statusLabel: string;
  license: string | null;
  wave: 1 | 2 | 3 | null;
  priority: TargetAccount['priority'];
  stage: AccountStage | null;
  stageLabel: string;
  assignedRep: string | null;
  inContact: InContact;
  tier: number | null;
  rosinRank: number | null;
  vapeRank: number | null;
  trend: 'rising' | 'steady' | 'falling' | 'unknown' | null;
  why: string;
};

const RECENT_TOUCH_DAYS = 30;
const PRIORITY_ORDER: Record<string, number> = { A: 0, B: 1, C: 2, verify_open: 3 };

export function metricsIndex(metrics: readonly StoreMetrics[]): Map<string, StoreMetrics> {
  const map = new Map<string, StoreMetrics>();
  for (const m of metrics) {
    const key = normalizeLicense(m.license);
    if (key) map.set(key, m);
  }
  return map;
}

function daysSince(iso: string | null, today: string): number | null {
  if (!iso) return null;
  const a = Date.parse(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  const b = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.floor((b - a) / 86_400_000);
}

export function buildTargetRows(
  accounts: readonly TargetAccount[],
  metrics: readonly StoreMetrics[],
  twoRepAccountIds: ReadonlySet<string>,
  today: string,
): TargetRow[] {
  const byLicense = metricsIndex(metrics);
  const marketKnown = metrics.length > 0;
  return accounts.map((a) => {
    const key = normalizeLicense(a.licenseRef);
    const m = key ? byLicense.get(key) ?? null : null;
    const touched = daysSince(a.lastTouchAt, today);
    const inContact: InContact = twoRepAccountIds.has(a.id) ? 'two_reps' : touched !== null && touched >= 0 && touched <= RECENT_TOUCH_DAYS ? 'recent_touch' : null;
    return {
      id: a.id,
      displayName: a.displayName,
      city: a.city,
      county: a.county,
      status: a.status,
      statusLabel: STATUS_LABEL[a.status],
      license: a.licenseRef,
      wave: a.wave,
      priority: a.priority,
      stage: a.accountStage,
      stageLabel: a.accountStage ? ACCOUNT_STAGE_LABEL[a.accountStage] : 'Not set',
      assignedRep: a.assignedRep,
      inContact,
      tier: m ? tierFor(m) : null,
      rosinRank: m?.rosinRank ?? null,
      vapeRank: m?.vapeRank ?? null,
      trend: m ? momentum(m.rosinLast3K, m.rosinPrior3K).trend : marketKnown ? 'unknown' : null,
      why: whyLine(m),
    };
  });
}

// ---------------------------------------------------------------- search
export type TargetQuery = {
  q: string;
  city: string;
  county: string;
  wave: 'all' | '1' | '2' | '3' | 'none';
  priority: 'all' | 'A' | 'B' | 'C' | 'verify_open' | 'none';
  status: 'all' | AccountStatusValue;
  stage: 'all' | AccountStage | 'none';
  rep: string; // 'all' | 'unassigned' | exact lowercase address
  limit: number;
};

export const DEFAULT_TARGET_QUERY: TargetQuery = { q: '', city: '', county: '', wave: 'all', priority: 'all', status: 'all', stage: 'all', rep: 'all', limit: 100 };
export const MAX_RESULTS = 200;

function pick<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

export function parseTargetQuery(params: URLSearchParams): TargetQuery {
  const text = (name: string, max: number) => (params.get(name) ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
  const limitRaw = Number(params.get('limit'));
  const rep = text('rep', 200).toLowerCase();
  return {
    q: text('q', 80),
    city: text('city', 80),
    county: text('county', 80),
    wave: pick(params.get('wave'), ['all', '1', '2', '3', 'none'] as const, 'all'),
    priority: pick(params.get('priority'), ['all', 'A', 'B', 'C', 'verify_open', 'none'] as const, 'all'),
    status: pick(params.get('status'), ['all', ...ACCOUNT_STATUSES] as const, 'all'),
    stage: pick(params.get('stage'), ['all', 'none', ...ACCOUNT_STAGES] as const, 'all'),
    rep: rep === '' || rep === 'all' || rep === 'unassigned' ? rep || 'all' : normalizeEmail(rep) ?? 'all',
    limit: Number.isFinite(limitRaw) && limitRaw >= 1 ? Math.min(Math.floor(limitRaw), MAX_RESULTS) : DEFAULT_TARGET_QUERY.limit,
  };
}

function same(a: string | null, b: string): boolean {
  return (a ?? '').trim().toLowerCase() === b.trim().toLowerCase();
}

export function filterTargets(rows: readonly TargetRow[], query: TargetQuery): TargetRow[] {
  const needle = query.q.toLowerCase();
  const licenseNeedle = normalizeLicense(query.q);
  const out = rows.filter((row) => {
    if (needle) {
      const nameHit = row.displayName.toLowerCase().includes(needle);
      // License first: an exact license match is direct. A partial license
      // typed in full also matches, but name-only text never matches a license.
      const licenseHit = !!licenseNeedle && !!row.license && normalizeLicense(row.license) === licenseNeedle;
      if (!nameHit && !licenseHit) return false;
    }
    if (query.city && !same(row.city, query.city)) return false;
    if (query.county && !same(row.county, query.county)) return false;
    if (query.wave !== 'all' && (query.wave === 'none' ? row.wave !== null : String(row.wave) !== query.wave)) return false;
    if (query.priority !== 'all' && (query.priority === 'none' ? row.priority !== null : row.priority !== query.priority)) return false;
    if (query.status !== 'all' && row.status !== query.status) return false;
    if (query.stage !== 'all' && (query.stage === 'none' ? row.stage !== null : row.stage !== query.stage)) return false;
    if (query.rep === 'unassigned' && row.assignedRep) return false;
    if (query.rep !== 'all' && query.rep !== 'unassigned' && !same(row.assignedRep, query.rep)) return false;
    return true;
  });
  return out.sort(compareTargets);
}

export function compareTargets(a: TargetRow, b: TargetRow): number {
  const pa = a.priority ? PRIORITY_ORDER[a.priority] : 9;
  const pb = b.priority ? PRIORITY_ORDER[b.priority] : 9;
  return pa - pb || (a.tier ?? 9) - (b.tier ?? 9) || a.displayName.localeCompare(b.displayName);
}

export type Facets = { cities: string[]; counties: string[]; reps: string[] };

export function buildFacets(rows: readonly TargetRow[]): Facets {
  const uniq = (values: (string | null)[]) => [...new Set(values.filter((v): v is string => !!v && v.trim().length > 0).map((v) => v.trim()))].sort((x, y) => x.localeCompare(y));
  return { cities: uniq(rows.map((r) => r.city)), counties: uniq(rows.map((r) => r.county)), reps: uniq(rows.map((r) => (r.assignedRep ? r.assignedRep.trim().toLowerCase() : null))) };
}

// ------------------------------------------------------------------ home
export type HomeSummary = {
  total: number;
  withLicense: number;
  unassigned: number;
  byStatus: Record<AccountStatusValue, number>;
  byWave: { w1: number; w2: number; w3: number; none: number };
  byPriority: { A: number; B: number; C: number; verifyOpen: number; none: number };
  // Wave 1 or priority A stores nobody has started on, grouped by town.
  possibleTargets: { total: number; towns: { city: string; count: number }[]; top: { id: string; displayName: string; city: string | null; wave: 1 | 2 | 3 | null; priority: TargetAccount['priority']; assignedRep: string | null }[] };
};

export function buildHome(rows: readonly TargetRow[]): HomeSummary {
  const byStatus: Record<AccountStatusValue, number> = { prospect: 0, active: 0, paused: 0, closed: 0 };
  const byWave = { w1: 0, w2: 0, w3: 0, none: 0 };
  const byPriority = { A: 0, B: 0, C: 0, verifyOpen: 0, none: 0 };
  let withLicense = 0;
  let unassigned = 0;
  const open: TargetRow[] = [];
  for (const row of rows) {
    byStatus[row.status] += 1;
    if (row.wave === 1) byWave.w1 += 1;
    else if (row.wave === 2) byWave.w2 += 1;
    else if (row.wave === 3) byWave.w3 += 1;
    else byWave.none += 1;
    if (row.priority === 'A') byPriority.A += 1;
    else if (row.priority === 'B') byPriority.B += 1;
    else if (row.priority === 'C') byPriority.C += 1;
    else if (row.priority === 'verify_open') byPriority.verifyOpen += 1;
    else byPriority.none += 1;
    if (row.license) withLicense += 1;
    if (!row.assignedRep) unassigned += 1;
    const notStarted = row.stage === null || row.stage === 'target';
    if ((row.wave === 1 || row.priority === 'A') && notStarted && row.status !== 'closed' && row.inContact === null) open.push(row);
  }
  const towns = new Map<string, number>();
  for (const row of open) {
    const city = (row.city ?? '').trim();
    if (city) towns.set(city, (towns.get(city) ?? 0) + 1);
  }
  const townList = [...towns.entries()].map(([city, count]) => ({ city, count })).sort((a, b) => b.count - a.count || a.city.localeCompare(b.city)).slice(0, 8);
  const top = [...open].sort(compareTargets).slice(0, 10).map((row) => ({ id: row.id, displayName: row.displayName, city: row.city, wave: row.wave, priority: row.priority, assignedRep: row.assignedRep }));
  return { total: rows.length, withLicense, unassigned, byStatus, byWave, byPriority, possibleTargets: { total: open.length, towns: townList, top } };
}

// ---------------------------------------------------------- note wording
// Internal rule for Marketing text (Gary): no discount, coupon, giveaway or
// "free" wording, and nothing about samples or promotions. A hit is refused
// with a plain reason and nothing is stored.
const BANNED_WORDING = /\b(discounts?|coupons?|giveaways?|free|promo(?:tion|tions)?\s+codes?|samples?)\b/i;

export function bannedWording(text: string): string | null {
  const hit = BANNED_WORDING.exec(text);
  return hit ? hit[0] : null;
}

export function isMarketingNote(body: string): boolean {
  return body.startsWith(MARKETING_NOTE_PREFIX);
}

export function stripMarketingPrefix(body: string): string {
  return isMarketingNote(body) ? body.slice(MARKETING_NOTE_PREFIX.length) : body;
}
