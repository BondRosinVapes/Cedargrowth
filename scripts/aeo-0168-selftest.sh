#!/bin/sh
# Proves 0168 on a throwaway LOCAL database only. Never touches hosted SQL.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=aeo_0168_selftest
run() { sudo -u postgres psql -d "$DB" -v ON_ERROR_STOP=1 -q "$@"; }
q() { run -tA -c "$1"; }
fail() { echo "FAIL: $1"; sudo -u postgres psql -d postgres -q -c "drop database if exists ${DB};" >/dev/null; exit 1; }

sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB};" >/dev/null 2>&1
sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "create database ${DB};" >/dev/null
run -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if; if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if; if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if; end \$\$;" >/dev/null
run -c "create extension if not exists pgcrypto;" >/dev/null
run -c "create table public.aeo_selftest_prior (id int primary key, note text not null); insert into public.aeo_selftest_prior (id, note) values (1, 'before');" >/dev/null

run -f "${ROOT}/scripts/aeo-apply-0168.sql" >/tmp/aeo-0168-apply.log 2>&1 || { cat /tmp/aeo-0168-apply.log; fail '0168 did not apply'; }
echo 'ok: 0168 applies'
set +e
run -f "${ROOT}/scripts/aeo-apply-0168.sql" >/tmp/aeo-0168-twice.log 2>&1
TWICE=$?
set -e
if [ "$TWICE" -eq 0 ] || ! grep -q 'already applied' /tmp/aeo-0168-twice.log; then fail '0168 applied twice'; fi
echo 'ok: 0168 refuses to apply twice'

for table in cg_aeo_prompts cg_aeo_ai_runs cg_aeo_citation_domains cg_aeo_schema_audit cg_aeo_quality_checks; do
  [ "$(q "select to_regclass('public.${table}') is not null")" = 't' ] || fail "missing ${table}"
  [ "$(q "select (relrowsecurity and relforcerowsecurity) from pg_class where oid = 'public.${table}'::regclass")" = 't' ] || fail "${table} RLS is not forced"
  [ "$(q "select has_table_privilege('anon', 'public.${table}', 'select')")" = 'f' ] || fail "${table} anon can select"
  [ "$(q "select has_table_privilege('authenticated', 'public.${table}', 'select')")" = 'f' ] || fail "${table} authenticated can select"
  [ "$(q "select has_table_privilege('service_role', 'public.${table}', 'delete')")" = 'f' ] || fail "${table} service_role can delete"
  [ "$(q "select has_table_privilege('service_role', 'public.${table}', 'select')")" = 't' ] || fail "${table} service_role cannot select"
done
[ "$(q "select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name like 'cg_aeo_%' and grantee in ('anon','authenticated','PUBLIC')")" = '0' ] || fail 'anon, authenticated, or PUBLIC has a grant'
[ "$(q "select count(*) from pg_constraint where contype = 'p' and conrelid in ('public.cg_aeo_prompts'::regclass, 'public.cg_aeo_ai_runs'::regclass, 'public.cg_aeo_citation_domains'::regclass, 'public.cg_aeo_schema_audit'::regclass, 'public.cg_aeo_quality_checks'::regclass)")" = '5' ] || fail 'a primary key is missing'
echo 'ok: five tables, RLS forced, anon and PUBLIC have no rights'

q "insert into public.cg_aeo_prompts (id, prompt, category, intent, added_by) values ('p-self', 'How do licensed New York growers describe their process?', 'explainer', 'research', 'selftest')" >/dev/null
q "insert into public.cg_aeo_ai_runs (engine, model, prompt_id, run_at, response_state, mentioned, sentiment, source) values ('chatgpt', 'test', 'p-self', '2026-12-01T00:00:00Z', 'answered', true, 'neutral', 'api')" >/dev/null
q "insert into public.cg_aeo_ai_runs (engine, model, prompt_id, run_at, response_state, mentioned, sentiment, source) values ('google_ai_overviews', 'test', 'p-self', '2026-12-02T00:00:00Z', 'answered', true, 'neutral', 'manual')" >/dev/null
q "insert into public.cg_aeo_ai_runs (engine, model, prompt_id, run_at, response_state, sentiment, source) values ('chatgpt', 'test', 'p-self', '2026-12-04T00:00:00Z', 'refused', 'not_applicable', 'api')" >/dev/null
set +e
q "insert into public.cg_aeo_ai_runs (engine, model, prompt_id, run_at, response_state, mentioned, sentiment, source) values ('google_ai_overviews', 'test', 'p-self', '2026-12-05T00:00:00Z', 'answered', true, 'neutral', 'api')" >/dev/null 2>&1
MANUAL=$?
q "insert into public.cg_aeo_ai_runs (engine, model, prompt_id, run_at, response_state, mentioned, sentiment, source) values ('chatgpt', 'test', 'p-self', '2026-12-06T00:00:00Z', 'refused', true, 'not_applicable', 'api')" >/dev/null 2>&1
REFUSED=$?
q "insert into public.cg_aeo_ai_runs (engine, model, prompt_id, run_at, response_state, mentioned, sentiment, source) values ('chatgpt', 'test', 'p-self', '2026-12-01T00:00:00Z', 'answered', false, 'neutral', 'api')" >/dev/null 2>&1
DUP=$?
q "insert into public.cg_aeo_prompts (id, prompt, category, intent, added_by) values ('p-self', 'Second prompt text for the same id.', 'brand', 'buyer', 'selftest')" >/dev/null 2>&1
DUP_PROMPT=$?
q "insert into public.cg_aeo_citation_domains (domain, period, engine, citations, prompts_cited_for, domain_type) values ('ny.gov', '2026-W50', 'all', 2, 1, 'regulator')" >/dev/null 2>&1
CITE=$?
q "insert into public.cg_aeo_citation_domains (domain, period, engine, citations, prompts_cited_for, domain_type) values ('ny.gov', '2026-W50', 'all', 3, 1, 'regulator')" >/dev/null 2>&1
DUP_CITE=$?
set -e
[ "$MANUAL" -ne 0 ] || fail 'a manual-only engine with source api was accepted'
[ "$REFUSED" -ne 0 ] || fail 'a refused row with mentioned true was accepted'
[ "$DUP" -ne 0 ] || fail 'a duplicate run natural key was accepted'
[ "$DUP_PROMPT" -ne 0 ] || fail 'a duplicate prompt id was accepted'
[ "$CITE" -eq 0 ] || fail 'a citation row was rejected'
[ "$DUP_CITE" -ne 0 ] || fail 'a duplicate citation key was accepted'
echo 'ok: manual-only, refused mentioned, and unique keys reject bad rows'

run -f "${ROOT}/scripts/aeo-rollback-0168.sql" >/tmp/aeo-0168-rollback.log 2>&1 || { cat /tmp/aeo-0168-rollback.log; fail 'rollback failed'; }
for table in cg_aeo_prompts cg_aeo_ai_runs cg_aeo_citation_domains cg_aeo_schema_audit cg_aeo_quality_checks; do
  [ "$(q "select to_regclass('public.${table}') is null")" = 't' ] || fail "${table} still exists"
done
[ "$(q "select note from public.aeo_selftest_prior where id = 1")" = 'before' ] || fail 'rollback did not keep the prior row'
echo 'ok: rollback restores the prior state'

sudo -u postgres psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB};" >/dev/null
echo 'aeo 0168 selftest passed'
