-- Portal request box: no character limit, and file drops (Gary, Dec 10 2026).
-- Apply as one transaction: psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-apply-0163.sql
-- Rollback: scripts/crm-rollback-0163.sql
-- 1. crm_portal_requests: title and body keep "not blank" but lose the
--    160 and 4000 character caps.
-- 2. crm_portal_request_files: attachments for a request, kept in the
--    database so Claude's request runs can read them. Server only: RLS is
--    forced and only service_role is granted. The upload route allows Gary,
--    Nick, Kevin and ops (FILE_DROP_EMAILS) to attach to their own requests.
--    3 MB per file, 10 per request (enforced in the route). No delete.

do $$
begin
  if to_regclass('public.crm_portal_requests') is null then
    raise exception '0163 needs 0160 (crm_portal_requests).';
  end if;
  if to_regclass('public.crm_portal_request_files') is not null then
    raise exception '0163 is already applied.';
  end if;
end $$;

alter table public.crm_portal_requests drop constraint if exists crm_portal_requests_title_check;
alter table public.crm_portal_requests drop constraint if exists crm_portal_requests_body_check;
alter table public.crm_portal_requests add constraint crm_portal_requests_title_check check (char_length(btrim(title)) >= 1);
alter table public.crm_portal_requests add constraint crm_portal_requests_body_check check (char_length(btrim(body)) >= 1);

create table public.crm_portal_request_files (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.crm_portal_requests (id),
  created_at timestamptz not null default now(),
  uploaded_by_email text not null check (char_length(btrim(uploaded_by_email)) between 3 and 320),
  name text not null check (char_length(btrim(name)) between 1 and 200),
  mime text check (mime is null or char_length(mime) <= 120),
  size_bytes integer not null check (size_bytes between 1 and 3145728),
  data bytea not null,
  constraint crm_portal_request_files_size_matches check (octet_length(data) = size_bytes)
);

comment on table public.crm_portal_request_files is 'Files attached to portal requests. Server only (service_role). Uploads allowed for FILE_DROP_EMAILS on their own requests.';

create index crm_portal_request_files_request_idx on public.crm_portal_request_files (request_id, created_at);

alter table public.crm_portal_request_files enable row level security;
alter table public.crm_portal_request_files force row level security;

revoke all on table public.crm_portal_request_files from public, anon, authenticated, service_role;
grant select, insert on table public.crm_portal_request_files to service_role;
