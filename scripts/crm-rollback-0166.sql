-- Manual rollback for 0166. Copies the payment terms into a backup table,
-- then drops the column.
--   psql -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0166.sql

begin;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'crm_account_field' and column_name = 'payment_terms'
  ) then
    raise exception '0166 is not applied.';
  end if;
  if to_regclass('public.crm_account_field_0166_backup') is not null then
    raise exception '0166 backup table already exists.';
  end if;
end $$;

create table public.crm_account_field_0166_backup as
  select account_id, payment_terms, updated_by, updated_at from public.crm_account_field where payment_terms is not null;
alter table public.crm_account_field_0166_backup enable row level security;
alter table public.crm_account_field_0166_backup force row level security;
revoke all on table public.crm_account_field_0166_backup from public, anon, authenticated, service_role;

alter table public.crm_account_field drop column payment_terms;

commit;
