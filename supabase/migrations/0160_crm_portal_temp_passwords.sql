-- Outstanding Sales Portal temporary passwords.
-- Prepared only. Do not apply from CI. Apply by hand as one transaction:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-apply-0160.sql
-- Rollback: scripts/crm-rollback-0160.sql
-- Needs auth.users. Does not create a person, grant a role, or seed a row.
-- The row is the must-change-password flag. Only a scrypt hash is stored.
-- Deleting the row clears the flag. The plaintext password is never a column.
--
-- Access: the table is closed to every API role (forced RLS, no grants).
-- The app reaches it only through the security definer functions below,
-- executable by service_role only. search_path is empty and every name is
-- schema-qualified. The applying role must be superuser or have BYPASSRLS,
-- because FORCE RLS would otherwise hide the rows from the function owner.

do $$
begin
  if to_regclass('auth.users') is null then
    raise exception '0160 needs auth.users.';
  end if;
  if to_regclass('public.crm_portal_temp_passwords') is not null then
    raise exception '0160 is already applied.';
  end if;
end $$;

create table public.crm_portal_temp_passwords (
  auth_user_id uuid primary key,
  email text not null check (
    email = pg_catalog.lower(email)
    and char_length(email) between 3 and 200
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+$'
  ),
  password_hash text not null check (password_hash ~ '^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]{20,}\$[A-Za-z0-9_-]{40,}$'),
  must_change boolean not null default true check (must_change),
  expires_at timestamptz not null,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  unique (email)
);

comment on table public.crm_portal_temp_passwords is
  'Outstanding Sales Portal temporary password. The row is the must-change-password flag. Only a scrypt hash is stored. Deleting the row clears the flag. Not seeded.';

create index crm_portal_temp_passwords_expires_idx on public.crm_portal_temp_passwords (expires_at);

alter table public.crm_portal_temp_passwords enable row level security;
alter table public.crm_portal_temp_passwords force row level security;
revoke all on table public.crm_portal_temp_passwords from public, anon, authenticated, service_role;

create function public.crm_portal_auth_user_id(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id
  from auth.users u
  where pg_catalog.lower(pg_catalog.btrim(coalesce(u.email, ''::text))) = pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, ''::text)))
    and pg_catalog.char_length(pg_catalog.btrim(coalesce(p_email, ''::text))) > 0
  limit 1
$$;

create function public.crm_portal_temp_put(p_user_id uuid, p_email text, p_hash text, p_expires_at timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null then
    raise exception 'A user is required.' using errcode = 'check_violation';
  end if;
  if p_email is null or p_email <> pg_catalog.lower(p_email) or char_length(p_email) < 3 or char_length(p_email) > 200 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+$' then
    raise exception 'A work email is required.' using errcode = 'check_violation';
  end if;
  if p_hash is null or p_hash !~ '^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]{20,}\$[A-Za-z0-9_-]{40,}$' then
    raise exception 'The password hash is not in the expected form.' using errcode = 'check_violation';
  end if;
  if p_expires_at is null then
    raise exception 'An expiry is required.' using errcode = 'check_violation';
  end if;
  insert into public.crm_portal_temp_passwords (auth_user_id, email, password_hash, must_change, expires_at)
  values (p_user_id, p_email, p_hash, true, p_expires_at)
  on conflict (auth_user_id) do update
    set email = excluded.email,
        password_hash = excluded.password_hash,
        must_change = true,
        expires_at = excluded.expires_at,
        updated_at = pg_catalog.now();
  return true;
end
$$;

create function public.crm_portal_temp_get(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'userId', t.auth_user_id,
    'email', t.email,
    'passwordHash', t.password_hash,
    'expiresAt', t.expires_at
  )
  from public.crm_portal_temp_passwords t
  where t.auth_user_id = p_user_id
$$;

create function public.crm_portal_temp_clear(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  delete from public.crm_portal_temp_passwords where auth_user_id = p_user_id;
  get diagnostics v_n = row_count;
  return v_n > 0;
end
$$;

revoke all on function public.crm_portal_auth_user_id(text) from public, anon, authenticated;
revoke all on function public.crm_portal_temp_put(uuid, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.crm_portal_temp_get(uuid) from public, anon, authenticated;
revoke all on function public.crm_portal_temp_clear(uuid) from public, anon, authenticated;
grant execute on function public.crm_portal_auth_user_id(text) to service_role;
grant execute on function public.crm_portal_temp_put(uuid, text, text, timestamptz) to service_role;
grant execute on function public.crm_portal_temp_get(uuid) to service_role;
grant execute on function public.crm_portal_temp_clear(uuid) to service_role;

do $$
begin
  if has_table_privilege('anon', 'public.crm_portal_temp_passwords', 'select')
     or has_table_privilege('authenticated', 'public.crm_portal_temp_passwords', 'select')
     or has_table_privilege('service_role', 'public.crm_portal_temp_passwords', 'select')
     or has_function_privilege('anon', 'public.crm_portal_temp_get(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.crm_portal_temp_put(uuid,text,text,timestamptz)', 'execute')
     or not has_function_privilege('service_role', 'public.crm_portal_temp_clear(uuid)', 'execute') then
    raise exception '0160 grants are wrong.';
  end if;
end $$;
