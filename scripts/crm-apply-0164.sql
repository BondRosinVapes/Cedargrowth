-- Apply 0164 as one transaction. Prepared only. Do not apply from CI.
-- Needs crm_accounts. Needs Gary's approval before any hosted apply.

begin;

\ir ../supabase/migrations/0164_crm_rep_territories.sql

commit;
