#!/bin/sh
# Proves 0163 on a throwaway LOCAL database only. Never touches hosted SQL.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=crm_0163_selftest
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

run -f "${ROOT}/scripts/crm-apply-0163.sql" >/tmp/crm-0163-apply.log 2>&1 || { cat /tmp/crm-0163-apply.log; fail '0163 did not apply'; }
echo 'ok: 0163 applies on top of 0160'
set +e
run -f "${ROOT}/scripts/crm-apply-0163.sql" >/tmp/crm-0163-twice.log 2>&1
TWICE=$?
set -e
if [ "$TWICE" -eq 0 ] || ! grep -q 'already applied' /tmp/crm-0163-twice.log; then fail '0163 applied twice'; fi
echo 'ok: 0163 refuses to apply twice'

as_user() {
  run -tA -c "set role authenticated; set request.jwt.claims to '{\"email\":\"$1\",\"sub\":\"$2\"}'; $3"
}
NICK=00000000-0000-4000-8000-0000000000b1
REP=00000000-0000-4000-8000-0000000000c3

as_user 'nick@cedargrowthco.com' "$NICK" "insert into public.crm_portal_requests (kind, title, body, created_by_email) values ('upgrade', repeat('t', 500), repeat('b', 9000), 'nick@cedargrowthco.com');" >/dev/null || fail 'a long title and body were refused'
echo 'ok: no character cap on title or body'
set +e
as_user 'nick@cedargrowthco.com' "$NICK" "insert into public.crm_portal_requests (kind, title, body, created_by_email) values ('upgrade', 'Blank body', '   ', 'nick@cedargrowthco.com');" >/dev/null 2>&1
BLANK=$?
as_user 'rep1@cedargrowthco.com' "$REP" "insert into public.crm_portal_requests (kind, title, body, created_by_email) values ('search', 'Rep', 'Should fail.', 'rep1@cedargrowthco.com');" >/dev/null 2>&1
REPCODE=$?
set -e
[ "$BLANK" -ne 0 ] || fail 'a blank body was accepted'
[ "$REPCODE" -ne 0 ] || fail 'a rep inserted a request'
echo 'ok: blank details still refused and the insert allowlist is unchanged'

REQ=$(run -tA -c "select id from public.crm_portal_requests limit 1;")
run -c "set role service_role; insert into public.crm_portal_request_files (request_id, uploaded_by_email, name, mime, size_bytes, data) values ('${REQ}', 'nick@cedargrowthco.com', 'notes.txt', 'text/plain', 5, 'hello'::bytea);" >/dev/null || fail 'service_role could not attach a file'
echo 'ok: the server can attach a file'
set +e
run -c "set role service_role; insert into public.crm_portal_request_files (request_id, uploaded_by_email, name, size_bytes, data) values ('${REQ}', 'nick@cedargrowthco.com', 'bad.txt', 9, 'hello'::bytea);" >/dev/null 2>&1
MISMATCH=$?
run -c "set role service_role; insert into public.crm_portal_request_files (request_id, uploaded_by_email, name, size_bytes, data) values ('${REQ}', 'nick@cedargrowthco.com', 'big.bin', 3145729, decode(repeat('00', 3145729), 'hex'));" >/dev/null 2>&1
BIG=$?
run -c "set role service_role; delete from public.crm_portal_request_files;" >/dev/null 2>&1
DEL=$?
as_user 'nick@cedargrowthco.com' "$NICK" "select count(*) from public.crm_portal_request_files;" >/dev/null 2>&1
READ=$?
as_user 'gary@cedargrowthco.com' '00000000-0000-4000-8000-0000000000a1' "insert into public.crm_portal_request_files (request_id, uploaded_by_email, name, size_bytes, data) values ('${REQ}', 'gary@cedargrowthco.com', 'x.txt', 1, 'x'::bytea);" >/dev/null 2>&1
WRITE=$?
set -e
[ "$MISMATCH" -ne 0 ] || fail 'a size mismatch was accepted'
[ "$BIG" -ne 0 ] || fail 'a file over 3 MB was accepted'
[ "$DEL" -ne 0 ] || fail 'service_role could delete a file'
[ "$READ" -ne 0 ] || fail 'a signed-in user could read the files table'
[ "$WRITE" -ne 0 ] || fail 'a signed-in user could write the files table'
echo 'ok: size checks hold, no delete, and signed-in users cannot touch the files table directly'
FORCED=$(run -tA -c "select relforcerowsecurity from pg_class where oid = 'public.crm_portal_request_files'::regclass;")
[ "$FORCED" = "t" ] || fail 'RLS is not forced on the files table'
echo 'ok: RLS is forced on the files table'

run -c "delete from public.crm_portal_requests where char_length(body) > 4000 and id <> '${REQ}';" >/dev/null
run -c "update public.crm_portal_requests set title = 'Short', body = 'Short' where id = '${REQ}';" >/dev/null
run -f "${ROOT}/scripts/crm-rollback-0163.sql" >/tmp/crm-0163-rollback.log 2>&1 || { cat /tmp/crm-0163-rollback.log; fail 'rollback failed'; }
GONE=$(run -tA -c "select to_regclass('public.crm_portal_request_files') is null;")
BACK=$(run -tA -c "select count(*) from public.crm_portal_request_files_0163_backup;")
[ "$GONE" = "t" ] && [ "$BACK" = "1" ] || fail "rollback: gone=${GONE} backup=${BACK}"
set +e
as_user 'nick@cedargrowthco.com' "$NICK" "insert into public.crm_portal_requests (kind, title, body, created_by_email) values ('upgrade', 'Long again', repeat('b', 4001), 'nick@cedargrowthco.com');" >/dev/null 2>&1
CAP=$?
set -e
[ "$CAP" -ne 0 ] || fail 'rollback did not restore the 4000 cap'
echo 'ok: rollback keeps a backup, drops the files table and restores the caps'

sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB};" >/dev/null
echo 'crm 0163 selftest passed'
