// Parsers for the six source files. Pure. Each turns a file into the rows the
// staging call (crm_seed_stage, migration 0150) expects, and nothing more.
//
// What is stripped and never staged:
// - market figures inside the target list (why, vape*, rosin*, ranks): they are
//   store-level sales data and go through the store-sales path and its
//   provenance gate instead;
// - buyer names, emails and phones from the target list (contacts come only
//   from the contacts file, which goes through review);
// - any Bond product, price, SKU or talk-track field, and any brand label that
//   mentions Bond;
// - the prototype HTML is not parsed at all.

import { isAccountStage, mapLegacyStage, type AccountStage } from './stages';
import { waveForRegion } from './thresholds';

export const SEED_KINDS = ['target_list', 'name_map', 'contacts', 'activity_seed', 'store_sales'] as const;
export type SeedKind = (typeof SEED_KINDS)[number];

export const SEED_KIND_LABEL: Record<SeedKind, string> = {
  target_list: 'Target list',
  name_map: 'Store name to license map',
  contacts: 'Contacts',
  activity_seed: 'Activity seed',
  store_sales: 'Store-level sales (Hoodie)',
};

export const SEED_MAX_ROWS = 5000;

export function isSeedKind(value: unknown): value is SeedKind {
  return typeof value === 'string' && (SEED_KINDS as readonly string[]).includes(value);
}

// Keys that must never be staged from any file.
const FORBIDDEN_KEY = /(sku|price|msrp|wholesale|cost|talk|pitch_?script|script|bond)/i;
const BOND_TEXT = /\bbond\b/i;

export function normalizeLicense(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toUpperCase().replace(/\s+/g, '');
  if (v.length < 4 || v.length > 64 || !/^[A-Z0-9-]+$/.test(v)) return null;
  return v;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().replace(/\s+/g, ' ');
  if (!v) return null;
  return v.slice(0, max);
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export type ParseResult = {
  rows: Record<string, unknown>[];
  dropped: number;
  stripped: string[];
  meta: Record<string, unknown>;
};

function stripReport(sample: Record<string, unknown> | undefined, kept: readonly string[]): string[] {
  if (!sample) return [];
  return Object.keys(sample).filter((key) => !kept.includes(key)).sort();
}

export function parseTargetList(data: unknown): ParseResult | { error: string } {
  if (!Array.isArray(data)) return { error: 'The target list must be a list of stores.' };
  if (data.length > SEED_MAX_ROWS) return { error: 'The target list has too many rows.' };
  const rows: Record<string, unknown>[] = [];
  let dropped = 0;
  for (const raw of data) {
    if (!raw || typeof raw !== 'object') { dropped += 1; continue; }
    const r = raw as Record<string, unknown>;
    const license = normalizeLicense(r.id ?? r.license);
    if (!license) { dropped += 1; continue; }
    const waveRaw = num(r.wave);
    const wave = waveRaw === 1 || waveRaw === 2 || waveRaw === 3 ? waveRaw : waveForRegion(r.region);
    const pr = typeof r.priority === 'string' ? r.priority.trim().toLowerCase() : '';
    const priority = pr === 'a' ? 'A' : pr === 'b' ? 'B' : pr === 'c' ? 'C' : pr.startsWith('verify') ? 'verify_open' : null;
    const stage: AccountStage | null = mapLegacyStage(r.stage);
    const flagged = (typeof r.flag === 'string' && r.flag.trim().length > 0) || priority === 'verify_open';
    rows.push({ license, wave, priority, accountStage: stage, flagged });
  }
  return {
    rows,
    dropped,
    stripped: stripReport(data[0] as Record<string, unknown>, ['id', 'wave', 'priority', 'stage', 'flag', 'region']),
    meta: { flagged: rows.filter((row) => row.flagged).length },
  };
}

export function parseNameMap(data: unknown): ParseResult | { error: string } {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: 'The name map must be an object of store name to license.' };
  const entries = Object.entries(data as Record<string, unknown>);
  if (entries.length > SEED_MAX_ROWS) return { error: 'The name map has too many rows.' };
  const rows: Record<string, unknown>[] = [];
  let dropped = 0;
  for (const [name, value] of entries) {
    const license = normalizeLicense(value);
    const label = text(name, 200);
    if (!license || !label || BOND_TEXT.test(label)) { dropped += 1; continue; }
    rows.push({ license, name: label });
  }
  return { rows, dropped, stripped: [], meta: {} };
}

// Contacts are personal data. They are staged for matching only: a row is
// attached to an account during publish only when its license matches exactly
// one CedarGrowth account; everything else waits in the review queue. No
// account is ever created from a contact.
export function parseContacts(data: unknown): ParseResult | { error: string } {
  if (!Array.isArray(data)) return { error: 'The contacts file must be a list.' };
  if (data.length > SEED_MAX_ROWS) return { error: 'The contacts file has too many rows.' };
  const rows: Record<string, unknown>[] = [];
  let dropped = 0;
  let needsReview = 0;
  for (const raw of data) {
    if (!raw || typeof raw !== 'object') { dropped += 1; continue; }
    const r = raw as Record<string, unknown>;
    const name = text(r.name, 160);
    const email = text(r.email, 200);
    const phone = text(r.phone, 40);
    if (!name && !email && !phone) { dropped += 1; continue; }
    const license = normalizeLicense(r.acct);
    const review = typeof r.review === 'string' ? r.review.toLowerCase() : '';
    const reviewHint = review.includes('multiple') ? 'multiple' : null;
    if (!license) needsReview += 1;
    rows.push({
      license,
      name,
      email: email && /^[^\s@]+@[^\s@]+$/.test(email) ? email.toLowerCase() : null,
      phone,
      title: text(r.title, 120),
      company: text(r.company, 200),
      reviewHint,
    });
  }
  return { rows, dropped, stripped: stripReport(data[0] as Record<string, unknown>, ['name', 'email', 'phone', 'title', 'company', 'acct', 'review']), meta: { needsReview } };
}

export function parseActivitySeed(data: unknown): ParseResult | { error: string } {
  if (!Array.isArray(data)) return { error: 'The activity seed must be a list.' };
  if (data.length > SEED_MAX_ROWS) return { error: 'The activity seed has too many rows.' };
  const rows: Record<string, unknown>[] = [];
  let dropped = 0;
  for (const raw of data) {
    if (!raw || typeof raw !== 'object') { dropped += 1; continue; }
    const r = raw as Record<string, unknown>;
    const license = normalizeLicense(r.acct);
    const detail = text(r.detail, 400);
    if (!license || !detail || BOND_TEXT.test(detail)) { dropped += 1; continue; }
    rows.push({ license, date: text(r.date, 10), type: text(r.type, 40), detail, by: text(r.by, 80) });
  }
  return { rows, dropped, stripped: [], meta: {} };
}

const MONTHS: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };

export function monthToIso(label: unknown): string | null {
  if (typeof label !== 'string') return null;
  const m = /^([A-Za-z]{3})[a-z]*\s+(\d{4})$/.exec(label.trim());
  if (!m) return null;
  const mm = MONTHS[m[1].toLowerCase()];
  return mm ? `${m[2]}-${mm}-01` : null;
}

// Store-level sales. Staged only; publish is refused in the database until a
// named person other than the uploader confirms the file is an official Hoodie
// share or an MCP pull (Hoodie terms 4(b)).
export function parseStoreSales(data: unknown): ParseResult | { error: string } {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: 'The store sales file must be an object with stores.' };
  const d = data as Record<string, unknown>;
  const stores = d.stores;
  if (!stores || typeof stores !== 'object' || Array.isArray(stores)) return { error: 'The store sales file has no stores.' };
  const months = Array.isArray(d.months) ? d.months : [];
  const periodEndMonth = monthToIso(months[months.length - 1]);
  const lookbackMonths = typeof d.lookback === 'number' && Number.isInteger(d.lookback) ? d.lookback : months.length || null;
  if (!periodEndMonth || !lookbackMonths || lookbackMonths < 1 || lookbackMonths > 36) return { error: 'The store sales file has no usable period.' };
  const storesInState = typeof d.storesInState === 'number' ? d.storesInState : null;
  const entries = Object.entries(stores as Record<string, unknown>);
  if (entries.length > SEED_MAX_ROWS) return { error: 'The store sales file has too many rows.' };
  const rows: Record<string, unknown>[] = [];
  let dropped = 0;
  for (const [key, raw] of entries) {
    const license = normalizeLicense(key);
    if (!license || !raw || typeof raw !== 'object') { dropped += 1; continue; }
    const s = raw as Record<string, unknown>;
    const name = text(s.n, 200);
    if (!name) { dropped += 1; continue; }
    const brands = Array.isArray(s.br) ? s.br : [];
    const topBrands = brands
      .filter((b): b is [string, number] => Array.isArray(b) && typeof b[0] === 'string' && typeof b[1] === 'number')
      .filter((b) => !BOND_TEXT.test(b[0]) && !FORBIDDEN_KEY.test(b[0]))
      .slice(0, 3)
      .map((b) => [b[0].slice(0, 80), b[1]]);
    rows.push({
      license,
      name,
      periodEndMonth,
      lookbackMonths,
      storesInState,
      totalLookbackK: num(s.t3),
      totalRank: num(s.tr),
      vapeLookbackK: num(s.v3),
      vapeRank: num(s.vr),
      vapeLastMonthK: num(s.vo),
      vapeLast3K: num(s.vl3),
      vapePrior3K: num(s.vp3),
      vapeSharePct: num(s.vs),
      rosinLookbackK: num(s.r3),
      rosinRank: num(s.rr),
      rosinLastMonthK: num(s.ro),
      rosinLast3K: num(s.rl3),
      rosinPrior3K: num(s.rp3),
      topBrands,
    });
  }
  return {
    rows,
    dropped,
    stripped: ['market (state totals, not staged)'],
    meta: { periodEndMonth, lookbackMonths, storesInState, updated: typeof d.updated === 'string' ? d.updated.slice(0, 10) : null },
  };
}

export function parseSeedFile(kind: SeedKind, data: unknown): ParseResult | { error: string } {
  const parsed =
    kind === 'target_list' ? parseTargetList(data)
    : kind === 'name_map' ? parseNameMap(data)
    : kind === 'contacts' ? parseContacts(data)
    : kind === 'activity_seed' ? parseActivitySeed(data)
    : parseStoreSales(data);
  if ('error' in parsed) return parsed;
  // Final guard: no staged row carries a forbidden key.
  for (const row of parsed.rows) {
    for (const key of Object.keys(row)) {
      if (FORBIDDEN_KEY.test(key)) return { error: 'A forbidden field reached staging.' };
    }
  }
  return parsed;
}

export function hasStage(value: unknown): value is AccountStage {
  return isAccountStage(value);
}
