-- Manual rollback for 0154. Run only if 0154 must be removed, after a backup
-- (this deletes every target and metric choice).
-- psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0154.sql

begin;

drop function if exists public.crm_target_set(text, text, text, date, bigint, text);
drop function if exists public.crm_target_choose_metric(text, text);
drop function if exists public.crm_targets_state(text, date);
drop function if exists public.crm_target_row(public.crm_sales_targets);
drop table if exists public.crm_sales_targets;
drop table if exists public.crm_target_metric_choices;
drop function if exists public.crm_target_choices_append_only();

commit;
