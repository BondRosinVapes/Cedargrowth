#!/bin/sh
# Proves 0169 on a throwaway LOCAL database only. Never touches hosted SQL.
# Layers 0157, 0158 and 0166 the way production does, then checks that
# authenticated can still read and can no longer insert or update either table.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=crm_0169_selftest
run() { sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -q "$@"; }
q() { run -tA -c "$1"; }
fail() { echo "FAIL: $1"; sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null; exit 1; }
must_fail() {
  label=$1
  set +e
  run -f /tmp/crm-0169-stmt.sql >/tmp/crm-0169-try.log 2>&1
  code=$?
  set -e
  [ "$code" -ne 0 ] || fail "${label} succeeded"
  echo "ok: $label"
}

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

run -f "${ROOT}/supabase/migrations/0157_crm_sales_portal_field.sql" >/tmp/crm-0169-0157.log 2>&1 || { cat /tmp/crm-0169-0157.log; fail '0157 did not apply'; }
run -f "${ROOT}/scripts/crm-apply-0158.sql" >/tmp/crm-0169-0158.log 2>&1 || { cat /tmp/crm-0169-0158.log; fail '0158 did not apply'; }
run -f "${ROOT}/scripts/crm-apply-0166.sql" >/tmp/crm-0169-0166.log 2>&1 || { cat /tmp/crm-0169-0166.log; fail '0166 did not apply'; }

REP1=11111111-1111-4111-8111-111111111111
A1=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1
run <<SQL >/dev/null
insert into auth.users (id, email, email_confirmed_at) values ('${REP1}', 'rep1@cedargrowthco.com', now());
insert into public.crm_sales_memberships (auth_user_id, brand, desk_role) values ('${REP1}', 'cedargrowth', 'salesperson');
insert into public.crm_accounts (id, brand, assigned_rep, display_name) values ('${A1}', 'cedargrowth', 'rep1@cedargrowthco.com', 'Own Store');
insert into public.crm_account_field (account_id, updated_by) values ('${A1}', 'rep1@cedargrowthco.com');
insert into public.crm_portal_contacts (account_id, name, created_by) values ('${A1}', 'Buyer One', 'rep1@cedargrowthco.com');
SQL

run -f "${ROOT}/scripts/crm-apply-0169.sql" >/tmp/crm-0169-apply.log 2>&1 || { cat /tmp/crm-0169-apply.log; fail '0169 did not apply'; }
echo 'ok: 0169 applies after 0158 and 0166'
set +e
run -f "${ROOT}/scripts/crm-apply-0169.sql" >/tmp/crm-0169-twice.log 2>&1
TWICE=$?
set -e
if [ "$TWICE" -eq 0 ] || ! grep -q 'already applied' /tmp/crm-0169-twice.log; then fail '0169 applied twice'; fi
echo 'ok: 0169 refuses to apply twice'

[ "$(q "select has_table_privilege('authenticated', 'public.crm_account_field', 'insert')")" = 'f' ] || fail 'authenticated can insert field rows'
[ "$(q "select has_table_privilege('authenticated', 'public.crm_account_field', 'update')")" = 'f' ] || fail 'authenticated can update field rows'
[ "$(q "select has_table_privilege('authenticated', 'public.crm_portal_contacts', 'insert')")" = 'f' ] || fail 'authenticated can insert contacts'
[ "$(q "select has_table_privilege('authenticated', 'public.crm_portal_contacts', 'update')")" = 'f' ] || fail 'authenticated can update contacts'
[ "$(q "select has_table_privilege('authenticated', 'public.crm_account_field', 'select')")" = 't' ] || fail 'authenticated lost field select'
[ "$(q "select has_table_privilege('authenticated', 'public.crm_portal_contacts', 'select')")" = 't' ] || fail 'authenticated lost contact select'
[ "$(q "select has_table_privilege('service_role', 'public.crm_account_field', 'update')")" = 't' ] || fail 'service role lost field update'
[ "$(q "select has_table_privilege('anon', 'public.crm_account_field', 'select')")" = 'f' ] || fail 'anon can read field rows'
echo 'ok: grants match the revoke'

cat > /tmp/crm-0169-stmt.sql <<SQL
set role authenticated;
select set_config('request.jwt.claims', '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}', false);
update public.crm_account_field set payment_terms = 'prepaid', updated_by = 'rep1@cedargrowthco.com' where account_id = '${A1}';
SQL
must_fail 'a rep cannot update payment_terms'

cat > /tmp/crm-0169-stmt.sql <<SQL
set role authenticated;
select set_config('request.jwt.claims', '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}', false);
insert into public.crm_account_field (account_id, updated_by, payment_terms) values ('${A1}', 'rep1@cedargrowthco.com', 'cod');
SQL
must_fail 'a rep cannot insert a field row'

cat > /tmp/crm-0169-stmt.sql <<SQL
set role authenticated;
select set_config('request.jwt.claims', '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}', false);
update public.crm_portal_contacts set created_by = 'gary@cedargrowthco.com' where account_id = '${A1}';
SQL
must_fail 'a rep cannot change created_by'

cat > /tmp/crm-0169-stmt.sql <<SQL
set role authenticated;
select set_config('request.jwt.claims', '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}', false);
insert into public.crm_portal_contacts (account_id, name, created_by) values ('${A1}', 'Extra', 'rep1@cedargrowthco.com');
SQL
must_fail 'a rep cannot insert a contact'

SEEN=$(run -tA -c "set role authenticated; select count(*) from (select set_config('request.jwt.claims', '{\"email\":\"rep1@cedargrowthco.com\",\"sub\":\"${REP1}\"}', false)) cfg, public.crm_account_field;")
[ "$SEEN" = '1' ] || fail "rep field select: ${SEEN}"
CONTACTS=$(run -tA -c "set role authenticated; select count(*) from (select set_config('request.jwt.claims', '{\"email\":\"rep1@cedargrowthco.com\",\"sub\":\"${REP1}\"}', false)) cfg, public.crm_portal_contacts;")
[ "$CONTACTS" = '1' ] || fail "rep contact select: ${CONTACTS}"
echo 'ok: a rep can still read their field row and contact'

run <<SQL >/dev/null
set role service_role;
update public.crm_account_field set payment_terms = 'net_30', updated_by = 'gary@cedargrowthco.com' where account_id = '${A1}';
SQL
[ "$(q "select payment_terms from public.crm_account_field where account_id = '${A1}'")" = 'net_30' ] || fail 'service role could not set payment terms'
echo 'ok: the service role still writes payment terms'

[ "$(q "select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'crm_account_field' and column_name in ('discount_percent', 'wholesale_price_cents')")" = '2' ] || fail 'discount and wholesale columns are missing'
[ "$(q "select has_column_privilege('authenticated', 'public.crm_account_field', 'discount_percent', 'update')")" = 'f' ] || fail 'authenticated can update discount_percent'
[ "$(q "select has_column_privilege('authenticated', 'public.crm_account_field', 'wholesale_price_cents', 'update')")" = 'f' ] || fail 'authenticated can update wholesale_price_cents'
echo 'ok: discount and wholesale price exist and authenticated cannot write them'

cat > /tmp/crm-0169-stmt.sql <<SQL
set role authenticated;
select set_config('request.jwt.claims', '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}', false);
update public.crm_account_field set discount_percent = 10, wholesale_price_cents = 4500, updated_by = 'rep1@cedargrowthco.com' where account_id = '${A1}';
SQL
must_fail 'a rep cannot update discount or wholesale price directly'

cat > /tmp/crm-0169-stmt.sql <<SQL
set role service_role;
update public.crm_account_field set discount_percent = 101 where account_id = '${A1}';
SQL
must_fail 'a discount over 100 is refused'

run <<SQL >/dev/null
set role service_role;
update public.crm_account_field set discount_percent = 12.5, wholesale_price_cents = 4550, updated_by = 'gary@cedargrowthco.com' where account_id = '${A1}';
SQL
[ "$(q "select discount_percent = 12.5 and wholesale_price_cents = 4550 from public.crm_account_field where account_id = '${A1}'")" = 't' ] || fail 'service role could not set discount and wholesale price'
echo 'ok: the service role still writes discount and wholesale price'

run -f "${ROOT}/scripts/crm-rollback-0169.sql" >/tmp/crm-0169-rollback.log 2>&1 || { cat /tmp/crm-0169-rollback.log; fail 'rollback failed'; }
[ "$(q "select has_table_privilege('authenticated', 'public.crm_account_field', 'update')")" = 't' ] || fail 'rollback did not restore field update'
[ "$(q "select has_table_privilege('authenticated', 'public.crm_portal_contacts', 'insert')")" = 't' ] || fail 'rollback did not restore contact insert'
echo 'ok: rollback restores the 0158 grants'
[ "$(q "select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'crm_account_field' and column_name in ('discount_percent', 'wholesale_price_cents')")" = '0' ] || fail 'rollback left the pricing columns'
echo 'ok: rollback drops discount and wholesale price'

run <<SQL >/dev/null
set role authenticated;
select set_config('request.jwt.claims', '{"email":"rep1@cedargrowthco.com","sub":"${REP1}"}', false);
update public.crm_account_field set payment_terms = 'cod', updated_by = 'rep1@cedargrowthco.com' where account_id = '${A1}';
SQL
[ "$(q "select payment_terms from public.crm_account_field where account_id = '${A1}'")" = 'cod' ] || fail 'rollback did not let the rep write again'
echo 'ok: after rollback a rep can write payment_terms again'

set +e
run -f "${ROOT}/scripts/crm-rollback-0169.sql" >/tmp/crm-0169-rollback-twice.log 2>&1
AGAIN=$?
set -e
if [ "$AGAIN" -eq 0 ] || ! grep -q 'not applied' /tmp/crm-0169-rollback-twice.log; then fail 'rollback ran twice'; fi
echo 'ok: rollback refuses to run twice'

sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB};" >/dev/null
echo 'crm 0169 selftest passed'
