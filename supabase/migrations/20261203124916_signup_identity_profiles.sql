-- POS SaaS Platform — signup identity/profile foundation.
-- Apply this migration together with the matching web signup changes.
-- Existing auth users are retained and backfilled with a display name only;
-- username and phone remain nullable for legacy accounts until profile editing is added.

begin;

create schema if not exists private;

create table public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  username text,
  phone_e164 text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_profiles_full_name_length_check
    check (char_length(btrim(full_name)) between 2 and 100),
  constraint user_profiles_username_format_check
    check (username is null or username ~ '^[a-z0-9][a-z0-9._-]{2,23}$'),
  constraint user_profiles_phone_e164_check
    check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{7,14}$')
);

create unique index user_profiles_username_unique
  on public.user_profiles (lower(username))
  where username is not null;

create unique index user_profiles_phone_unique
  on public.user_profiles (phone_e164)
  where phone_e164 is not null;

-- Convert Egyptian local mobile numbers and international formats to E.164.
create or replace function private.normalize_signup_phone(p_phone text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_input text := btrim(coalesce(p_phone, ''));
  v_digits text;
  v_normalized text;
begin
  if v_input = '' then
    return null;
  end if;

  v_digits := pg_catalog.regexp_replace(v_input, '[^0-9]', '', 'g');
  if pg_catalog.left(v_input, 1) = '+' then
    v_normalized := '+' || v_digits;
  elsif pg_catalog.left(v_digits, 2) = '00' then
    v_normalized := '+' || pg_catalog.substr(v_digits, 3);
  elsif v_digits ~ '^01[0125][0-9]{8}$' then
    v_normalized := '+20' || pg_catalog.substr(v_digits, 2);
  elsif pg_catalog.left(v_digits, 2) = '20' and pg_catalog.length(v_digits) = 12 then
    v_normalized := '+' || v_digits;
  else
    return null;
  end if;

  if v_normalized !~ '^\+[1-9][0-9]{7,14}$' then
    return null;
  end if;

  return v_normalized;
end;
$$;

-- Backfill current accounts without requiring them to re-register or changing auth.users.
insert into public.user_profiles (user_id, full_name)
select
  u.id,
  case
    when pg_catalog.length(pg_catalog.btrim(coalesce(u.raw_user_meta_data ->> 'full_name', ''))) between 2 and 100
      then pg_catalog.btrim(u.raw_user_meta_data ->> 'full_name')
    when pg_catalog.length(pg_catalog.btrim(pg_catalog.split_part(coalesce(u.email, ''), '@', 1))) between 2 and 100
      then pg_catalog.btrim(pg_catalog.split_part(u.email, '@', 1))
    else 'مستخدم'
  end
from auth.users as u
on conflict (user_id) do nothing;

create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_full_name text := pg_catalog.btrim(coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  v_username text := pg_catalog.lower(pg_catalog.btrim(coalesce(new.raw_user_meta_data ->> 'username', '')));
  v_phone text := private.normalize_signup_phone(new.raw_user_meta_data ->> 'phone');
  v_constraint text;
begin
  if pg_catalog.length(v_full_name) not between 2 and 100 then
    raise exception using errcode = '22023', message = 'signup_profile_fields_required';
  end if;

  if v_username !~ '^[a-z0-9][a-z0-9._-]{2,23}$' then
    raise exception using errcode = '22023', message = 'signup_profile_fields_required';
  end if;

  if v_phone is null then
    raise exception using errcode = '22023', message = 'signup_phone_invalid';
  end if;

  insert into public.user_profiles (user_id, full_name, username, phone_e164)
  values (new.id, v_full_name, v_username, v_phone);

  return new;
exception
  when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'user_profiles_username_unique' then
      raise exception using
        errcode = '23505',
        message = 'signup_username_already_exists',
        constraint = v_constraint;
    elsif v_constraint = 'user_profiles_phone_unique' then
      raise exception using
        errcode = '23505',
        message = 'signup_phone_already_exists',
        constraint = v_constraint;
    end if;
    raise;
end;
$$;

create trigger on_auth_user_created_create_profile
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

alter table public.user_profiles enable row level security;
create policy user_profiles_select_own
  on public.user_profiles
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.user_profiles from public, anon, authenticated;
grant select on public.user_profiles to authenticated;

revoke all on function private.normalize_signup_phone(text) from public, anon, authenticated;
revoke all on function private.handle_new_auth_user() from public, anon, authenticated;

commit;
