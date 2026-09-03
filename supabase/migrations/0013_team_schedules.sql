-- supabase/migrations/0013_team_schedules.sql
--
-- Horario semanal por barbero: qué días trabaja y en qué rango horario,
-- cada uno el suyo (antes todos usaban el horario general del local,
-- business_config.open_hour/close_hour, sin distinción por persona).
--
-- Una fila = un día que ese barbero trabaja. weekday sigue la convención de
-- Date#getDay() en JS (0=domingo, 1=lunes, … 6=sábado) para no tener que
-- traducir nada al calcular disponibilidad (ver getAvailableSlots en app.js).
-- Un barbero sin NINGUNA fila acá usa el horario general del local todos
-- los días — igual que team.service_ids vacío significa "da todos los
-- servicios": así ningún barbero ya cargado se rompe por no configurar esto.
--
-- Público de solo lectura (igual que team/services) porque el wizard de
-- reserva lo necesita para calcular disponibilidad incluso sin que el
-- visitante haya iniciado sesión — no hay ningún dato sensible acá.

create table if not exists public.team_schedules (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.team (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null check (end_time > start_time),
  created_at timestamptz not null default now(),
  unique (team_id, weekday)
);

alter table public.team_schedules enable row level security;

drop policy if exists "team_schedules: public read" on public.team_schedules;
create policy "team_schedules: public read"
  on public.team_schedules for select
  to anon, authenticated
  using (true);

drop policy if exists "team_schedules: staff write" on public.team_schedules;
create policy "team_schedules: staff write"
  on public.team_schedules for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid()))
  with check (exists (select 1 from public.profiles where id = auth.uid()));
