-- Apply 0152 as one transaction. Prepared only. Do not apply from CI.
-- Apply only after review and Gary's call. Independent of 0150 and 0151.

begin;

\ir ../supabase/migrations/0152_crm_purchasing_inquiries.sql

commit;
