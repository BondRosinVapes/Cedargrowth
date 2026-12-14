#!/bin/sh
# Proves 0166 on a throwaway LOCAL database only. Never touches hosted SQL.
# Layers 0157 and 0158 the way production does, so authenticated really has
# INSERT and UPDATE, then applies 0169 and shows that a rep can no longer
# write payment_terms or contacts. The old stub revoked authenticated first,
# so it never saw the hole.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=crm_0166_selftest
run() { sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -q "$@"; }
q() { run -tA -c "$1"; }
fail() { echo "FAIL: $1"; sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null; exit 1; }

sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB};" >/dev/null 2>&1
sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "create database ${DB};" >/dev/null
run -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if; if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if; if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if; end \$\$;" >/dev/null
run <<'SQL' >/dev/null
create schema if not exists auth;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select case when coalesce(current_setting('request.jwt.claims', true), '') = '' then '{}'::jsonb
              else current_setting('request.jwt.claims', true)::jsonb end
$$;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.jwt() to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
create table auth.users (
  id uuid primary key,
  email text,
  email_confirmed_at timestamptz
);
alter table auth.users enable row level security;
alter table auth.users force row level security;
create table public.crm_accounts (
  id uuid primary key,
  brand text not null,
  assigned_rep text,
  display_name text not null,
  status text not null default 'prospect',
  notes text not null default '',
  created_by text not null default 'test',
  updated_by text not null default 'test'
);
create table public.crm_sales_memberships (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null,
  brand text not null,
  desk_role text not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.crm_accounts enable row level security;
alter table public.crm_accounts force row level security;
alter table public.crm_sales_memberships enable row level security;
alter table public.crm_sales_memberships force row level security;
SQL

run -f "${ROOT}/supabase/migrations/0157_crm_sales_portal_field.sql" >/tmp/crm-0166-0157.log 2>&1 || { cat /tmp/crm-0166-0157.log; fail '0157 did not apply'; }
run -f "${ROOT}/scripts/crm-apply-0158.sql" >/tmp/crm-0166-0158.log 2>&1 || { cat /tmp/crm-0166-0158.log; fail '0158 did not apply'; }
echo 'ok: 0158 is layered, so authenticated is granted like production'

REP1=11111111-1111-4111-8111-111111111111
A1=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1
A2=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2
A3=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3
run <<SQL >/dev/null
insert into auth.users (id, email, email_confirmed_at) values
  ('${REP1}', 'rep1@cedargrowthco.com', now());
insert into public.crm_sales_memberships (auth_user_id, brand, desk_role) values
  ('${REP1}', 'cedargrowth', 'salesperson');
insert into public.crm_accounts (id, brand, assigned_rep, display_name) values
  ('${A1}', 'cedargrowth', 'rep1@cedargrowthco.com', 'Own Store'),
  ('${A2}', 'cedargrowth', 'rep1@cedargrowthco.com', 'Second Store'),
  ('${A3}', 'cedargrowth', 'rep1@cedargrowthco.com', 'Third Store');
insert into public.crm_account_field (account_id, updated_by) values
  ('${A1}', 'nick@cedargrowthco.com'),
  ('${A2}', 'nick@cedargrowthco.com'),
  ('${A3}', 'gary@cedargrowthco.com');
insert into public.crm_portal_contacts (account_id, name, created_by) values
  ('${A1}', 'Buyer One', 'rep1@cedargrowthco.com');
SQL

run -f "${ROOT}/scripts/crm-apply-0166.sql" >/tmp/crm-0166-apply.log 2>&1 || { cat /tmp/crm-0166-apply.log; fail '0166 did not apply'; }
echo 'ok: 0166 applies'
set +e
run -f "${ROOT}/scripts/crm-apply-0166.sql" >/tmp/crm-0166-twice.log 2>&1
TWICE=$?
set -e
if [ "$TWICE" -eq 0 ] || ! grep -q 'already applied' /tmp/crm-0166-twice.log; then fail '0166 applied twice'; fi
echo 'ok: 0166 refuses to apply twice'

[ "$(q "select count(*) from public.crm_account_field where payment_terms is null")" = '3' ] || fail 'existing rows did not start as not set'
q "update public.crm_account_field set payment_terms = 'prepaid' where updated_by = 'gary@cedargrowthco.com'" >/dev/null
q "update public.crm_account_field set payment_terms = 'cod' where account_id = '${A1}'" >/dev/null
set +e
q "update public.crm_account_field set payment_terms = 'net_60'" >/dev/null 2>&1
BAD=$?
set -e
[ "$BAD" -ne 0 ] || fail 'net_60 was accepted'
echo 'ok: only prepaid, net_15, net_30 and cod are accepted'

[ "$(q "select relforcerowsecurity from pg_class where oid = 'public.crm_account_field'::regclass")" = 't' ] || fail 'RLS is not forced'
[ "$(q "select has_table_privilege('authenticated', 'public.crm_account_field', 'update')")" = 't' ] || fail '0158 grant is missing, so this test is not production-like'
echo 'ok: after 0158 and 0166, authenticated can still update the field table'

# The hole 0166's old stub hid: a rep who owns the store can set payment_terms.
run <<SQL >/dev/null
set role authenticated;
select set_config('request.jwt.claims', '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}', false);
update public.crm_account_field
set payment_terms = 'net_15', updated_by = 'rep1@cedargrowthco.com'
where account_id = '${A2}';
SQL
[ "$(q "select payment_terms from public.crm_account_field where account_id = '${A2}'")" = 'net_15' ] || fail 'rep could not write payment_terms before 0169, so the layered grant was not real'
echo 'ok: before 0169 a rep can write payment_terms'

run -f "${ROOT}/scripts/crm-apply-0169.sql" >/tmp/crm-0166-0169.log 2>&1 || { cat /tmp/crm-0166-0169.log; fail '0169 did not apply on top of 0166'; }
set +e
run <<SQL >/tmp/crm-0166-rep-write.log 2>&1
set role authenticated;
select set_config('request.jwt.claims', '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}', false);
update public.crm_account_field
set payment_terms = 'net_30', updated_by = 'rep1@cedargrowthco.com'
where account_id = '${A2}';
SQL
REP_WRITE=$?
set -e
[ "$REP_WRITE" -ne 0 ] || fail 'rep updated payment_terms after 0169'
[ "$(q "select payment_terms from public.crm_account_field where account_id = '${A2}'")" = 'net_15' ] || fail 'payment_terms changed after the refused write'
[ "$(q "select has_column_privilege('authenticated', 'public.crm_account_field', 'payment_terms', 'UPDATE')")" = 'f' ] || fail 'authenticated can still update payment_terms'
[ "$(q "select has_column_privilege('authenticated', 'public.crm_portal_contacts', 'created_by', 'UPDATE')")" = 'f' ] || fail 'authenticated can still update created_by'
[ "$(q "select has_table_privilege('authenticated', 'public.crm_account_field', 'select')")" = 't' ] || fail 'authenticated lost select on field rows'
echo 'ok: 0169 closes the payment_terms and created_by write hole'

SEEN=$(run -tA -c "set role authenticated; select count(*) from (select set_config('request.jwt.claims', '{\"email\":\"rep1@cedargrowthco.com\",\"sub\":\"${REP1}\"}', false)) cfg, public.crm_account_field;")
[ "$SEEN" = '3' ] || fail "rep select after 0169: ${SEEN}"
echo 'ok: a rep can still read field rows'

run <<SQL >/dev/null
set role service_role;
update public.crm_account_field set payment_terms = 'net_30', updated_by = 'gary@cedargrowthco.com' where account_id = '${A2}';
SQL
[ "$(q "select payment_terms from public.crm_account_field where account_id = '${A2}'")" = 'net_30' ] || fail 'service role could not set payment terms'
echo 'ok: the service role can still set payment terms'

run -f "${ROOT}/scripts/crm-rollback-0166.sql" >/tmp/crm-0166-rollback.log 2>&1 || { cat /tmp/crm-0166-rollback.log; fail 'rollback failed'; }
[ "$(q "select count(*) from information_schema.columns where table_name = 'crm_account_field' and column_name = 'payment_terms'")" = '0' ] || fail 'column still exists'
# prepaid on A3, cod on A1, net_15 then net_30 on A2: three set terms.
[ "$(q "select count(*) from public.crm_account_field_0166_backup")" = '3' ] || fail 'backup did not keep the set terms'
echo 'ok: rollback keeps the set terms and drops the column'

sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB};" >/dev/null
echo 'crm 0166 selftest passed'
