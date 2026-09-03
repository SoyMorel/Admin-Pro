-- supabase/migrations/0014_shop_closures.sql
--
-- Días puntuales en que el local no abre (feriados, vacaciones, etc.),
-- distinto del horario semanal recurrente (business_config.open_hour/
-- close_hour). Una fila = un día cerrado. El selector de fecha público y
-- getAvailableSlots (app.js) lo consultan para no ofrecer turnos ese día.
--
-- Público de solo lectura por el mismo motivo que team_schedules: el
-- wizard de reserva lo necesita sin que el visitante haya iniciado sesión.

create table if not exists public.shop_closures (
  id uuid primary key default gen_random_uuid(),
  date date not null unique,
  reason text,
  created_at timestamptz not null default now()
);

alter table public.shop_closures enable row level security;

drop policy if exists "shop_closures: public read" on public.shop_closures;
create policy "shop_closures: public read"
  on public.shop_closures for select
  to anon, authenticated
  using (true);

drop policy if exists "shop_closures: staff write" on public.shop_closures;
create policy "shop_closures: staff write"
  on public.shop_closures for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid()))
  with check (exists (select 1 from public.profiles where id = auth.uid()));
