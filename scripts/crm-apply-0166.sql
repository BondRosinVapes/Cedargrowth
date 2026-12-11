-- Apply 0166 as one transaction. Prepared only. Do not apply from CI.
-- Needs 0157. Needs Gary's approval before any hosted apply.

begin;

-- 0166: payment terms per store (Gary, Dec 10 2026).
-- Apply as one transaction: psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-apply-0166.sql
-- Rollback: scripts/crm-rollback-0166.sql
-- crm_account_field.payment_terms: prepaid, net_15, net_30 or cod. Null means
-- not set. The sales manager and admins set it in the Sales portal; routes
-- built from a drafted plan put the best payers first. Server only, like the
-- rest of crm_account_field: RLS stays forced and only service_role is granted.
-- No grants or policies change.

do $$
begin
  if to_regclass('public.crm_account_field') is null then
    raise exception '0166 needs 0157 (crm_account_field).';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'crm_account_field' and column_name = 'payment_terms'
  ) then
    raise exception '0166 is already applied.';
  end if;
end
$$;

alter table public.crm_account_field
  add column payment_terms text check (payment_terms is null or payment_terms in ('prepaid', 'net_15', 'net_30', 'cod'));

comment on column public.crm_account_field.payment_terms is 'How the store pays: prepaid, net_15, net_30 or cod. Null is not set. Set by the sales manager or an admin.';

commit;
