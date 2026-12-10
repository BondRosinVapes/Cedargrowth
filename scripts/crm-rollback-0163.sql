-- Manual rollback for 0163. Copies every attachment into a backup table,
-- drops the attachments table, and puts back the 160 and 4000 character caps.
-- Putting the caps back fails if a longer request was saved meanwhile: shorten
-- or remove those rows first (after backing them up).
--   psql -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0163.sql

begin;

do $$
begin
  if to_regclass('public.crm_portal_request_files') is null then
    raise exception '0163 is not applied.';
  end if;
  if to_regclass('public.crm_portal_request_files_0163_backup') is not null then
    raise exception '0163 backup table already exists.';
  end if;
end $$;

create table public.crm_portal_request_files_0163_backup as table public.crm_portal_request_files;
alter table public.crm_portal_request_files_0163_backup enable row level security;
alter table public.crm_portal_request_files_0163_backup force row level security;
revoke all on table public.crm_portal_request_files_0163_backup from public, anon, authenticated, service_role;

drop table public.crm_portal_request_files;

alter table public.crm_portal_requests drop constraint if exists crm_portal_requests_title_check;
alter table public.crm_portal_requests drop constraint if exists crm_portal_requests_body_check;
alter table public.crm_portal_requests add constraint crm_portal_requests_title_check check (char_length(btrim(title)) between 1 and 160);
alter table public.crm_portal_requests add constraint crm_portal_requests_body_check check (char_length(btrim(body)) between 1 and 4000);

commit;
