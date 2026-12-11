#!/bin/sh
# Proves 0166 on a throwaway LOCAL database only. Never touches hosted SQL.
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
create extension if not exists pgcrypto;
create table public.crm_account_field (
  account_id uuid primary key default gen_random_uuid(),
  brand text not null default 'cedargrowth',
  updated_by text not null,
  updated_at timestamptz not null default now()
);
alter table public.crm_account_field enable row level security;
alter table public.crm_account_field force row level security;
revoke all on table public.crm_account_field from public, anon, authenticated;
grant select, insert, update on table public.crm_account_field to service_role;
insert into public.crm_account_field (updated_by) values ('nick@cedargrowthco.com'), ('nick@cedargrowthco.com'), ('gary@cedargrowthco.com');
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
q "update public.crm_account_field set payment_terms = 'cod' where account_id = (select account_id from public.crm_account_field where payment_terms is null limit 1)" >/dev/null
set +e
q "update public.crm_account_field set payment_terms = 'net_60'" >/dev/null 2>&1
BAD=$?
set -e
[ "$BAD" -ne 0 ] || fail 'net_60 was accepted'
echo 'ok: only prepaid, net_15, net_30 and cod are accepted'

[ "$(q "select relforcerowsecurity from pg_class where oid = 'public.crm_account_field'::regclass")" = 't' ] || fail 'RLS is not forced'
[ "$(q "select count(*) from information_schema.role_table_grants where table_name = 'crm_account_field' and grantee in ('anon','authenticated','PUBLIC')")" = '0' ] || fail 'anon or authenticated has a grant'
echo 'ok: RLS stays forced and the table stays server only'

run -f "${ROOT}/scripts/crm-rollback-0166.sql" >/tmp/crm-0166-rollback.log 2>&1 || { cat /tmp/crm-0166-rollback.log; fail 'rollback failed'; }
[ "$(q "select count(*) from information_schema.columns where table_name = 'crm_account_field' and column_name = 'payment_terms'")" = '0' ] || fail 'column still exists'
[ "$(q "select count(*) from public.crm_account_field_0166_backup")" = '2' ] || fail 'backup did not keep the 2 set terms'
echo 'ok: rollback keeps the 2 set terms and drops the column'

sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB};" >/dev/null
echo 'crm 0166 selftest passed'
