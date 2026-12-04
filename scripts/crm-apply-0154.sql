-- Apply 0154 as one transaction. Prepared only. Do not apply from CI.
-- Apply only after review and Gary's call. 0150 must already be applied.

begin;

\ir ../supabase/migrations/0154_crm_sales_targets.sql

commit;
