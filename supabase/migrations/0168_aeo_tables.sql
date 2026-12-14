-- 0168: CedarGrowth answer engine tables.
-- FILE ONLY. Do not apply from CI.
-- Apply by hand, as one transaction, after Gary's go:
--   psql -v ON_ERROR_STOP=1 -f scripts/aeo-apply-0168.sql
-- Rollback: scripts/aeo-rollback-0168.sql
-- Hosted history version: not applied. Record it on this line when the release owner applies the file.
-- Needs pgcrypto (gen_random_uuid), which the CedarGrowth database already has.
-- Server only. No brand column: these tables live in the CedarGrowth project.
-- Reads and writes go through the server after the admin page gate.
-- service_role may select, insert, and update. It may not delete.
-- anon, PUBLIC, and authenticated have no rights. RLS is enabled and forced.
-- There is no policy, so a role that does not bypass RLS sees nothing.

do $$
begin
  if to_regclass('public.cg_aeo_prompts') is not null
     or to_regclass('public.cg_aeo_ai_runs') is not null
     or to_regclass('public.cg_aeo_citation_domains') is not null
     or to_regclass('public.cg_aeo_schema_audit') is not null
     or to_regclass('public.cg_aeo_quality_checks') is not null then
    raise exception '0168 is already applied.';
  end if;
end
$$;

create table public.cg_aeo_prompts (
  id text primary key check (char_length(id) between 1 and 40),
  prompt text not null check (char_length(prompt) between 1 and 2000),
  category text not null check (category in ('brand', 'category', 'comparison', 'local', 'explainer')),
  intent text not null check (intent in ('buyer', 'research')),
  competitors_expected text[] not null default '{}',
  active boolean not null default true,
  added_by text not null check (char_length(added_by) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.cg_aeo_prompts is 'Approved answer-engine prompts. Server only. Empty until a prompt set is approved and posted.';

create table public.cg_aeo_ai_runs (
  id uuid primary key default gen_random_uuid(),
  engine text not null,
  model text not null check (char_length(model) between 1 and 80),
  prompt_id text not null references public.cg_aeo_prompts (id),
  run_at timestamptz not null,
  web_search_on boolean not null default true,
  response_state text not null check (response_state in ('answered', 'hedged', 'refused', 'no_ai_answer', 'error')),
  refused boolean generated always as (response_state = 'refused') stored,
  mentioned boolean,
  position integer check (position is null or position >= 1),
  brands_named text[] not null default '{}',
  sentiment text not null check (sentiment in ('positive', 'neutral', 'negative', 'not_applicable')),
  answer_excerpt text check (answer_excerpt is null or char_length(answer_excerpt) <= 1000),
  cited_urls text[] not null default '{}',
  source text not null check (source in ('api', 'manual')),
  changed_since_last boolean,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cg_aeo_ai_runs_engine check (engine in ('chatgpt', 'google_ai_overviews', 'google_ai_mode', 'gemini', 'perplexity', 'claude', 'microsoft_copilot', 'grok', 'meta_ai', 'deepseek')),
  constraint cg_aeo_ai_runs_natural unique (engine, prompt_id, run_at),
  constraint cg_aeo_ai_runs_manual_only check (
    engine not in ('google_ai_overviews', 'google_ai_mode', 'microsoft_copilot', 'meta_ai')
    or source = 'manual'
  ),
  constraint cg_aeo_ai_runs_mentioned_closed check (
    response_state not in ('refused', 'error', 'no_ai_answer')
    or mentioned is null
  )
);

comment on table public.cg_aeo_ai_runs is 'One stored answer from one engine to one prompt at one time. Server only. refused is generated from response_state.';

create table public.cg_aeo_citation_domains (
  domain text not null check (char_length(domain) between 1 and 200),
  period text not null check (char_length(period) between 1 and 16),
  engine text not null,
  citations integer not null check (citations >= 0),
  prompts_cited_for integer not null check (prompts_cited_for >= 0),
  mentions_cedargrowth boolean,
  domain_type text not null check (domain_type in ('brand', 'listing', 'regulator', 'trade_press', 'news', 'community', 'reference', 'other')),
  outreach_candidate boolean not null default false,
  constraint cg_aeo_citation_domains_engine check (engine in ('chatgpt', 'google_ai_overviews', 'google_ai_mode', 'gemini', 'perplexity', 'claude', 'microsoft_copilot', 'grok', 'meta_ai', 'deepseek', 'all')),
  primary key (domain, period, engine)
);

comment on table public.cg_aeo_citation_domains is 'Citation counts per source domain, period, and engine. Period length is capped. The format is not checked. Server only.';

create table public.cg_aeo_schema_audit (
  id uuid primary key default gen_random_uuid(),
  url text not null check (char_length(url) between 1 and 500),
  checked_at timestamptz not null,
  http_status integer check (http_status is null or http_status between 100 and 599),
  robots_txt_allowed boolean,
  in_sitemap boolean,
  schema_valid boolean,
  llms_txt_present boolean,
  answer_first boolean,
  x_robots_tag text check (x_robots_tag is null or char_length(x_robots_tag) <= 200),
  meta_robots text check (meta_robots is null or char_length(meta_robots) <= 200),
  jsonld_types text[] not null default '{}',
  updated_date_shown date,
  notes text check (notes is null or char_length(notes) <= 2000),
  constraint cg_aeo_schema_audit_natural unique (url, checked_at)
);

comment on table public.cg_aeo_schema_audit is 'Page crawl and structured-data checks. Stored for a later screen. Server only.';

create table public.cg_aeo_quality_checks (
  id uuid primary key default gen_random_uuid(),
  article_id text not null check (char_length(article_id) between 1 and 80),
  check_id smallint not null check (check_id between 1 and 32767),
  category text not null check (category in ('aeo', 'compliance', 'house_voice')),
  check_name text not null check (char_length(check_name) between 1 and 120),
  result text not null check (result in ('pass', 'fail', 'not_applicable')),
  note text check (note is null or char_length(note) <= 1000),
  checked_by text not null check (char_length(checked_by) between 1 and 80),
  checked_at timestamptz not null,
  constraint cg_aeo_quality_checks_natural unique (article_id, check_id, checked_at)
);

comment on table public.cg_aeo_quality_checks is 'Content checks against answer-engine, compliance, and house-voice rules. Stored for a later screen. Server only.';

alter table public.cg_aeo_prompts enable row level security;
alter table public.cg_aeo_prompts force row level security;
revoke all on table public.cg_aeo_prompts from public, anon, authenticated, service_role;
grant select, insert, update on table public.cg_aeo_prompts to service_role;

alter table public.cg_aeo_ai_runs enable row level security;
alter table public.cg_aeo_ai_runs force row level security;
revoke all on table public.cg_aeo_ai_runs from public, anon, authenticated, service_role;
grant select, insert, update on table public.cg_aeo_ai_runs to service_role;

alter table public.cg_aeo_citation_domains enable row level security;
alter table public.cg_aeo_citation_domains force row level security;
revoke all on table public.cg_aeo_citation_domains from public, anon, authenticated, service_role;
grant select, insert, update on table public.cg_aeo_citation_domains to service_role;

alter table public.cg_aeo_schema_audit enable row level security;
alter table public.cg_aeo_schema_audit force row level security;
revoke all on table public.cg_aeo_schema_audit from public, anon, authenticated, service_role;
grant select, insert, update on table public.cg_aeo_schema_audit to service_role;

alter table public.cg_aeo_quality_checks enable row level security;
alter table public.cg_aeo_quality_checks force row level security;
revoke all on table public.cg_aeo_quality_checks from public, anon, authenticated, service_role;
grant select, insert, update on table public.cg_aeo_quality_checks to service_role;
