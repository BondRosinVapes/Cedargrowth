// Farms and producers for Purchasing routes (0167). Loaded from the state's
// public "Current OCM Licenses" list: active cultivator, processor,
// microbusiness and processor type 3 branding licenses. The list has no street
// address, so Purchasing fills in address and city. Contact names on the state
// list are never read or kept. Counts are licenses: one business can hold more
// than one. Server only.

import type { SupabaseClient } from '@supabase/supabase-js';
import { crmStorageDetail } from '@/lib/crm/engine';
import { getSupabaseServerClient } from '@/lib/supabase';

export const OCM_LICENSES_URL = 'https://data.ny.gov/resource/jskf-tt3q.json';

export const PRODUCER_TYPES = {
  'Adult-Use Cultivator License': 'cultivator',
  'Adult-Use Processor License': 'processor',
  'Adult-Use Microbusiness License': 'microbusiness',
  'Adult-Use Processor Type Three-Branding': 'processor_branding',
} as const;
export type ProducerType = (typeof PRODUCER_TYPES)[keyof typeof PRODUCER_TYPES];
export const PRODUCER_TYPE_LABEL: Record<ProducerType, string> = { cultivator: 'Cultivator', processor: 'Processor', microbusiness: 'Microbusiness', processor_branding: 'Processor Type 3 Branding' };
export const NOT_ON_STATE_LIST = 'Not active on state list';

export type Producer = {
  id: string;
  licenseNumber: string;
  licenseType: ProducerType;
  licenseStatus: string;
  entityName: string;
  county: string | null;
  region: string | null;
  address: string | null;
  city: string | null;
};

export type StateLicense = { licenseNumber: string; licenseType: ProducerType; licenseStatus: string; entityName: string; county: string | null; region: string | null };

type Result<T> = { state: 'ok'; value: T } | { state: 'absent' | 'unavailable' };

export type ProducerStore = {
  list(): Promise<Result<Producer[]>>;
  setAddress(id: string, address: string | null, city: string | null, actor: string): Promise<Result<boolean>>;
  upsertLicenses(rows: StateLicense[], actor: string): Promise<Result<number>>;
  markNotListed(licenseNumbers: string[], actor: string): Promise<Result<number>>;
};

function clean(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const v = value.replace(/\s+/g, ' ').trim();
  return v ? v.slice(0, max) : null;
}

// Only the fields we keep. Anything else in a row is ignored.
export function parseStateLicenses(rows: unknown): StateLicense[] {
  if (!Array.isArray(rows)) return [];
  const out = new Map<string, StateLicense>();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const type = typeof r.license_type === 'string' ? (PRODUCER_TYPES as Record<string, ProducerType>)[r.license_type] : undefined;
    const licenseNumber = clean(r.license_number, 60);
    const entityName = clean(r.entity_name, 300);
    const status = clean(r.license_status, 60);
    if (!type || !licenseNumber || licenseNumber.length < 3 || !entityName || status !== 'Active') continue;
    out.set(licenseNumber, { licenseNumber, licenseType: type, licenseStatus: 'Active', entityName, county: clean(r.county, 80), region: clean(r.region, 80) });
  }
  return [...out.values()];
}

// The state list is read one license type at a time (each type is well under
// 1,000 licenses), page by page in case a page is capped, and each type is
// checked against the state's own count for it. If any type comes back short
// or any call fails, nothing is returned, so a partial list is never loaded.
export const STATE_PAGE = 1000;
const STATE_MAX_PAGES = 20;

function typeWhere(type: string): string {
  return `license_status='Active' AND license_type='${type.replace(/'/g, "''")}'`;
}

export function stateLicensesQuery(type: string, offset = 0): string {
  const params = new URLSearchParams({
    $select: 'license_number,license_type,license_status,entity_name,county,region',
    $where: typeWhere(type),
    $limit: String(STATE_PAGE),
    $offset: String(offset),
    $order: 'license_number',
  });
  return `${OCM_LICENSES_URL}?${params.toString()}`;
}

export function stateCountQuery(type: string): string {
  const params = new URLSearchParams({ $select: 'count(*) as n', $where: typeWhere(type) });
  return `${OCM_LICENSES_URL}?${params.toString()}`;
}

async function getJson(fetchImpl: typeof fetch, url: string): Promise<unknown> {
  const res = await fetchImpl(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20_000), redirect: 'error', cache: 'no-store' });
  if (!res.ok) throw new Error(`state list ${res.status}`);
  return res.json();
}

export async function fetchStateLicenses(fetchImpl: typeof fetch = fetch): Promise<StateLicense[] | null> {
  try {
    const rows: unknown[] = [];
    for (const type of Object.keys(PRODUCER_TYPES)) {
      const countBody = await getJson(fetchImpl, stateCountQuery(type));
      const expected = Array.isArray(countBody) ? Number((countBody[0] as { n?: unknown } | undefined)?.n) : NaN;
      if (!Number.isInteger(expected) || expected < 0) return null;
      const got: unknown[] = [];
      for (let page = 0; got.length < expected; page += 1) {
        if (page >= STATE_MAX_PAGES) return null;
        const body = await getJson(fetchImpl, stateLicensesQuery(type, got.length));
        if (!Array.isArray(body) || body.length === 0) break;
        got.push(...body);
      }
      if (got.length !== expected) return null;
      rows.push(...got);
    }
    return parseStateLicenses(rows);
  } catch {
    return null;
  }
}

export type RefreshPlan = { fetched: number; byType: Record<ProducerType, number>; added: number; changed: number; unchanged: number; noLongerActive: number };

// The count check before a load: what the state list holds against the table.
export function planRefresh(state: readonly StateLicense[], current: readonly Producer[]): RefreshPlan & { notListed: string[] } {
  const byLicense = new Map(current.map((row) => [row.licenseNumber, row]));
  const byType: Record<ProducerType, number> = { cultivator: 0, processor: 0, microbusiness: 0, processor_branding: 0 };
  let added = 0;
  let changed = 0;
  let unchanged = 0;
  const seen = new Set<string>();
  for (const row of state) {
    byType[row.licenseType] += 1;
    seen.add(row.licenseNumber);
    const old = byLicense.get(row.licenseNumber);
    if (!old) added += 1;
    else if (old.entityName !== row.entityName || old.licenseType !== row.licenseType || old.licenseStatus !== row.licenseStatus || old.county !== row.county || old.region !== row.region) changed += 1;
    else unchanged += 1;
  }
  const notListed = current.filter((row) => !seen.has(row.licenseNumber) && row.licenseStatus !== NOT_ON_STATE_LIST).map((row) => row.licenseNumber);
  return { fetched: state.length, byType, added, changed, unchanged, noLongerActive: notListed.length, notListed };
}

function fail<T>(error: { code?: string; message?: string } | null): Result<T> {
  return crmStorageDetail(error) === 'schema_absent' ? { state: 'absent' } : { state: 'unavailable' };
}

const COLS = 'id,license_number,license_type,license_status,entity_name,county,region,address,city';

function mapRow(row: Record<string, unknown>): Producer {
  return {
    id: String(row.id),
    licenseNumber: String(row.license_number),
    licenseType: row.license_type as ProducerType,
    licenseStatus: String(row.license_status),
    entityName: String(row.entity_name),
    county: typeof row.county === 'string' ? row.county : null,
    region: typeof row.region === 'string' ? row.region : null,
    address: typeof row.address === 'string' ? row.address : null,
    city: typeof row.city === 'string' ? row.city : null,
  };
}

export class SupabaseProducerStore implements ProducerStore {
  private readonly db: SupabaseClient;

  constructor(db: SupabaseClient) {
    this.db = db;
  }

  async list(): Promise<Result<Producer[]>> {
    const out: Producer[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await this.db.from('crm_producers').select(COLS).eq('brand', 'cedargrowth').order('license_number').range(from, from + 999);
      if (error || !data) return fail(error);
      out.push(...(data as Record<string, unknown>[]).map(mapRow));
      if (data.length < 1000) break;
    }
    return { state: 'ok', value: out };
  }

  async setAddress(id: string, address: string | null, city: string | null, actor: string): Promise<Result<boolean>> {
    const { data, error } = await this.db.from('crm_producers').update({ address, city, updated_by: actor, updated_at: new Date().toISOString() }).eq('id', id).eq('brand', 'cedargrowth').select('id');
    if (error) return fail(error);
    return { state: 'ok', value: Array.isArray(data) && data.length === 1 };
  }

  // Never touches address or city.
  async upsertLicenses(rows: StateLicense[], actor: string): Promise<Result<number>> {
    const now = new Date().toISOString();
    let done = 0;
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500).map((row) => ({
        brand: 'cedargrowth',
        license_number: row.licenseNumber,
        license_type: row.licenseType,
        license_status: row.licenseStatus,
        entity_name: row.entityName,
        county: row.county,
        region: row.region,
        source: 'ocm',
        loaded_at: now,
        updated_by: actor,
        updated_at: now,
      }));
      const { error } = await this.db.from('crm_producers').upsert(chunk, { onConflict: 'brand,license_number' });
      if (error) return fail(error);
      done += chunk.length;
    }
    return { state: 'ok', value: done };
  }

  async markNotListed(licenseNumbers: string[], actor: string): Promise<Result<number>> {
    let done = 0;
    for (let i = 0; i < licenseNumbers.length; i += 200) {
      const chunk = licenseNumbers.slice(i, i + 200);
      const { data, error } = await this.db.from('crm_producers').update({ license_status: NOT_ON_STATE_LIST, updated_by: actor, updated_at: new Date().toISOString() }).eq('brand', 'cedargrowth').in('license_number', chunk).select('id');
      if (error) return fail(error);
      done += Array.isArray(data) ? data.length : 0;
    }
    return { state: 'ok', value: done };
  }
}

const ABSENT: ProducerStore = {
  list: async () => ({ state: 'absent' }),
  setAddress: async () => ({ state: 'absent' }),
  upsertLicenses: async () => ({ state: 'absent' }),
  markNotListed: async () => ({ state: 'absent' }),
};

export function getProducerStore(): ProducerStore {
  const db = getSupabaseServerClient();
  return db ? new SupabaseProducerStore(db) : ABSENT;
}

export class MemoryProducerStore implements ProducerStore {
  rows: Producer[] = [];
  async list() { return { state: 'ok' as const, value: this.rows }; }
  async setAddress(id: string, address: string | null, city: string | null) {
    const row = this.rows.find((item) => item.id === id);
    if (!row) return { state: 'ok' as const, value: false };
    row.address = address;
    row.city = city;
    return { state: 'ok' as const, value: true };
  }
  async upsertLicenses(rows: StateLicense[]) {
    for (const row of rows) {
      const old = this.rows.find((item) => item.licenseNumber === row.licenseNumber);
      if (old) Object.assign(old, { ...row });
      else this.rows.push({ ...row, id: `00000000-0000-4000-8000-${String(this.rows.length + 1).padStart(12, '0')}`, address: null, city: null });
    }
    return { state: 'ok' as const, value: rows.length };
  }
  async markNotListed(licenseNumbers: string[]) {
    let n = 0;
    for (const row of this.rows) if (licenseNumbers.includes(row.licenseNumber)) { row.licenseStatus = NOT_ON_STATE_LIST; n += 1; }
    return { state: 'ok' as const, value: n };
  }
}
