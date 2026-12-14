// Answer-engine ingest. Validates a signed post and upserts one table.
// No database client is created here until a store is needed. Tests pass a store.
// The secret is read from the environment argument, never logged, never written down.

import { parseUuid } from '@/lib/crm/engine';
import { signIntake, signaturesMatch, timestampFresh } from '@/lib/crm/intake';
import { getSupabaseServerClient } from '@/lib/supabase';
import {
  AEO_TABLES,
  CLOSED_STATES,
  DOMAIN_TYPES,
  ENGINE_IDS,
  PROMPT_CATEGORIES,
  PROMPT_INTENTS,
  QUALITY_CATEGORIES,
  QUALITY_RESULTS,
  RESPONSE_STATES,
  RUN_SOURCES,
  SENTIMENTS,
  isManualOnly,
  type AeoTable,
} from './catalog';

export const AEO_SECRET_ENV = 'CG_AEO_INGEST_SECRET';
export const AEO_MAX_BYTES = 64 * 1024;
export const AEO_ROW_LIMIT = 50;
export const AEO_HOUR_LIMIT = 20;
export const AEO_HOUR_MS = 60 * 60 * 1000;

export type AeoStore = {
  upsert(table: AeoTable, rows: Record<string, unknown>[]): Promise<'ok' | 'failed'>;
};

export type AeoIngestResult = {
  status: number;
  body: { ok: boolean; count?: number; fields?: string[] };
  retryAfter?: number;
};

export type AeoIngestOptions = {
  nowMs?: number;
  env?: Record<string, string | undefined>;
  store?: AeoStore;
  rateHits?: number[];
  seenKeys?: Set<string>;
};

const ON_CONFLICT: Record<AeoTable, string> = {
  cg_aeo_prompts: 'id',
  cg_aeo_ai_runs: 'engine,prompt_id,run_at',
  cg_aeo_citation_domains: 'domain,period,engine',
  cg_aeo_schema_audit: 'url,checked_at',
  cg_aeo_quality_checks: 'article_id,check_id,checked_at',
};

const memoryHits: number[] = [];
const memoryKeys = new Set<string>();

export function clearAeoIngestMemory(): void {
  memoryHits.length = 0;
  memoryKeys.clear();
}

export function aeoSecret(env: Record<string, string | undefined>): string | null {
  const value = env[AEO_SECRET_ENV];
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function fieldError(names: string[]): { ok: false; fields: string[] } {
  return { ok: false, fields: [...new Set(names)].sort() };
}

function text(value: unknown, min: number, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) return null;
  return trimmed;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

function bool(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function integer(value: unknown, min: number, max: number | null): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return null;
  if (value < min || (max !== null && value > max)) return null;
  return value;
}

function timestamp(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

function dateOnly(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(ms)) return null;
  return value;
}

function stringList(value: unknown, itemMax: number, countMax: number): string[] | null {
  if (!Array.isArray(value) || value.length > countMax) return null;
  const out: string[] = [];
  for (const item of value) {
    const trimmed = text(item, 1, itemMax);
    if (!trimmed) return null;
    out.push(trimmed);
  }
  return out;
}

function take(problems: string[], field: string, ok: boolean): void {
  if (!ok) problems.push(field);
}

type Parsed = { ok: true; table: AeoTable; rows: Record<string, unknown>[] } | { ok: false; fields: string[] };

function parsePrompt(record: Record<string, unknown>, problems: string[]): Record<string, unknown> | null {
  const id = text(record.id, 1, 40);
  const prompt = text(record.prompt, 1, 2000);
  const category = oneOf(record.category, PROMPT_CATEGORIES);
  const intent = oneOf(record.intent, PROMPT_INTENTS);
  const addedBy = text(record.added_by, 1, 80);
  take(problems, 'id', !!id);
  take(problems, 'prompt', !!prompt);
  take(problems, 'category', !!category);
  take(problems, 'intent', !!intent);
  take(problems, 'added_by', !!addedBy);
  let competitors = record.competitors_expected === undefined ? [] : stringList(record.competitors_expected, 200, 50);
  if (record.competitors_expected !== undefined && !competitors) problems.push('competitors_expected');
  competitors = competitors ?? [];
  let active = true;
  if (record.active !== undefined) {
    const parsed = bool(record.active);
    if (parsed === null) problems.push('active');
    else active = parsed;
  }
  if (!id || !prompt || !category || !intent || !addedBy) return null;
  return { id, prompt, category, intent, competitors_expected: competitors, active, added_by: addedBy };
}

function parseRun(record: Record<string, unknown>, problems: string[]): Record<string, unknown> | null {
  const engine = oneOf(record.engine, ENGINE_IDS);
  const model = text(record.model, 1, 80);
  const promptId = text(record.prompt_id, 1, 40);
  const runAt = timestamp(record.run_at);
  const responseState = oneOf(record.response_state, RESPONSE_STATES);
  const sentiment = oneOf(record.sentiment, SENTIMENTS);
  const source = oneOf(record.source, RUN_SOURCES);
  take(problems, 'engine', !!engine);
  take(problems, 'model', !!model);
  take(problems, 'prompt_id', !!promptId);
  take(problems, 'run_at', !!runAt);
  take(problems, 'response_state', !!responseState);
  take(problems, 'sentiment', !!sentiment);
  take(problems, 'source', !!source);
  if (engine && source && isManualOnly(engine) && source !== 'manual') problems.push('source');
  let webSearch = true;
  if (record.web_search_on !== undefined) {
    const parsed = bool(record.web_search_on);
    if (parsed === null) problems.push('web_search_on');
    else webSearch = parsed;
  }
  let mentioned: boolean | null = null;
  if (record.mentioned !== undefined && record.mentioned !== null) {
    const parsed = bool(record.mentioned);
    if (parsed === null) problems.push('mentioned');
    else mentioned = parsed;
  }
  if (responseState && (CLOSED_STATES as readonly string[]).includes(responseState) && mentioned !== null) problems.push('mentioned');
  let position: number | null = null;
  if (record.position !== undefined && record.position !== null) {
    const parsed = integer(record.position, 1, null);
    if (parsed === null) problems.push('position');
    else position = parsed;
  }
  let brands = record.brands_named === undefined ? [] : stringList(record.brands_named, 80, 50);
  if (record.brands_named !== undefined && !brands) problems.push('brands_named');
  brands = brands ?? [];
  let excerpt: string | null = null;
  if (record.answer_excerpt !== undefined && record.answer_excerpt !== null) {
    excerpt = text(record.answer_excerpt, 1, 1000);
    if (!excerpt) problems.push('answer_excerpt');
  }
  let cited = record.cited_urls === undefined ? [] : stringList(record.cited_urls, 2000, 50);
  if (record.cited_urls !== undefined && !cited) problems.push('cited_urls');
  cited = cited ?? [];
  let changed: boolean | null = null;
  if (record.changed_since_last !== undefined && record.changed_since_last !== null) {
    const parsed = bool(record.changed_since_last);
    if (parsed === null) problems.push('changed_since_last');
    else changed = parsed;
  }
  const row: Record<string, unknown> = {
    engine,
    model,
    prompt_id: promptId,
    run_at: runAt,
    web_search_on: webSearch,
    response_state: responseState,
    mentioned,
    position,
    brands_named: brands,
    sentiment,
    answer_excerpt: excerpt,
    cited_urls: cited,
    source,
    changed_since_last: changed,
  };
  if (record.id !== undefined) {
    const id = parseUuid(record.id);
    if (!id) problems.push('id');
    else row.id = id;
  }
  if (!engine || !model || !promptId || !runAt || !responseState || !sentiment || !source) return null;
  return row;
}

function parseCitation(record: Record<string, unknown>, problems: string[]): Record<string, unknown> | null {
  const domain = text(record.domain, 1, 200);
  const period = text(record.period, 1, 16);
  const engine = oneOf(record.engine, [...ENGINE_IDS, 'all']);
  const citations = integer(record.citations, 0, null);
  const promptsCited = integer(record.prompts_cited_for, 0, null);
  const domainType = oneOf(record.domain_type, DOMAIN_TYPES);
  take(problems, 'domain', !!domain);
  take(problems, 'period', !!period);
  take(problems, 'engine', !!engine);
  take(problems, 'citations', citations !== null);
  take(problems, 'prompts_cited_for', promptsCited !== null);
  take(problems, 'domain_type', !!domainType);
  let mentions: boolean | null = null;
  if (record.mentions_cedargrowth !== undefined && record.mentions_cedargrowth !== null) {
    const parsed = bool(record.mentions_cedargrowth);
    if (parsed === null) problems.push('mentions_cedargrowth');
    else mentions = parsed;
  }
  let outreach = false;
  if (record.outreach_candidate !== undefined) {
    const parsed = bool(record.outreach_candidate);
    if (parsed === null) problems.push('outreach_candidate');
    else outreach = parsed;
  }
  if (!domain || !period || !engine || citations === null || promptsCited === null || !domainType) return null;
  return {
    domain,
    period,
    engine,
    citations,
    prompts_cited_for: promptsCited,
    mentions_cedargrowth: mentions,
    domain_type: domainType,
    outreach_candidate: outreach,
  };
}

function optionalBool(record: Record<string, unknown>, field: string, problems: string[]): boolean | null {
  if (record[field] === undefined || record[field] === null) return null;
  const parsed = bool(record[field]);
  if (parsed === null) problems.push(field);
  return parsed;
}

function parseAudit(record: Record<string, unknown>, problems: string[]): Record<string, unknown> | null {
  const url = text(record.url, 1, 500);
  const checkedAt = timestamp(record.checked_at);
  take(problems, 'url', !!url);
  take(problems, 'checked_at', !!checkedAt);
  let httpStatus: number | null = null;
  if (record.http_status !== undefined && record.http_status !== null) {
    httpStatus = integer(record.http_status, 100, 599);
    if (httpStatus === null) problems.push('http_status');
  }
  const robots = optionalBool(record, 'robots_txt_allowed', problems);
  const inSitemap = optionalBool(record, 'in_sitemap', problems);
  const schemaValid = optionalBool(record, 'schema_valid', problems);
  const llms = optionalBool(record, 'llms_txt_present', problems);
  const answerFirst = optionalBool(record, 'answer_first', problems);
  let xRobots: string | null = null;
  if (record.x_robots_tag !== undefined && record.x_robots_tag !== null) {
    xRobots = text(record.x_robots_tag, 1, 200);
    if (!xRobots) problems.push('x_robots_tag');
  }
  let meta: string | null = null;
  if (record.meta_robots !== undefined && record.meta_robots !== null) {
    meta = text(record.meta_robots, 1, 200);
    if (!meta) problems.push('meta_robots');
  }
  let types = record.jsonld_types === undefined ? [] : stringList(record.jsonld_types, 80, 50);
  if (record.jsonld_types !== undefined && !types) problems.push('jsonld_types');
  types = types ?? [];
  let updated: string | null = null;
  if (record.updated_date_shown !== undefined && record.updated_date_shown !== null) {
    updated = dateOnly(record.updated_date_shown);
    if (!updated) problems.push('updated_date_shown');
  }
  let notes: string | null = null;
  if (record.notes !== undefined && record.notes !== null) {
    notes = text(record.notes, 1, 2000);
    if (!notes) problems.push('notes');
  }
  if (!url || !checkedAt) return null;
  return {
    url,
    checked_at: checkedAt,
    http_status: httpStatus,
    robots_txt_allowed: robots,
    in_sitemap: inSitemap,
    schema_valid: schemaValid,
    llms_txt_present: llms,
    answer_first: answerFirst,
    x_robots_tag: xRobots,
    meta_robots: meta,
    jsonld_types: types,
    updated_date_shown: updated,
    notes,
  };
}

function parseQuality(record: Record<string, unknown>, problems: string[]): Record<string, unknown> | null {
  const articleId = text(record.article_id, 1, 80);
  const checkId = integer(record.check_id, 1, 32767);
  const category = oneOf(record.category, QUALITY_CATEGORIES);
  const checkName = text(record.check_name, 1, 120);
  const result = oneOf(record.result, QUALITY_RESULTS);
  const checkedBy = text(record.checked_by, 1, 80);
  const checkedAt = timestamp(record.checked_at);
  take(problems, 'article_id', !!articleId);
  take(problems, 'check_id', checkId !== null);
  take(problems, 'category', !!category);
  take(problems, 'check_name', !!checkName);
  take(problems, 'result', !!result);
  take(problems, 'checked_by', !!checkedBy);
  take(problems, 'checked_at', !!checkedAt);
  let note: string | null = null;
  if (record.note !== undefined && record.note !== null) {
    note = text(record.note, 1, 1000);
    if (!note) problems.push('note');
  }
  if (!articleId || checkId === null || !category || !checkName || !result || !checkedBy || !checkedAt) return null;
  return {
    article_id: articleId,
    check_id: checkId,
    category,
    check_name: checkName,
    result,
    note,
    checked_by: checkedBy,
    checked_at: checkedAt,
  };
}

const ALLOWED: Record<AeoTable, readonly string[]> = {
  cg_aeo_prompts: ['id', 'prompt', 'category', 'intent', 'competitors_expected', 'active', 'added_by'],
  cg_aeo_ai_runs: ['id', 'engine', 'model', 'prompt_id', 'run_at', 'web_search_on', 'response_state', 'mentioned', 'position', 'brands_named', 'sentiment', 'answer_excerpt', 'cited_urls', 'source', 'changed_since_last'],
  cg_aeo_citation_domains: ['domain', 'period', 'engine', 'citations', 'prompts_cited_for', 'mentions_cedargrowth', 'domain_type', 'outreach_candidate'],
  cg_aeo_schema_audit: ['url', 'checked_at', 'http_status', 'robots_txt_allowed', 'in_sitemap', 'schema_valid', 'llms_txt_present', 'answer_first', 'x_robots_tag', 'meta_robots', 'jsonld_types', 'updated_date_shown', 'notes'],
  cg_aeo_quality_checks: ['article_id', 'check_id', 'category', 'check_name', 'result', 'note', 'checked_by', 'checked_at'],
};

const PARSERS: Record<AeoTable, (record: Record<string, unknown>, problems: string[]) => Record<string, unknown> | null> = {
  cg_aeo_prompts: parsePrompt,
  cg_aeo_ai_runs: parseRun,
  cg_aeo_citation_domains: parseCitation,
  cg_aeo_schema_audit: parseAudit,
  cg_aeo_quality_checks: parseQuality,
};

function naturalKey(table: AeoTable, row: Record<string, unknown>): string {
  if (table === 'cg_aeo_prompts') return String(row.id);
  if (table === 'cg_aeo_ai_runs') return `${row.engine}\u0000${row.prompt_id}\u0000${row.run_at}`;
  if (table === 'cg_aeo_citation_domains') return `${row.domain}\u0000${row.period}\u0000${row.engine}`;
  if (table === 'cg_aeo_schema_audit') return `${row.url}\u0000${row.checked_at}`;
  return `${row.article_id}\u0000${row.check_id}\u0000${row.checked_at}`;
}

function keyFields(table: AeoTable): string[] {
  if (table === 'cg_aeo_prompts') return ['id'];
  if (table === 'cg_aeo_ai_runs') return ['engine', 'prompt_id', 'run_at'];
  if (table === 'cg_aeo_citation_domains') return ['domain', 'period', 'engine'];
  if (table === 'cg_aeo_schema_audit') return ['url', 'checked_at'];
  return ['article_id', 'check_id', 'checked_at'];
}

export function parseAeoBody(value: unknown): Parsed {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fieldError(['payload']);
  const record = value as Record<string, unknown>;
  const problems: string[] = [];
  for (const key of Object.keys(record)) {
    if (key !== 'table' && key !== 'rows') problems.push(key);
  }
  const table = oneOf(record.table, AEO_TABLES);
  if (!table) problems.push('table');
  if (!Array.isArray(record.rows) || record.rows.length === 0 || record.rows.length > AEO_ROW_LIMIT) problems.push('rows');
  if (!table || !Array.isArray(record.rows) || record.rows.length === 0 || record.rows.length > AEO_ROW_LIMIT || problems.length) {
    return fieldError(problems);
  }
  const allowed = new Set(ALLOWED[table]);
  const rows: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  for (const item of record.rows) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      problems.push('rows');
      continue;
    }
    const row = item as Record<string, unknown>;
    for (const key of Object.keys(row)) {
      if (!allowed.has(key)) problems.push(key);
    }
    const parsed = PARSERS[table](row, problems);
    if (!parsed) continue;
    const key = naturalKey(table, parsed);
    if (seen.has(key)) problems.push(...keyFields(table));
    seen.add(key);
    rows.push(parsed);
  }
  if (problems.length || rows.length !== record.rows.length) return fieldError(problems.length ? problems : ['rows']);
  return { ok: true, table, rows };
}

function takeRate(nowMs: number, hits: number[]): { limited: boolean; retryAfter: number } {
  const fresh = hits.filter((stamp) => nowMs >= stamp && nowMs - stamp < AEO_HOUR_MS);
  hits.length = 0;
  hits.push(...fresh);
  if (fresh.length >= AEO_HOUR_LIMIT) {
    const oldest = Math.min(...fresh);
    return { limited: true, retryAfter: Math.max(1, Math.ceil((oldest + AEO_HOUR_MS - nowMs) / 1000)) };
  }
  hits.push(nowMs);
  return { limited: false, retryAfter: 0 };
}

function defaultStore(): AeoStore {
  const client = getSupabaseServerClient();
  if (!client) return { async upsert() { return 'failed'; } };
  return {
    async upsert(table, rows) {
      const { error } = await client.from(table).upsert(rows, { onConflict: ON_CONFLICT[table] });
      return error ? 'failed' : 'ok';
    },
  };
}

export async function handleAeoIngest(request: Request, options: AeoIngestOptions = {}): Promise<AeoIngestResult> {
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return { status: 404, body: { ok: false } };
  }
  if (url.search.length > 0) return { status: 404, body: { ok: false } };
  const env = options.env ?? process.env;
  const secret = aeoSecret(env);
  if (!secret) return { status: 404, body: { ok: false } };
  const declared = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > AEO_MAX_BYTES) return { status: 413, body: { ok: false } };
  const rawBuffer = await request.arrayBuffer();
  if (rawBuffer.byteLength > AEO_MAX_BYTES) return { status: 413, body: { ok: false } };
  const raw = new TextDecoder().decode(rawBuffer);
  const nowMs = options.nowMs ?? Date.now();
  const stamp = request.headers.get('x-cg-timestamp');
  if (!timestampFresh(stamp, nowMs) || !stamp) return { status: 401, body: { ok: false } };
  const provided = request.headers.get('x-cg-signature') || '';
  if (!signaturesMatch(signIntake(secret, stamp, raw), provided)) return { status: 401, body: { ok: false } };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: 400, body: { ok: false, fields: ['payload'] } };
  }
  const body = parseAeoBody(parsed);
  if (!body.ok) return { status: 400, body: { ok: false, fields: body.fields } };
  const idempotency = parseUuid(request.headers.get('idempotency-key'));
  if (!idempotency) return { status: 400, body: { ok: false, fields: ['Idempotency-Key'] } };
  const seen = options.seenKeys ?? memoryKeys;
  if (seen.has(idempotency)) return { status: 409, body: { ok: false } };
  const hits = options.rateHits ?? memoryHits;
  const rate = takeRate(nowMs, hits);
  if (rate.limited) return { status: 429, body: { ok: false }, retryAfter: rate.retryAfter };
  const store = options.store ?? defaultStore();
  try {
    const saved = await store.upsert(body.table, body.rows);
    if (saved !== 'ok') return { status: 503, body: { ok: false } };
    seen.add(idempotency);
    return { status: 200, body: { ok: true, count: body.rows.length } };
  } catch {
    return { status: 503, body: { ok: false } };
  }
}
