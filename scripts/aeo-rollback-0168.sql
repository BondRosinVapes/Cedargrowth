-- FILE ONLY. Do not apply from CI.
-- Drops the five cg_aeo_ tables. Use only before stored rows matter.
--   psql -v ON_ERROR_STOP=1 -f scripts/aeo-rollback-0168.sql

begin;

do $$
begin
  if to_regclass('public.cg_aeo_prompts') is null
     and to_regclass('public.cg_aeo_ai_runs') is null
     and to_regclass('public.cg_aeo_citation_domains') is null
     and to_regclass('public.cg_aeo_schema_audit') is null
     and to_regclass('public.cg_aeo_quality_checks') is null then
    raise exception '0168 is not applied.';
  end if;
end
$$;

drop table if exists public.cg_aeo_ai_runs;
drop table if exists public.cg_aeo_citation_domains;
drop table if exists public.cg_aeo_schema_audit;
drop table if exists public.cg_aeo_quality_checks;
drop table if exists public.cg_aeo_prompts;

commit;
