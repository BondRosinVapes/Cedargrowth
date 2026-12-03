-- Apply 0151 as one transaction. Prepared only. Do not apply from CI.
-- Apply only after review and Gary's call. 0142 and 0150 must already be applied.

begin;

\ir ../supabase/migrations/0151_hoodie_uploader_not_approver.sql

commit;
