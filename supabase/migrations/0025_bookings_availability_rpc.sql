-- supabase/migrations/0025_bookings_availability_rpc.sql
--
-- Hallazgo I7 de la revisión final de rama de la migración a multi-tenant
-- (deferred en su momento a propósito, se cierra acá): la vista
-- bookings_availability (0012, extendida en 0020) nunca tuvo su propia
-- restricción de acceso — una vista corre con los permisos de quien la
-- creó, no de quien consulta (no tiene RLS propia), así que cualquier
-- negocio podía leer la agenda de CUALQUIER otro negocio con solo omitir
-- (o cambiar) el .eq("business_id", ...) del lado del cliente. No expone
-- datos de clientes (la vista nunca tuvo esas columnas), pero sí la
-- agenda completa de turnos — fecha/hora/profesional/duración/estado —
-- de cada negocio a los demás.
--
-- La corrección real no es una policy (las vistas no tienen RLS propia)
-- sino mover el filtro DENTRO de una función: el negocio a consultar pasa
-- a ser un parámetro obligatorio de la función, no algo que el cliente
-- puede decidir omitir.

create or replace function public.get_bookings_availability(p_business_id uuid, p_date date)
returns table (date date, "time" text, professional text, duration integer, status text)
language sql
stable
security definer
set search_path = public
as $$
  select date, "time", professional, duration, status
  from public.bookings
  where business_id = p_business_id and date = p_date;
$$;

grant execute on function public.get_bookings_availability(uuid, date) to anon, authenticated;

-- La vista queda sin uso público — app.js pasa a llamar la función de
-- arriba en vez de consultarla directo (ver getBookingsAvailability). Se
-- le revoca también la lectura (la migración 0024 ya le había sacado la
-- escritura) en vez de borrarla del todo, por las dudas de que algo
-- interno la siga necesitando vía service role (que ignora estos
-- permisos de cualquier forma).
revoke select on public.bookings_availability from anon, authenticated;
