-- supabase/migrations/0015_team_absences.sql
--
-- Ausencia puntual de un barbero (falta un día concreto), distinta del
-- horario semanal recurrente (team_schedules): esto no cambia qué días
-- trabaja normalmente, solo bloquea una fecha puntual. getAvailableSlots
-- (app.js) la consulta junto con team_schedules para ese barbero y esa
-- fecha; si hay una fila acá, no aparece disponible ese día aunque su
-- horario semanal diga que sí trabaja.
--
-- Público de solo lectura por el mismo motivo que team_schedules: el
-- wizard de reserva la necesita sin que el visitante haya iniciado sesión.

create table if not exists public.team_absences (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.team (id) on delete cascade,
  date date not null,
  reason text,
  created_at timestamptz not null default now(),
  unique (team_id, date)
);

alter table public.team_absences enable row level security;

drop policy if exists "team_absences: public read" on public.team_absences;
create policy "team_absences: public read"
  on public.team_absences for select
  to anon, authenticated
  using (true);

drop policy if exists "team_absences: staff write" on public.team_absences;
create policy "team_absences: staff write"
  on public.team_absences for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid()))
  with check (exists (select 1 from public.profiles where id = auth.uid()));
