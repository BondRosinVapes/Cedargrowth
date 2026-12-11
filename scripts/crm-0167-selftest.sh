#!/bin/sh
# Proves 0167 on a throwaway LOCAL database only. Never touches hosted SQL.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=crm_0167_selftest
run() { sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -q "$@"; }
q() { run -tA -c "$1"; }
fail() { echo "FAIL: $1"; sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null; exit 1; }

sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB};" >/dev/null 2>&1
sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "create database ${DB};" >/dev/null
run -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if; if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if; if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if; end \$\$;" >/dev/null
run -c "create extension if not exists pgcrypto;" >/dev/null

run -f "${ROOT}/scripts/crm-apply-0167.sql" >/tmp/crm-0167-apply.log 2>&1 || { cat /tmp/crm-0167-apply.log; fail '0167 did not apply'; }
echo 'ok: 0167 applies'
set +e
run -f "${ROOT}/scripts/crm-apply-0167.sql" >/tmp/crm-0167-twice.log 2>&1
TWICE=$?
set -e
if [ "$TWICE" -eq 0 ] || ! grep -q 'already applied' /tmp/crm-0167-twice.log; then fail '0167 applied twice'; fi
echo 'ok: 0167 refuses to apply twice'

[ "$(q "select count(*) from public.crm_producers")" = '0' ] || fail 'rows were loaded by the migration'
[ "$(q "select relforcerowsecurity from pg_class where oid = 'public.crm_producers'::regclass")" = 't' ] || fail 'RLS is not forced'
[ "$(q "select count(*) from information_schema.role_table_grants where table_name = 'crm_producers' and grantee in ('anon','authenticated','PUBLIC')")" = '0' ] || fail 'anon or authenticated has a grant'
[ "$(q "select has_table_privilege('service_role', 'public.crm_producers', 'delete')")" = 'f' ] || fail 'service_role can delete'
echo 'ok: server only, no rows, no delete'

q "insert into public.crm_producers (license_number, license_type, license_status, entity_name, county) values ('OCM-CULT-1', 'cultivator', 'Active', 'Farm One', 'Ulster')" >/dev/null
set +e
q "insert into public.crm_producers (license_number, license_type, license_status, entity_name) values ('OCM-CULT-1', 'cultivator', 'Active', 'Farm One again')" >/dev/null 2>&1
DUP=$?
q "insert into public.crm_producers (license_number, license_type, license_status, entity_name) values ('OCM-RET-1', 'retail', 'Active', 'A store')" >/dev/null 2>&1
RETAIL=$?
set -e
[ "$DUP" -ne 0 ] || fail 'a license number loaded twice'
[ "$RETAIL" -ne 0 ] || fail 'a retail license was accepted'
q "update public.crm_producers set address = '12 Farm Rd', city = 'Kingston', updated_by = 'ben@cedargrowthco.com' where license_number = 'OCM-CULT-1'" >/dev/null
echo 'ok: one row per license, only the four producer types, address can be filled in'

run -f "${ROOT}/scripts/crm-rollback-0167.sql" >/tmp/crm-0167-rollback.log 2>&1 || { cat /tmp/crm-0167-rollback.log; fail 'rollback failed'; }
[ "$(q "select to_regclass('public.crm_producers') is null")" = 't' ] || fail 'table still exists'
[ "$(q "select address from public.crm_producers_0167_backup")" = '12 Farm Rd' ] || fail 'backup lost the address'
echo 'ok: rollback keeps the rows and addresses in a backup'

sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB};" >/dev/null
echo 'crm 0167 selftest passed'
