-- supabase/migrations/0012_bookings_public_availability.sql
--
-- bookings no tiene política RLS de SELECT para anon (a propósito, protege
-- client_name/client_phone — ver 0003_services_and_bookings.sql). Pero eso
-- significa que un visitante anónimo real nunca puede leer los turnos
-- existentes: getAvailableSlots() (app.js) siempre ve la agenda vacía para
-- él y todos los horarios aparecen libres, aunque el constraint de la base
-- (bookings_no_overlap, 0011_availability.sql) sigue evitando el doble
-- booking real. Esta vista expone solo lo que hace falta para calcular
-- disponibilidad — nunca nombre ni teléfono del cliente — y corre con los
-- permisos de quien la creó (sin security_invoker), así puede leer la tabla
-- completa aunque quien consulte la vista sea anon.

create or replace view public.bookings_availability as
select date, time, professional, duration, status
from public.bookings;

grant select on public.bookings_availability to anon, authenticated;
