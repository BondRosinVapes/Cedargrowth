-- Apply 0150 as one transaction. Prepared only. Do not apply from CI.
-- Apply only after LITMUS, SENTINEL, VERNIER and Gary approve the merge.
-- 0120 through 0142 must already be applied and are not included.

begin;

\ir ../supabase/migrations/0150_crm_sales_portal_slice1.sql

commit;
