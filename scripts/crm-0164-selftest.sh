#!/bin/sh
# Proves 0164 on a throwaway LOCAL database only. Never touches hosted SQL.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=crm_0164_selftest
run() { sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -q "$@"; }
q() { run -tA -c "$1"; }
fail() { echo "FAIL: $1"; sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null; exit 1; }

sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB};" >/dev/null 2>&1
sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "create database ${DB};" >/dev/null
run -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if; if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if; if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if; end \$\$;" >/dev/null
run <<'SQL' >/dev/null
create extension if not exists pgcrypto;
create table public.crm_accounts (
  id uuid primary key default gen_random_uuid(),
  brand text not null,
  display_name text not null,
  status text not null default 'prospect',
  county text,
  assigned_rep text,
  updated_by text
);
SQL

run -f "${ROOT}/scripts/crm-apply-0164.sql" >/tmp/crm-0164-apply.log 2>&1 || { cat /tmp/crm-0164-apply.log; fail '0164 did not apply'; }
echo 'ok: 0164 applies'
set +e
run -f "${ROOT}/scripts/crm-apply-0164.sql" >/tmp/crm-0164-twice.log 2>&1
TWICE=$?
set -e
if [ "$TWICE" -eq 0 ] || ! grep -q 'already applied' /tmp/crm-0164-twice.log; then fail '0164 applied twice'; fi
echo 'ok: 0164 refuses to apply twice'

[ "$(q "select relforcerowsecurity from pg_class where oid = 'public.crm_rep_territories'::regclass")" = 't' ] || fail 'RLS is not forced'
[ "$(q "select count(*) from information_schema.role_table_grants where table_name = 'crm_rep_territories' and grantee in ('anon','authenticated','public')")" = '0' ] || fail 'anon or authenticated has a grant on districts'
[ "$(q "select has_function_privilege('authenticated', 'public.crm_assign_territory(text, text[], text)', 'execute')")" = 'f' ] || fail 'authenticated can assign districts'
[ "$(q "select has_function_privilege('service_role', 'public.crm_assign_territory(text, text[], text)', 'execute')")" = 't' ] || fail 'service_role cannot assign districts'
echo 'ok: districts are server only'

run <<'SQL' >/dev/null
insert into crm_accounts (brand, display_name, county, assigned_rep, status) values
  ('cedargrowth', 'Erie open', 'Erie', null, 'prospect'),
  ('cedargrowth', 'Erie hand-picked', 'Erie', 'other@cedargrowthco.com', 'prospect'),
  ('cedargrowth', 'Erie future', 'Erie', null, 'closed'),
  ('cedargrowth', 'Monroe open', 'Monroe', null, 'prospect'),
  ('bond', 'Bond Erie', 'Erie', null, 'prospect');
SQL
[ "$(q "select crm_assign_territory('Rep1@CedarGrowthCo.com', array['Erie','Monroe'], 'nick@cedargrowthco.com')")" = '2' ] || fail 'assigning Erie and Monroe should take 2 open unassigned stores'
[ "$(q "select assigned_rep from crm_accounts where display_name = 'Erie open'")" = 'rep1@cedargrowthco.com' ] || fail 'open Erie store not assigned'
[ "$(q "select assigned_rep from crm_accounts where display_name = 'Erie hand-picked'")" = 'other@cedargrowthco.com' ] || fail 'a hand-picked store was taken'
[ "$(q "select coalesce(assigned_rep,'none') from crm_accounts where display_name = 'Erie future'")" = 'none' ] || fail 'a closed store was assigned'
[ "$(q "select coalesce(assigned_rep,'none') from crm_accounts where display_name = 'Bond Erie'")" = 'none' ] || fail 'a Bond store was assigned'
echo 'ok: assigning a district gives the rep its open, unassigned CedarGrowth stores only'

run -c "insert into crm_accounts (brand, display_name, county) values ('cedargrowth', 'New Erie', 'Erie'), ('cedargrowth', 'New Kings', 'Kings')" >/dev/null
[ "$(q "select assigned_rep from crm_accounts where display_name = 'New Erie'")" = 'rep1@cedargrowthco.com' ] || fail 'a new store in the district did not get the rep'
[ "$(q "select coalesce(assigned_rep,'none') from crm_accounts where display_name = 'New Kings'")" = 'none' ] || fail 'a new store outside any district got a rep'
echo 'ok: new stores in a district go to its rep'

[ "$(q "select crm_assign_territory('rep2@cedargrowthco.com', array['Erie'], 'gary@cedargrowthco.com')")" = '2' ] || fail 'moving Erie should move the 2 stores rep1 had there'
[ "$(q "select count(*) from crm_rep_territories where county = 'Erie' and rep_email = 'rep2@cedargrowthco.com'")" = '1' ] || fail 'Erie should have one rep'
[ "$(q "select assigned_rep from crm_accounts where display_name = 'Erie hand-picked'")" = 'other@cedargrowthco.com' ] || fail 'a hand-picked store moved'
echo 'ok: moving a county to another rep moves its stores and keeps one rep per county'

[ "$(q "select crm_unassign_territory('Erie', 'nick@cedargrowthco.com')")" = '2' ] || fail 'removing Erie should clear 2 stores'
[ "$(q "select count(*) from crm_accounts where county = 'Erie' and assigned_rep = 'rep2@cedargrowthco.com'")" = '0' ] || fail 'stores still assigned after removing the district'
[ "$(q "select crm_unassign_territory('Erie', 'nick@cedargrowthco.com')")" = '0' ] || fail 'removing a missing district should do nothing'
echo 'ok: removing a district clears its rep from those stores'

set +e
q "select crm_assign_territory('someone@gmail.com', array['Erie'], 'nick@cedargrowthco.com')" >/dev/null 2>&1; A=$?
q "select crm_assign_territory('rep1@cedargrowthco.com', array[]::text[], 'nick@cedargrowthco.com')" >/dev/null 2>&1; B=$?
set -e
[ "$A" -ne 0 ] && [ "$B" -ne 0 ] || fail 'bad rep email or empty district should be refused'
echo 'ok: an outside email or an empty district is refused'

run -f "${ROOT}/scripts/crm-rollback-0164.sql" >/tmp/crm-0164-rollback.log 2>&1 || { cat /tmp/crm-0164-rollback.log; fail 'rollback failed'; }
[ "$(q "select to_regclass('public.crm_rep_territories') is null and to_regclass('public.crm_rep_territories_0164_backup') is not null")" = 't' ] || fail 'rollback did not back up and drop'
[ "$(q "select count(*) from pg_trigger where tgname = 'crm_accounts_fill_rep_from_territory'")" = '0' ] || fail 'rollback left the trigger'
echo 'ok: rollback backs up and removes 0164'

sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null
echo 'All 0164 checks passed.'
