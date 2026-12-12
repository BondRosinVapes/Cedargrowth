-- NOT APPLIED - requires Gary's explicit approval
--
-- crm_portal_contacts. The 2026-12-12 audit found 9 duplicate groups
-- (10 extra rows) on the same account_id and email, and 101 rows with a
-- null account_id. This file does not delete the null account_id rows.
--
-- Run in the SQL editor as postgres (bypassrls). service_role cannot delete
-- from this table. The report queries below are safe to run on their own.
-- The DO block at the bottom is the only writer. It aborts, and writes
-- nothing, unless the exact-duplicate set is still 10 extra rows in 9 groups.
--
-- An exact duplicate matches the oldest row in its group (created_at, then id)
-- on brand, name, title, phone, notes, and is_buyer, with the same account_id
-- and the same email after trim and lowercase. A same-email row that differs
-- in any of those fields is kept, and the count guard then fails so a person
-- can look at it.
--
-- The report prints id, created_at, and created_by for the null account_id
-- rows. It does not print name, email, or phone. Look a row up by id if you
-- need those fields. Do not paste the result into a pull request.
--
-- ROLLBACK (only after the DO block has committed)
-- insert into public.crm_portal_contacts (
--   id, brand, account_id, name, title, email, phone, notes, is_buyer, created_by, created_at
-- )
-- select
--   b.id, b.brand, b.account_id, b.name, b.title, b.email, b.phone, b.notes, b.is_buyer, b.created_by, b.created_at
-- from public.crm_portal_contacts_backup_20261212 b
-- where not exists (select 1 from public.crm_portal_contacts c where c.id = b.id);
-- -- drop table public.crm_portal_contacts_backup_20261212; -- after the restore is confirmed

-- Report: rows with no account. Audit count was 101. This does not delete.
select count(*) as null_account_rows
from public.crm_portal_contacts
where account_id is null;

select id, created_at, created_by
from public.crm_portal_contacts
where account_id is null
order by created_at, id;

-- Preview: groups that share an account and an email. UUIDs only, no contact fields.
select account_id, count(*) as rows_in_group, count(*) - 1 as extra_rows
from public.crm_portal_contacts
where account_id is not null
  and email is not null
  and btrim(email) <> ''
group by account_id, lower(btrim(email))
having count(*) > 1
order by extra_rows desc, account_id;

do $dedupe$
declare
  extra_count bigint;
  group_count bigint;
  deleted_count bigint;
begin
  if to_regclass('public.crm_portal_contacts_backup_20261212') is not null then
    raise exception 'backup table crm_portal_contacts_backup_20261212 already exists; refusing to overwrite it';
  end if;

  create temp table portal_contact_extras on commit drop as
  with ranked as (
    select
      c.id,
      c.account_id,
      c.brand,
      c.name,
      c.title,
      c.email,
      c.phone,
      c.notes,
      c.is_buyer,
      c.created_at,
      row_number() over (
        partition by c.account_id, lower(btrim(c.email))
        order by c.created_at, c.id
      ) as rn
    from public.crm_portal_contacts c
    where c.account_id is not null
      and c.email is not null
      and btrim(c.email) <> ''
  ),
  keepers as (
    select * from ranked where rn = 1
  )
  select e.id, e.account_id, lower(btrim(e.email)) as email_key
  from ranked e
  join keepers k
    on k.account_id = e.account_id
   and lower(btrim(k.email)) = lower(btrim(e.email))
  where e.rn > 1
    and e.brand is not distinct from k.brand
    and e.name is not distinct from k.name
    and e.title is not distinct from k.title
    and e.phone is not distinct from k.phone
    and e.notes is not distinct from k.notes
    and e.is_buyer is not distinct from k.is_buyer;

  select count(*) into extra_count from portal_contact_extras;
  select count(*) into group_count from (
    select account_id, email_key from portal_contact_extras group by account_id, email_key
  ) g;

  if extra_count <> 10 or group_count <> 9 then
    raise exception 'refusing to delete: expected 10 exact extras in 9 groups, found % extras in % groups', extra_count, group_count;
  end if;

  create table public.crm_portal_contacts_backup_20261212 as
  select * from public.crm_portal_contacts;

  delete from public.crm_portal_contacts c
  using portal_contact_extras e
  where c.id = e.id;
  get diagnostics deleted_count = row_count;

  if deleted_count <> 10 then
    raise exception 'deleted % rows, expected 10; the transaction will roll back', deleted_count;
  end if;
end
$dedupe$;
