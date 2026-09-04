-- supabase/migrations/0020_business_id_columns.sql
--
-- Segunda pieza de la migración a multi-tenant: le pone la etiqueta
-- "de qué negocio es" a cada fila que ya existe en la base. Se agrega
-- NULLABLE primero, se backfillea contra 'negocio-1' (Task 1), y recién
-- después se pone NOT NULL — así ninguna fila existente se rompe en el
-- camino.
--
-- bookings_no_overlap (0011_availability.sql) hoy compara "mismo
-- professional, mismo rango de horario" SIN mirar de qué negocio es cada
-- turno — con dos negocios en la misma base, un barbero llamado "Juan" en
-- el Negocio A bloquearía por error un horario del "Juan" del Negocio B.
-- Se recrea el constraint agregando business_id a la igualdad.

do $$
declare
  neg1 uuid;
begin
  select id into neg1 from public.businesses where slug = 'negocio-1';

  -- Si no hay negocio-1 (base nueva, sin datos previos), no hay nada que
  -- backfillear — las columnas quedan agregadas igual, listas para que
  -- el alta autoadministrable (Task 8) las llene desde cero.
  perform 1;

  alter table public.attendance add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.bookings add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.client_notes add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.faq add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.portfolio add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.product_sales add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.products add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.profiles add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.services add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.shop_closures add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.stock_movements add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.team add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.team_absences add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.team_schedules add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.testimonials add column if not exists business_id uuid references public.businesses(id) on delete cascade;

  if neg1 is not null then
    update public.attendance set business_id = neg1 where business_id is null;
    update public.bookings set business_id = neg1 where business_id is null;
    update public.client_notes set business_id = neg1 where business_id is null;
    update public.faq set business_id = neg1 where business_id is null;
    update public.portfolio set business_id = neg1 where business_id is null;
    update public.product_sales set business_id = neg1 where business_id is null;
    update public.products set business_id = neg1 where business_id is null;
    update public.profiles set business_id = neg1 where business_id is null;
    update public.services set business_id = neg1 where business_id is null;
    update public.shop_closures set business_id = neg1 where business_id is null;
    update public.stock_movements set business_id = neg1 where business_id is null;
    update public.team set business_id = neg1 where business_id is null;
    update public.team_absences set business_id = neg1 where business_id is null;
    update public.team_schedules set business_id = neg1 where business_id is null;
    update public.testimonials set business_id = neg1 where business_id is null;
  end if;
end $$;

-- NOT NULL recién después del backfill. Si esto falla con "column
-- contains null values", significa que había filas huérfanas sin
-- negocio-1 para asignarles (base con datos pero sin fila en
-- business_config) — hay que revisar a mano antes de reintentar.
alter table public.attendance alter column business_id set not null;
alter table public.bookings alter column business_id set not null;
alter table public.client_notes alter column business_id set not null;
alter table public.faq alter column business_id set not null;
alter table public.portfolio alter column business_id set not null;
alter table public.product_sales alter column business_id set not null;
alter table public.products alter column business_id set not null;
alter table public.profiles alter column business_id set not null;
alter table public.services alter column business_id set not null;
alter table public.shop_closures alter column business_id set not null;
alter table public.stock_movements alter column business_id set not null;
alter table public.team alter column business_id set not null;
alter table public.team_absences alter column business_id set not null;
alter table public.team_schedules alter column business_id set not null;
alter table public.testimonials alter column business_id set not null;

-- Recrear bookings_no_overlap con business_id en la igualdad.
alter table public.bookings drop constraint if exists bookings_no_overlap;
alter table public.bookings
  add constraint bookings_no_overlap
  exclude using gist (
    business_id with =,
    professional with =,
    tsrange(
      start_time,
      start_time + (duration * interval '1 minute')
    ) with &&
  )
  where (status <> 'cancelado' and professional is not null);

-- Recrear la vista de disponibilidad pública con business_id — sin esto,
-- getAvailableSlots (Task 6) no podría filtrar por negocio. business_id
-- va AL FINAL de la lista de columnas, no al principio: CREATE OR REPLACE
-- VIEW de Postgres solo permite agregar columnas nuevas al final de una
-- vista existente, nunca reordenar ni insertar en medio de las que ya
-- había (la vista original de 0012_bookings_public_availability.sql
-- empieza con "date"). El orden de columnas no le importa a nada que lea
-- esta vista (se accede por nombre, no por posición).
create or replace view public.bookings_availability as
select date, time, professional, duration, status, business_id
from public.bookings;

grant select on public.bookings_availability to anon, authenticated;

-- business_config queda reemplazada por businesses (Task 1) — ya migrada,
-- sin más código que la lea (Task 5 la reemplaza en app.js).
drop table if exists public.business_config;
