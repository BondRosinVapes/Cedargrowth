// Reads stored answer-engine rows through the server client.
// A missing client or a failed read is unavailable. An empty table is a real empty result.
// Answer excerpts are not selected.

import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServerClient } from '@/lib/supabase';
import { SOURCE_UNREAD } from './analytics';
import { DOMAIN_TYPES, RESPONSE_STATES, isEngineId, type DomainType, type EngineId, type ResponseState } from './catalog';
import type { AeoBundle, CitationRow, PromptRow, RunRow } from './types';
import type { Section } from '@/lib/admin/overview';

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function strings(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  if (!value.every((item) => typeof item === 'string')) return null;
  return value;
}

function mapPrompt(value: unknown): PromptRow | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.prompt !== 'string' || typeof value.active !== 'boolean') return null;
  return { id: value.id, prompt: value.prompt, active: value.active };
}

function mapRun(value: unknown): RunRow | null {
  if (!isRecord(value) || typeof value.engine !== 'string' || !isEngineId(value.engine)) return null;
  if (typeof value.prompt_id !== 'string' || typeof value.run_at !== 'string') return null;
  if (typeof value.response_state !== 'string' || !(RESPONSE_STATES as readonly string[]).includes(value.response_state)) return null;
  if (!(value.mentioned === null || typeof value.mentioned === 'boolean')) return null;
  if (!(value.position === null || (typeof value.position === 'number' && Number.isInteger(value.position)))) return null;
  const cited = strings(value.cited_urls);
  if (!cited) return null;
  return {
    engine: value.engine,
    promptId: value.prompt_id,
    runAt: value.run_at,
    responseState: value.response_state as ResponseState,
    mentioned: value.mentioned,
    position: value.position,
    citedUrls: cited,
  };
}

function mapCitation(value: unknown): CitationRow | null {
  if (!isRecord(value) || typeof value.domain !== 'string' || typeof value.period !== 'string' || typeof value.engine !== 'string') return null;
  if (value.engine !== 'all' && !isEngineId(value.engine)) return null;
  if (typeof value.citations !== 'number' || typeof value.prompts_cited_for !== 'number') return null;
  if (typeof value.domain_type !== 'string' || !(DOMAIN_TYPES as readonly string[]).includes(value.domain_type)) return null;
  if (!(value.mentions_cedargrowth === null || typeof value.mentions_cedargrowth === 'boolean')) return null;
  return {
    domain: value.domain,
    period: value.period,
    engine: value.engine as EngineId | 'all',
    citations: value.citations,
    promptsCitedFor: value.prompts_cited_for,
    mentionsCedargrowth: value.mentions_cedargrowth,
    domainType: value.domain_type as DomainType,
  };
}

function mapAll<T>(rows: unknown, map: (value: unknown) => T | null): T[] | null {
  if (!Array.isArray(rows)) return null;
  const out: T[] = [];
  for (const row of rows) {
    const mapped = map(row);
    if (!mapped) return null;
    out.push(mapped);
  }
  return out;
}

export async function loadAeoDashboard(client: SupabaseClient | null = getSupabaseServerClient()): Promise<Section<AeoBundle>> {
  if (!client) return { available: false, reason: SOURCE_UNREAD };
  const [prompts, runs, citations] = await Promise.all([
    client.from('cg_aeo_prompts').select('id, prompt, active'),
    client.from('cg_aeo_ai_runs').select('engine, prompt_id, run_at, response_state, mentioned, position, cited_urls'),
    client.from('cg_aeo_citation_domains').select('domain, period, engine, citations, prompts_cited_for, mentions_cedargrowth, domain_type'),
  ]);
  if (prompts.error || runs.error || citations.error) return { available: false, reason: SOURCE_UNREAD };
  const promptRows = mapAll(prompts.data, mapPrompt);
  const runRows = mapAll(runs.data, mapRun);
  const citationRows = mapAll(citations.data, mapCitation);
  if (!promptRows || !runRows || !citationRows) return { available: false, reason: SOURCE_UNREAD };
  return { available: true, value: { prompts: promptRows, runs: runRows, citations: citationRows } };
}
