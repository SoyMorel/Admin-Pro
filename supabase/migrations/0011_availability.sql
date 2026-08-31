-- supabase/migrations/0011_availability.sql
--
-- Disponibilidad real de turnos por peluquero + duración del servicio.
-- Ver docs/superpowers/specs/2026-08-31-turnos-disponibilidad.md.
--
-- duration en bookings: FOTO tomada al reservar (mismo criterio que
-- service_title/price en 0003_services_and_bookings.sql) — si el servicio
-- cambia de duración después, los turnos ya cargados no se recalculan.
--
-- service_ids en team: qué servicios da cada barbero. Array simple (no
-- tabla intermedia) — consistente con el resto del proyecto, sin
-- integridad referencial por elemento (aceptado a propósito).
--
-- bookings_no_overlap: constraint real en la base, no solo del lado del
-- cliente. Sin esto, dos personas confirmando casi al mismo tiempo podrían
-- terminar las dos con el mismo peluquero en el mismo horario. btree_gist
-- permite mezclar la igualdad de "professional" con el solapamiento de
-- rango de tiempo en un mismo índice GiST.

create extension if not exists btree_gist;

alter table public.bookings
  add column if not exists duration integer not null default 30;

alter table public.team
  add column if not exists service_ids uuid[] not null default '{}';

alter table public.bookings
  add column if not exists start_time timestamp;

-- Update existing rows with computed start_time
update public.bookings
  set start_time = date + time::time
  where start_time is null;

-- Make start_time NOT NULL
alter table public.bookings
  alter column start_time set not null;

alter table public.bookings
  drop constraint if exists bookings_no_overlap;

alter table public.bookings
  add constraint bookings_no_overlap
  exclude using gist (
    professional with =,
    tsrange(
      start_time,
      start_time + (duration * interval '1 minute')
    ) with &&
  )
  where (status <> 'cancelado' and professional is not null);

-- Create trigger to maintain start_time on insert/update
create or replace function public.bookings_set_start_time()
returns trigger as $$
begin
  new.start_time := new.date + new.time::time;
  return new;
end;
$$ language plpgsql;

drop trigger if exists bookings_set_start_time on public.bookings;
create trigger bookings_set_start_time
  before insert or update on public.bookings
  for each row
  execute function public.bookings_set_start_time();
