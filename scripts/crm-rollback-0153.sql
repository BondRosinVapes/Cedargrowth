-- Manual rollback for 0153. Run only if 0153 must be removed, after a backup
-- (this deletes every threshold version, sign-off, opportunity acknowledgement
-- and sign-in attempt row).
-- psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0153.sql

begin;

drop function if exists public.crm_signin_rate_hit(text, integer, integer);
drop function if exists public.crm_opportunity_ack(text, text);
drop function if exists public.crm_opportunity_acks_for(text[]);
drop function if exists public.crm_threshold_decide(integer, text, text, text);
drop function if exists public.crm_threshold_propose(jsonb, text, text);
drop function if exists public.crm_threshold_state();
drop table if exists public.crm_signin_attempts;
drop table if exists public.crm_opportunity_acks;
drop table if exists public.crm_threshold_signoffs;
drop table if exists public.crm_threshold_versions;
drop function if exists public.crm_signoff_refuse_change();

commit;
