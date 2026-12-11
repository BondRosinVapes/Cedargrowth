#!/bin/sh
# Proves 0165 on a throwaway LOCAL database only. Never touches hosted SQL.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=crm_0165_selftest
run() { sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -q "$@"; }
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
create or replace function public.crm_portal_email() returns text language sql stable as $$
  select nullif(lower(btrim(coalesce(auth.jwt() ->> 'email', ''))), '')
$$;
create or replace function public.crm_portal_confirmed_self() returns boolean language sql stable as $$
  select public.crm_portal_email() is not null
$$;
create or replace function public.crm_portal_is_admin() returns boolean language sql stable as $$
  select public.crm_portal_email() in (
    'gary@cedargrowthco.com',
    'kevin@cedargrowthco.com',
    'ops@cedargrowthco.com',
    'thomas@cedargrowthco.com'
  )
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.jwt() to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant execute on function public.crm_portal_email() to authenticated;
grant execute on function public.crm_portal_confirmed_self() to authenticated;
grant execute on function public.crm_portal_is_admin() to authenticated;
create or replace function public.crm_portal_is_sales_manager() returns boolean language sql stable as $$
  select public.crm_portal_email() = 'nick@cedargrowthco.com'
$$;
create or replace function public.crm_portal_is_salesperson() returns boolean language sql stable as $$
  select public.crm_portal_email() = 'rep1@cedargrowthco.com'
$$;
grant execute on function public.crm_portal_is_sales_manager() to authenticated;
grant execute on function public.crm_portal_is_salesperson() to authenticated;
SQL

run -f "${ROOT}/scripts/crm-apply-0160.sql" >/tmp/crm-0165-base.log 2>&1 || { cat /tmp/crm-0165-base.log; fail '0160 did not apply'; }
run -f "${ROOT}/scripts/crm-apply-0165.sql" >/tmp/crm-0165-apply.log 2>&1 || { cat /tmp/crm-0165-apply.log; fail '0165 did not apply'; }
echo 'ok: 0165 applies on 0160'
set +e
run -f "${ROOT}/scripts/crm-apply-0165.sql" >/tmp/crm-0165-twice.log 2>&1
TWICE=$?
set -e
if [ "$TWICE" -eq 0 ] || ! grep -q 'already applied' /tmp/crm-0165-twice.log; then fail '0165 applied twice'; fi
echo 'ok: 0165 refuses to apply twice'

as_user() {
  run -tA -c "set role authenticated; set request.jwt.claims to '{\"email\":\"$1\",\"sub\":\"$2\"}'; $3"
}
ok() { as_user "$1" "$2" "insert into public.crm_portal_requests (kind, title, body, created_by_email, portal) values ('$3', 't', 'b', '$1', $4);" >/dev/null 2>&1 || fail "$5"; }
no() {
  set +e
  as_user "$1" "$2" "insert into public.crm_portal_requests (kind, title, body, created_by_email, portal) values ('$3', 't', 'b', '$1', $4);" >/dev/null 2>&1
  CODE=$?
  set -e
  [ "$CODE" -ne 0 ] || fail "$5"
}

GARY=00000000-0000-4000-8000-0000000000a1
NICK=00000000-0000-4000-8000-0000000000b1
THOMAS=00000000-0000-4000-8000-0000000000c1
REP=11111111-1111-4111-8111-111111111111
REP2=11111111-1111-4111-8111-111111111112
BEN=00000000-0000-4000-8000-0000000000c4
ROBYN=00000000-0000-4000-8000-0000000000d1
TORRIE=00000000-0000-4000-8000-0000000000d2

ok 'gary@cedargrowthco.com' "$GARY" upgrade "'purchasing'" 'an admin cannot file a Purchasing upgrade'
ok 'gary@cedargrowthco.com' "$GARY" upgrade "'admin'" 'an admin cannot file an Admin upgrade'
ok 'gary@cedargrowthco.com' "$GARY" search "'admin'" 'an admin cannot file a search'
ok 'thomas@cedargrowthco.com' "$THOMAS" upgrade "'purchasing'" 'thomas cannot file a Purchasing upgrade'
ok 'nick@cedargrowthco.com' "$NICK" search "'sales'" 'nick cannot file a search'
ok 'nick@cedargrowthco.com' "$NICK" upgrade "'sales'" 'nick cannot file a Sales upgrade'
ok 'nick@cedargrowthco.com' "$NICK" upgrade null 'an old client (no portal) broke for nick'
ok 'rep1@cedargrowthco.com' "$REP" search "'sales'" 'a salesperson cannot file a search'
ok 'ben@cedargrowthco.com' "$BEN" upgrade "'purchasing'" 'ben cannot file a Purchasing upgrade'
ok 'ben@cedargrowthco.com' "$BEN" search "'purchasing'" 'ben cannot file a search'
ok 'robyn@cedargrowthco.com' "$ROBYN" upgrade "'marketing'" 'robyn cannot file a Marketing upgrade'
ok 'torrie@cedargrowthco.com' "$TORRIE" upgrade "'marketing'" 'torrie cannot file a Marketing upgrade'
ok 'rep2@cedargrowthco.com' "$REP2" search null 'someone signed in to the CRM cannot file a search'
echo 'ok: anyone signed in to the CRM can search; each portal list and admins can file its upgrades'

no 'rep1@cedargrowthco.com' "$REP" upgrade "'sales'" 'a salesperson filed a Sales upgrade'
no 'rep1@cedargrowthco.com' "$REP" upgrade null 'a rep filed an upgrade with no portal'
no 'nick@cedargrowthco.com' "$NICK" upgrade "'purchasing'" 'nick filed a Purchasing upgrade'
no 'nick@cedargrowthco.com' "$NICK" upgrade "'admin'" 'nick filed an Admin upgrade'
no 'ben@cedargrowthco.com' "$BEN" upgrade "'sales'" 'ben filed a Sales upgrade'
no 'ben@cedargrowthco.com' "$BEN" upgrade "'admin'" 'ben filed an Admin upgrade'
no 'robyn@cedargrowthco.com' "$ROBYN" upgrade "'purchasing'" 'robyn filed a Purchasing upgrade'
no 'torrie@cedargrowthco.com' "$TORRIE" upgrade "'admin'" 'torrie filed an Admin upgrade'
no 'rep2@cedargrowthco.com' "$REP2" upgrade "'sales'" 'someone with no portal filed an upgrade'
no 'gary@cedargrowthco.com' "$GARY" upgrade "'bond'" 'an unknown portal was accepted'
set +e
as_user 'ben@cedargrowthco.com' "$BEN" "insert into public.crm_portal_requests (kind, title, body, created_by_email, portal) values ('upgrade', 't', 'b', 'robyn@cedargrowthco.com', 'marketing');" >/dev/null 2>&1
SPOOF=$?
set -e
[ "$SPOOF" -ne 0 ] || fail 'ben filed a request as robyn'
echo 'ok: no one can file for another portal, as someone else, or without a portal'

[ "$(run -tA -c "select relforcerowsecurity from pg_class where oid = 'public.crm_portal_requests'::regclass")" = 't' ] || fail 'RLS is not forced'
BEN_SEES=$(as_user 'ben@cedargrowthco.com' "$BEN" "select count(*) from public.crm_portal_requests;" | tr -cd '0-9')
[ "$BEN_SEES" = "2" ] || fail "ben should see his own 2 rows, saw ${BEN_SEES}"
echo 'ok: RLS stays forced and ben sees only his own requests'

run -f "${ROOT}/scripts/crm-rollback-0165.sql" >/tmp/crm-0165-rollback.log 2>&1 || { cat /tmp/crm-0165-rollback.log; fail 'rollback failed'; }
GONE=$(run -tA -c "select count(*) from information_schema.columns where table_name = 'crm_portal_requests' and column_name = 'portal';")
BACK=$(run -tA -c "select count(*) from public.crm_portal_requests_0165_backup;")
[ "$GONE" = "0" ] || fail 'portal column still exists'
[ "$BACK" = "13" ] || fail "backup count ${BACK}"
set +e
as_user 'ben@cedargrowthco.com' "$BEN" "insert into public.crm_portal_requests (kind, title, body, created_by_email) values ('upgrade', 't', 'b', 'ben@cedargrowthco.com');" >/dev/null 2>&1
AFTER=$?
set -e
[ "$AFTER" -ne 0 ] || fail 'rollback left ben able to insert'
echo 'ok: rollback keeps 13 backup rows and restores the 0160 allowlist'

sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB};" >/dev/null
echo 'crm 0165 selftest passed'
