// One engine list for the pages, the ingest validator, and the SQL checks.
// Display marks are short labels. They are not a second brand.

export const ENGINES = [
  { id: 'chatgpt', label: 'ChatGPT', mark: 'GPT' },
  { id: 'google_ai_overviews', label: 'Google AI Overviews', mark: 'AIO' },
  { id: 'google_ai_mode', label: 'Google AI Mode', mark: 'AIM' },
  { id: 'gemini', label: 'Gemini', mark: 'GEM' },
  { id: 'perplexity', label: 'Perplexity', mark: 'PPX' },
  { id: 'claude', label: 'Claude', mark: 'CLA' },
  { id: 'microsoft_copilot', label: 'Microsoft Copilot', mark: 'COP' },
  { id: 'grok', label: 'Grok', mark: 'GRK' },
  { id: 'meta_ai', label: 'Meta AI', mark: 'META' },
  { id: 'deepseek', label: 'DeepSeek', mark: 'DSK' },
] as const;

export type EngineId = (typeof ENGINES)[number]['id'];

export const ENGINE_IDS: readonly EngineId[] = ENGINES.map((engine) => engine.id);

// These four are recorded by hand. The validator and the table check both reject source api.
export const MANUAL_ONLY: readonly EngineId[] = [
  'google_ai_overviews',
  'google_ai_mode',
  'microsoft_copilot',
  'meta_ai',
];

export const PROMPT_CATEGORIES = ['brand', 'category', 'comparison', 'local', 'explainer'] as const;
export const PROMPT_INTENTS = ['buyer', 'research'] as const;
export const RESPONSE_STATES = ['answered', 'hedged', 'refused', 'no_ai_answer', 'error'] as const;
export const CLOSED_STATES = ['refused', 'error', 'no_ai_answer'] as const;
export const SENTIMENTS = ['positive', 'neutral', 'negative', 'not_applicable'] as const;
export const RUN_SOURCES = ['api', 'manual'] as const;
export const DOMAIN_TYPES = ['brand', 'listing', 'regulator', 'trade_press', 'news', 'community', 'reference', 'other'] as const;
export const QUALITY_CATEGORIES = ['aeo', 'compliance', 'house_voice'] as const;
export const QUALITY_RESULTS = ['pass', 'fail', 'not_applicable'] as const;

export const AEO_TABLES = [
  'cg_aeo_prompts',
  'cg_aeo_ai_runs',
  'cg_aeo_citation_domains',
  'cg_aeo_schema_audit',
  'cg_aeo_quality_checks',
] as const;

export type AeoTable = (typeof AEO_TABLES)[number];

export type PromptCategory = (typeof PROMPT_CATEGORIES)[number];
export type PromptIntent = (typeof PROMPT_INTENTS)[number];
export type ResponseState = (typeof RESPONSE_STATES)[number];
export type Sentiment = (typeof SENTIMENTS)[number];
export type RunSource = (typeof RUN_SOURCES)[number];
export type DomainType = (typeof DOMAIN_TYPES)[number];
export type QualityCategory = (typeof QUALITY_CATEGORIES)[number];
export type QualityResult = (typeof QUALITY_RESULTS)[number];

export function isEngineId(value: string): value is EngineId {
  return (ENGINE_IDS as readonly string[]).includes(value);
}

export function isManualOnly(value: string): boolean {
  return (MANUAL_ONLY as readonly string[]).includes(value);
}

export function engineMark(id: EngineId): string {
  return ENGINES.find((engine) => engine.id === id)?.mark ?? id;
}

export function engineLabel(id: EngineId): string {
  return ENGINES.find((engine) => engine.id === id)?.label ?? id;
}
