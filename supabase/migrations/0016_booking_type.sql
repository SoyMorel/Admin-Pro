-- supabase/migrations/0016_booking_type.sql
--
-- Descanso/almuerzo de un barbero en medio del turno: se modela como una
-- fila más de bookings (mismo professional/date/time/duration que un turno
-- real), así el constraint bookings_no_overlap (0011_availability.sql) y
-- bookings_availability (0012) ya lo bloquean para clientes sin cambio
-- ninguno — type solo distingue, en el panel admin, si una fila ocupada es
-- un cliente real o un bloqueo de descanso (client_name sigue NOT NULL:
-- para type='break' el admin guarda "Descanso" ahí, no un nombre real).

alter table public.bookings
  add column if not exists type text not null default 'client' check (type in ('client', 'break'));
