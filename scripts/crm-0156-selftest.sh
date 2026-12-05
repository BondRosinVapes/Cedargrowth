#!/bin/sh
# Proves migration 0156 on a throwaway LOCAL database only (no hosted project,
# no real data): applies it with a stub auth schema, checks it refuses a second
# apply, checks the table checks, that anon gets nothing, that an
# authenticated user reads only their own row and never the ciphertext column,
# that service_role can write, and that the admin status function returns no
# token. Then drops the database.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=crm_0156_selftest
run() { sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -q "$@"; }
fail() { echo "FAIL: $1"; sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null; exit 1; }
sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB};" >/dev/null 2>&1
sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "create database ${DB};" >/dev/null
run -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if; if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if; if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if; end \$\$;" >/dev/null
run <<'SQL' >/dev/null
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
SQL

run -f "${ROOT}/scripts/crm-apply-0156.sql" >/tmp/crm-0156-apply.log 2>&1 || { cat /tmp/crm-0156-apply.log; fail '0156 did not apply'; }
echo 'ok: 0156 applies on its own (needs only auth.uid())'
set +e
run -f "${ROOT}/scripts/crm-apply-0156.sql" >/tmp/crm-0156-twice.log 2>&1
TWICE=$?
set -e
if [ "$TWICE" -eq 0 ] || ! grep -q 'already applied' /tmp/crm-0156-twice.log; then fail '0156 applied twice'; fi
echo 'ok: 0156 refuses to apply twice'

E=$(run -tA -c "select count(*) from public.crm_google_connections;")
[ "$E" = "0" ] || fail "seeded: ${E}"
echo 'ok: no seed rows'

U1=11111111-1111-4111-8111-111111111111
U2=22222222-2222-4222-8222-222222222222
CT='v1.aaaaaaaaaaaaaaaa.bbbbbbbbbbbb.cccccccccccccccccccccc'
run -c "set role service_role; insert into public.crm_google_connections (owner_email, owner_user_id, google_email, google_sub, scopes, refresh_token_ciphertext) values ('rep1@cedargrowthco.com', '${U1}', 'rep1@cedargrowthco.com', 'sub-1', array['openid','email'], '${CT}'), ('rep2@cedargrowthco.com', '${U2}', 'rep2@cedargrowthco.com', 'sub-2', array['openid'], '${CT}');" >/dev/null || fail 'service_role insert'
echo 'ok: service_role writes rows'

refused() {
  set +e
  run -c "$1" >/tmp/crm-0156-bad.log 2>&1
  RC=$?
  set -e
  [ "$RC" -ne 0 ] || fail "accepted: $2"
}
refused "set role service_role; insert into public.crm_google_connections (owner_email, google_email, google_sub, refresh_token_ciphertext) values ('x@gmail.com', 'x@gmail.com', 's', '${CT}');" 'an address outside cedargrowthco.com'
refused "set role service_role; insert into public.crm_google_connections (owner_email, google_email, google_sub, refresh_token_ciphertext) values ('rep3@cedargrowthco.com', 'rep3@cedargrowthco.com', 's', '1//plain-refresh-token');" 'a plaintext (unsealed) token'
refused "set role service_role; insert into public.crm_google_connections (owner_email, google_email, google_sub, refresh_token_ciphertext) values ('Rep4@CedarGrowthCo.com', 'rep4@cedargrowthco.com', 's', '${CT}');" 'a mixed-case owner address'
refused "set role service_role; insert into public.crm_google_connections (owner_email, google_email, google_sub, refresh_token_ciphertext) values ('rep1@cedargrowthco.com', 'rep1@cedargrowthco.com', 's', '${CT}');" 'a second row for the same person'
echo 'ok: checks refuse other domains, unsealed tokens, mixed case and duplicates'

refused "set role anon; select owner_email from public.crm_google_connections;" 'anon read'
echo 'ok: anon reads nothing'

OWN=$(run -tA -c "set role authenticated; set request.jwt.claim.sub = '${U1}'; select string_agg(owner_email, ',') from public.crm_google_connections;")
[ "$OWN" = "rep1@cedargrowthco.com" ] || fail "owner read: ${OWN}"
NONE=$(run -tA -c "set role authenticated; set request.jwt.claim.sub = '33333333-3333-4333-8333-333333333333'; select count(*) from public.crm_google_connections;")
[ "$NONE" = "0" ] || fail "stranger read: ${NONE}"
echo 'ok: an authenticated user sees only their own row'
refused "set role authenticated; set request.jwt.claim.sub = '${U1}'; select refresh_token_ciphertext from public.crm_google_connections;" 'authenticated reading the ciphertext column'
refused "set role authenticated; set request.jwt.claim.sub = '${U1}'; update public.crm_google_connections set scopes = '{}';" 'authenticated update'
refused "set role authenticated; set request.jwt.claim.sub = '${U1}'; delete from public.crm_google_connections;" 'authenticated delete'
echo 'ok: the ciphertext column is service_role only; authenticated cannot write'

refused "set role authenticated; select * from public.crm_google_connection_status();" 'authenticated calling the admin status function'
S=$(run -tA -c "set role service_role; select string_agg(owner_email || ':' || connected::text, ',' order by owner_email) from public.crm_google_connection_status();")
[ "$S" = "rep1@cedargrowthco.com:true,rep2@cedargrowthco.com:true" ] || fail "status: ${S}"
COLS=$(run -tA -c "select string_agg(a, ',') from (select unnest(proargnames) a from pg_proc where proname = 'crm_google_connection_status') x;")
case "$COLS" in *token*|*cipher*|*google_email*) fail "status exposes: ${COLS}";; esac
echo 'ok: admin status lists connected people only, no token or Google details'

run -c "set role service_role; delete from public.crm_google_connections where owner_email = 'rep1@cedargrowthco.com';" >/dev/null
L=$(run -tA -c "select count(*) from public.crm_google_connections;")
[ "$L" = "1" ] || fail "delete: ${L}"
echo 'ok: disconnect deletes the row'

sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null
echo 'ok: 0156 selftest passed (local throwaway database dropped)'
