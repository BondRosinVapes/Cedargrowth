-- Apply 0153 as one transaction. Prepared only. Do not apply from CI.
-- Apply only after review and Gary's call. 0150 must already be applied.

begin;

\ir ../supabase/migrations/0153_crm_signoff_alerts_signin_rate.sql

commit;
