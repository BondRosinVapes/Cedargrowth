-- Apply 0161 as one transaction. Prepared only. Do not apply from CI.
-- Needs 0150. Needs Gary's approval before any hosted apply.

begin;

\ir ../supabase/migrations/0161_crm_store_prerolls_market.sql

commit;
