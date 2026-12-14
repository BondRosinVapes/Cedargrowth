-- FILE ONLY. Do not apply from CI.
-- Apply by hand, as one transaction, after Gary's go:
--   psql -v ON_ERROR_STOP=1 -f scripts/aeo-apply-0168.sql
-- Rollback: scripts/aeo-rollback-0168.sql

begin;

\ir ../supabase/migrations/0168_aeo_tables.sql

commit;
