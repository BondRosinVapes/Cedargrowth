-- NOT APPLIED - requires Gary's explicit approval
--
-- Template only. Running this file as written aborts before any update or
-- insert. Replace both placeholder rows, then run it in the SQL editor as
-- postgres. Do not invent assignments in this file.
--
-- assigned_rep is a label. It does not grant a login. The membership insert
-- is a separate list: an existing auth.users id, stored as a cedargrowth
-- salesperson row. A membership that is already active for that user and
-- brand is left alone.
--
-- crm_private.guard_account() treats an assigned_rep change as a real update
-- and sets updated_at. The account audit trigger does not list assigned_rep,
-- so this update does not by itself write a crm_activity row.
--
-- Placeholders to replace
--   account_id  00000000-0000-0000-0000-000000000000
--   auth_user_id 00000000-0000-0000-0000-000000000000
--   rep_email   replace-with-rep@example.invalid
-- Add one VALUES row per account, and one VALUES row per salesperson who
-- needs a crm_sales_memberships row. Delete the placeholder rows.
--
-- ROLLBACK (only after this file has been run with real rows)
-- update public.crm_accounts a
-- set assigned_rep = b.assigned_rep
-- from public.crm_assigned_rep_backup_20261212 b
-- where a.id = b.id;
-- delete from public.crm_sales_memberships s
-- using public.crm_sales_memberships_backfill_20261212 b
-- where s.id = b.id;
-- drop table public.crm_assigned_rep_backup_20261212;
-- drop table public.crm_sales_memberships_backfill_20261212;

drop table if exists rep_account_map;
create temp table rep_account_map (
  account_id uuid not null,
  rep_email text not null
);

insert into rep_account_map (account_id, rep_email) values
  ('00000000-0000-0000-0000-000000000000', 'replace-with-rep@example.invalid');

drop table if exists rep_membership_map;
create temp table rep_membership_map (
  auth_user_id uuid not null,
  rep_email text not null
);

insert into rep_membership_map (auth_user_id, rep_email) values
  ('00000000-0000-0000-0000-000000000000', 'replace-with-rep@example.invalid');

do $backfill$
declare
  placeholder constant text := 'replace-with-rep@example.invalid';
  nil constant uuid := '00000000-0000-0000-0000-000000000000';
begin
  if to_regclass('public.crm_assigned_rep_backup_20261212') is not null
     or to_regclass('public.crm_sales_memberships_backfill_20261212') is not null then
    raise exception 'a previous backfill backup already exists; refusing to overwrite it';
  end if;

  if exists (
    select 1 from rep_account_map
    where account_id = nil or rep_email = placeholder or btrim(rep_email) = ''
  ) or exists (
    select 1 from rep_membership_map
    where auth_user_id = nil or rep_email = placeholder or btrim(rep_email) = ''
  ) or (select count(*) from rep_account_map) = 0 then
    raise exception 'replace the placeholder rep-to-account rows before running';
  end if;

  if exists (
    select 1
    from rep_account_map m
    left join public.crm_accounts a on a.id = m.account_id
    where a.id is null or char_length(m.rep_email) > 200
  ) then
    raise exception 'every account_id must exist and every rep label must be 200 characters or fewer';
  end if;

  if exists (
    select 1
    from rep_membership_map m
    where not exists (select 1 from auth.users u where u.id = m.auth_user_id)
  ) then
    raise exception 'every membership auth_user_id must already exist in auth.users';
  end if;

  if exists (
    select 1
    from rep_membership_map m
    join public.crm_sales_memberships s
      on s.auth_user_id = m.auth_user_id
     and s.brand = 'cedargrowth'
  ) then
    raise exception 'a membership row already exists for one of these users; this template does not update or un-revoke it';
  end if;

  create table public.crm_assigned_rep_backup_20261212 as
  select a.id, a.assigned_rep
  from public.crm_accounts a
  join rep_account_map m on m.account_id = a.id;

  update public.crm_accounts a
  set assigned_rep = m.rep_email
  from rep_account_map m
  where a.id = m.account_id;

  create table public.crm_sales_memberships_backfill_20261212 (
    id uuid primary key
  );

  with inserted as (
    insert into public.crm_sales_memberships (auth_user_id, brand, desk_role)
    select m.auth_user_id, 'cedargrowth', 'salesperson'
    from rep_membership_map m
    returning id
  )
  insert into public.crm_sales_memberships_backfill_20261212 (id)
  select id from inserted;
end
$backfill$;
