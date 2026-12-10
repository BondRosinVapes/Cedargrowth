#!/bin/sh
# Proves 0160 on a throwaway LOCAL database only. Never touches hosted SQL.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=crm_0160_selftest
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
SQL

run -f "${ROOT}/scripts/crm-apply-0160.sql" >/tmp/crm-0160-apply.log 2>&1 || { cat /tmp/crm-0160-apply.log; fail '0160 did not apply'; }
echo 'ok: 0160 applies'
set +e
run -f "${ROOT}/scripts/crm-apply-0160.sql" >/tmp/crm-0160-twice.log 2>&1
TWICE=$?
set -e
if [ "$TWICE" -eq 0 ] || ! grep -q 'already applied' /tmp/crm-0160-twice.log; then fail '0160 applied twice'; fi
echo 'ok: 0160 refuses to apply twice'

as_user() {
  run -tA -c "set role authenticated; set request.jwt.claims to '{\"email\":\"$1\",\"sub\":\"$2\"}'; $3"
}

GARY=00000000-0000-4000-8000-0000000000a1
NICK=00000000-0000-4000-8000-0000000000b1
THOMAS=00000000-0000-4000-8000-0000000000c1
KEVIN=00000000-0000-4000-8000-0000000000a2
OPS=00000000-0000-4000-8000-0000000000a3
REP=11111111-1111-4111-8111-111111111111

as_user 'nick@cedargrowthco.com' "$NICK" "insert into public.crm_portal_requests (kind, title, body, created_by_email, area) values ('search', 'Buffalo leads', 'Stores that stock rosin.', 'nick@cedargrowthco.com', 'Buffalo');" >/dev/null
as_user 'gary@cedargrowthco.com' "$GARY" "insert into public.crm_portal_requests (kind, title, body, created_by_email) values ('upgrade', 'Add a filter', 'Filter accounts by county.', 'gary@cedargrowthco.com');" >/dev/null
as_user 'thomas@cedargrowthco.com' "$THOMAS" "insert into public.crm_portal_requests (kind, title, body, created_by_email) values ('upgrade', 'Thomas note', 'A short note.', 'thomas@cedargrowthco.com');" >/dev/null
as_user 'kevin@cedargrowthco.com' "$KEVIN" "insert into public.crm_portal_requests (kind, title, body, created_by_email) values ('search', 'Kevin search', 'Look up a town.', 'kevin@cedargrowthco.com');" >/dev/null
as_user 'OPS@cedargrowthco.com' "$OPS" "insert into public.crm_portal_requests (kind, title, body, created_by_email) values ('upgrade', 'Ops note', 'From mixed case.', 'ops@cedargrowthco.com');" >/dev/null
echo 'ok: allowlisted addresses can insert, including mixed-case ops'

set +e
as_user 'rep1@cedargrowthco.com' "$REP" "insert into public.crm_portal_requests (kind, title, body, created_by_email) values ('search', 'Rep', 'Should fail.', 'rep1@cedargrowthco.com');" >/tmp/crm-0160-rep.log 2>&1
REP_CODE=$?
as_user 'ben@cedargrowthco.com' '00000000-0000-4000-8000-0000000000c4' "insert into public.crm_portal_requests (kind, title, body, created_by_email) values ('search', 'Ben', 'Should fail.', 'ben@cedargrowthco.com');" >/tmp/crm-0160-ben.log 2>&1
BEN_CODE=$?
set -e
[ "$REP_CODE" -ne 0 ] && [ "$BEN_CODE" -ne 0 ] || fail 'rep or ben inserted a row'
echo 'ok: a rep and ben cannot insert'

NICK_SEES=$(as_user 'nick@cedargrowthco.com' "$NICK" "select count(*) from public.crm_portal_requests;")
GARY_SEES=$(as_user 'gary@cedargrowthco.com' "$GARY" "select count(*) from public.crm_portal_requests;")
# psql -c prints the count with whitespace. Strip it.
NICK_SEES=$(printf '%s' "$NICK_SEES" | tr -cd '0-9')
GARY_SEES=$(printf '%s' "$GARY_SEES" | tr -cd '0-9')
[ "$NICK_SEES" = "1" ] || fail "nick should see 1 row, saw ${NICK_SEES}"
[ "$GARY_SEES" = "5" ] || fail "gary should see 5 rows, saw ${GARY_SEES}"
echo 'ok: nick sees his own row and an admin sees every row'

as_user 'gary@cedargrowthco.com' "$GARY" "update public.crm_portal_requests set status = 'reviewing' where created_by_email = 'nick@cedargrowthco.com';" >/dev/null
STATUS=$(as_user 'nick@cedargrowthco.com' "$NICK" "select status from public.crm_portal_requests;")
printf '%s' "$STATUS" | grep -q reviewing || fail "admin update did not stick: ${STATUS}"
echo 'ok: an admin can update status'

set +e
as_user 'nick@cedargrowthco.com' "$NICK" "delete from public.crm_portal_requests;" >/tmp/crm-0160-delete.log 2>&1
DEL=$?
set -e
[ "$DEL" -ne 0 ] || fail 'delete was allowed'
echo 'ok: delete is refused'

run -f "${ROOT}/scripts/crm-rollback-0160.sql" >/tmp/crm-0160-rollback.log 2>&1 || { cat /tmp/crm-0160-rollback.log; fail 'rollback failed'; }
LEFT=$(run -tA -c "select to_regclass('public.crm_portal_requests') is null;")
BACK=$(run -tA -c "select count(*) from public.crm_portal_requests_0160_backup;")
[ "$LEFT" = "t" ] || fail 'live table still exists'
[ "$BACK" = "5" ] || fail "backup count ${BACK}"
echo 'ok: rollback drops the table and keeps 5 backup rows'

sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB};" >/dev/null
echo 'crm 0160 selftest passed'
