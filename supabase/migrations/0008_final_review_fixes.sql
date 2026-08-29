-- supabase/migrations/0008_final_review_fixes.sql
--
-- Fixes from the final whole-branch review of this migration plan (Tasks
-- 0-7). Each block below is independently idempotent, matching every prior
-- migration's convention (drop policy if exists ... ; create policy ...).
--
-- Note on 0001_profiles_and_trigger.sql: that file's comment claiming role
-- changes go through "an admin-authenticated stored procedure" was wrong —
-- there is no such procedure; Plan 3's server.js API uses the service_role
-- key directly, which bypasses RLS. That's a comment-only correction, made
-- directly in 0001 rather than here, since it changes no DDL.

-- 1. bookings: public insert must not let an anonymous client set their own
-- status (or anything else) to a non-pending value. A public booking can
-- only ever start as 'pendiente' — only staff (via "bookings: staff read
-- and manage") can move it to confirmado/atendido/cancelado.
drop policy if exists "bookings: public insert" on public.bookings;
create policy "bookings: public insert"
  on public.bookings for insert
  to anon, authenticated
  with check (status = 'pendiente');

-- 7. client_notes.updated_at never actually changed on edit — a plain
-- `default now()` only fires on insert. Shared trigger function, reusable
-- by any future table that needs the same "touch on update" behavior.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_client_notes_updated_at on public.client_notes;
create trigger set_client_notes_updated_at
  before update on public.client_notes
  for each row execute function public.set_updated_at();

-- 9. profiles: user reads own row had no explicit `to` clause (defaults to
-- `public`), unlike every other policy in this schema, which always says
-- who it applies to. Not exploitable (auth.uid() is NULL for anon, so the
-- policy matches nothing for them) but worth closing for consistency in a
-- template whose security model depends on reading every policy's `to`.
drop policy if exists "profiles: user reads own row" on public.profiles;
create policy "profiles: user reads own row"
  on public.profiles for select
  to authenticated
  using (id = auth.uid());

-- 10. Defense-in-depth: Supabase's default grants give `anon` table-level
-- DELETE/INSERT/UPDATE/TRUNCATE on these tables. Not currently exploitable
-- (RLS blocks all of it, and none of these tables has an anon policy), but
-- revoking the grant means an accidental future `disable row level
-- security` on one of these tables doesn't immediately become catastrophic.
revoke all on public.attendance, public.client_notes, public.product_sales, public.stock_movements from anon;
