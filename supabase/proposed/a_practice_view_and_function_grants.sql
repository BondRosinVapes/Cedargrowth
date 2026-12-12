-- NOT APPLIED - requires Gary's explicit approval
--
-- Hosted project gncuknpulgzqnpxtxtry, read on 2026-12-12 and not modified.
-- Run once, in the SQL editor, as postgres (bypassrls). Do not run as anon,
-- authenticated, or service_role.
--
-- What this changes
-- 1. The five public.practice_*_current_* views are security_invoker.
--    Today they run as the owner, so anon (which holds SELECT) can read every
--    current role and state. After this, a query runs as the caller.
--    authenticated still has SELECT. Row level security on the underlying
--    event tables then applies: a manager still sees every row, because
--    practice_is_manager() is security definer and postgres bypasses RLS
--    inside that function; an employee sees their own rows. service_role
--    bypasses RLS, so the invite route's service-role read of
--    practice_person_current_roles is unchanged.
--    anon loses every grant on the views (it currently holds SELECT, INSERT,
--    UPDATE, DELETE, TRUNCATE, REFERENCES, and TRIGGER).
-- 2. EXECUTE on practice_current_person_id(), practice_has_role(text),
--    practice_is_manager(), and practice_holds_current_credential(uuid) is
--    revoked from PUBLIC and from anon, then granted again to authenticated
--    and service_role. Policies and the app call these as authenticated or
--    service_role. anon does not.
-- 3. search_path is pinned on the three Practice functions whose proconfig
--    is null (the advisor's mutable-search_path finding):
--    practice_audit_row_hash, practice_audit_before_insert, practice_verify_chain.
--    extensions stays on the path because digest() lives in the extensions
--    schema. The four security-definer helpers already have search_path=public
--    and are not altered here.
--
-- Authenticated paths this is meant to keep working
-- - src/lib/practice/supabaseStore.ts listPersons() reads
--   practice_person_current_roles and practice_person_current_state with the
--   user's JWT. Managers still receive every person. Employees receive their
--   own row, which is what the table policies already say.
-- - src/app/api/practice/invite/route.ts reads roles with the service role.
--
-- ROLLBACK
-- alter view public.practice_person_current_state set (security_invoker = false);
-- alter view public.practice_person_current_roles set (security_invoker = false);
-- alter view public.practice_document_version_current_state set (security_invoker = false);
-- alter view public.practice_module_version_current_state set (security_invoker = false);
-- alter view public.practice_credential_current_state set (security_invoker = false);
-- grant select, insert, update, delete, truncate, references, trigger on
--   public.practice_person_current_state,
--   public.practice_person_current_roles,
--   public.practice_document_version_current_state,
--   public.practice_module_version_current_state,
--   public.practice_credential_current_state
--   to anon;
-- grant execute on function public.practice_current_person_id() to public, anon;
-- grant execute on function public.practice_has_role(text) to public, anon;
-- grant execute on function public.practice_is_manager() to public, anon;
-- grant execute on function public.practice_holds_current_credential(uuid) to public, anon;
-- alter function public.practice_audit_row_hash(text, text, uuid, text, text, timestamp with time zone) reset search_path;
-- alter function public.practice_audit_before_insert() reset search_path;
-- alter function public.practice_verify_chain() reset search_path;

alter view public.practice_person_current_state set (security_invoker = true);
alter view public.practice_person_current_roles set (security_invoker = true);
alter view public.practice_document_version_current_state set (security_invoker = true);
alter view public.practice_module_version_current_state set (security_invoker = true);
alter view public.practice_credential_current_state set (security_invoker = true);

revoke all on
  public.practice_person_current_state,
  public.practice_person_current_roles,
  public.practice_document_version_current_state,
  public.practice_module_version_current_state,
  public.practice_credential_current_state
from anon;

grant select on
  public.practice_person_current_state,
  public.practice_person_current_roles,
  public.practice_document_version_current_state,
  public.practice_module_version_current_state,
  public.practice_credential_current_state
to authenticated, service_role;

revoke execute on function public.practice_current_person_id() from public, anon;
revoke execute on function public.practice_has_role(text) from public, anon;
revoke execute on function public.practice_is_manager() from public, anon;
revoke execute on function public.practice_holds_current_credential(uuid) from public, anon;

grant execute on function public.practice_current_person_id() to authenticated, service_role;
grant execute on function public.practice_has_role(text) to authenticated, service_role;
grant execute on function public.practice_is_manager() to authenticated, service_role;
grant execute on function public.practice_holds_current_credential(uuid) to authenticated, service_role;

alter function public.practice_audit_row_hash(text, text, uuid, text, text, timestamp with time zone)
  set search_path = pg_catalog, public, extensions;
alter function public.practice_audit_before_insert()
  set search_path = pg_catalog, public, extensions;
alter function public.practice_verify_chain()
  set search_path = pg_catalog, public, extensions;
