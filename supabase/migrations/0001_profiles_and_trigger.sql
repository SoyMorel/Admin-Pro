-- supabase/migrations/0001_profiles_and_trigger.sql
--
-- profiles: one row per Supabase Auth user, carrying the business role
-- Supabase Auth itself doesn't have. A trigger creates this row the moment
-- someone signs up (including when an admin creates a user from the
-- Usuarios tab in Plan 3 — auth.admin.createUser() also inserts into
-- auth.users, which fires this same trigger).
--
-- role defaults to 'employee'. There is no client-facing way to become
-- 'admin' except an existing admin changing it from the Usuarios tab
-- (Plan 3) or, before any admin exists, a manual update run once in the
-- Supabase SQL editor:
--   update public.profiles set role = 'admin' where email = 'you@example.com';

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  role text not null default 'employee' check (role in ('admin', 'employee')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles: user reads own row" on public.profiles;
create policy "profiles: user reads own row"
  on public.profiles for select
  using (id = auth.uid());

drop policy if exists "profiles: user updates own row" on public.profiles;
-- Deliberately no CREATE POLICY for update: clients should not be able to
-- change their role. Role changes only happen via the admin Usuarios tab
-- (Plan 3), whose server.js API talks to Supabase with the service_role
-- key — that key bypasses RLS entirely, so no client-side update policy is
-- needed (or wanted) for this to work.

-- Inserts only ever happen via the trigger below (security definer, so it
-- runs with the privileges of the function owner, not the calling user) —
-- there is deliberately no insert policy for regular clients.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, role)
  values (new.id, new.email, 'employee');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
