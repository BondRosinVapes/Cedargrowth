-- Apply 0157 as one transaction. Prepared only. Do not apply from CI.
-- Needs crm_accounts (0120 and later). No seed.

begin;

\ir ../supabase/migrations/0157_crm_sales_portal_field.sql

commit;
