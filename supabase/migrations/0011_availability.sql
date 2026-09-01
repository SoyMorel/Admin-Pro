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
--
-- NOTA TÉCNICA: La expresión tsrange inline del spec
--   tsrange((date + time::time), (date + time::time) + (duration * interval '1 minute'))
-- no funciona directamente en un EXCLUDE constraint porque PostgreSQL requiere que todas
-- las funciones en una expresión de índice GiST sean IMMUTABLE (error 42P17: "functions in
-- index expression must be marked IMMUTABLE"). Aunque los operadores individuales
-- (date + time, text::time cast, interval * integer) son immutable, la evaluación de la
-- expresión completa falla cuando se intenta crearla. Por eso usamos start_time como
-- columna pre-computada mantenida por trigger: permite usar la misma tsrange en el
-- constraint pero con operandos que ya son valores almacenados, no expresiones dinámicas.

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

-- Si este ALTER falla con "conflicting key value violates exclusion
-- constraint bookings_no_overlap", ya hay turnos reales superpuestos en la
-- base (mismo peluquero, mismo día, rangos de hora que se pisan). Para
-- encontrarlos:
--   select b1.id, b2.id, b1.professional, b1.date, b1.time, b2.time
--   from bookings b1 join bookings b2 on b1.professional = b2.professional
--     and b1.date = b2.date and b1.id < b2.id
--   where b1.status <> 'cancelado' and b2.status <> 'cancelado'
--     and (b1.date + b1.time::time, b1.date + b1.time::time + (b1.duration * interval '1 minute'))
--         overlaps (b2.date + b2.time::time, b2.date + b2.time::time + (b2.duration * interval '1 minute'));
-- Hay que cambiar la hora o cancelar uno de los dos turnos en conflicto
-- antes de poder reintentar esta migración.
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
  before insert on public.bookings
  for each row
  execute function public.bookings_set_start_time();

-- Update trigger: siempre recalcula start_time desde date/time, sin importar
-- qué haya intentado poner un update en start_time directamente. El WHEN
-- que había acá antes (optimización para no recalcular en updates que no
-- tocan date/time) dejaba pasar sin recalcular cualquier update que
-- tocara start_time directamente sin tocar date/time también — un PATCH
-- autenticado a bookings ("staff read and manage" es "for all") podía así
-- fabricar un start_time que no coincidiera con date/time real de la fila,
-- indexado igual por bookings_no_overlap.
drop trigger if exists bookings_set_start_time_update on public.bookings;
create trigger bookings_set_start_time_update
  before update on public.bookings
  for each row
  execute function public.bookings_set_start_time();
