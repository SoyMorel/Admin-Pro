-- supabase/migrations/0006_attendance_and_clients.sql
--
-- attendance: check-in/check-out log from the Barberos tab. Replaces
-- sr_attendance.
--
-- client_notes: free-text notes per client, from the Clientes (CRM) tab.
-- Replaces sr_client_notes. Keyed by client_key = phone number, or the
-- client's name if no phone is on file — this matches how the current
-- app.js identifies a "client" (there's no separate clients table; a
-- client is inferred from their bookings' clientPhone/clientName).

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  professional text not null,
  attendance_date date not null,
  check_in text,
  check_out text,
  created_at timestamptz not null default now()
);

create table if not exists public.client_notes (
  client_key text primary key,
  notes text,
  updated_at timestamptz not null default now()
);

alter table public.attendance enable row level security;
alter table public.client_notes enable row level security;

drop policy if exists "attendance: staff only" on public.attendance;
create policy "attendance: staff only"
  on public.attendance for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid()))
  with check (exists (select 1 from public.profiles where id = auth.uid()));

drop policy if exists "client_notes: staff only" on public.client_notes;
create policy "client_notes: staff only"
  on public.client_notes for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid()))
  with check (exists (select 1 from public.profiles where id = auth.uid()));
