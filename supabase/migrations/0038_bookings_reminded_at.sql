-- 0038_bookings_reminded_at.sql
--
-- ADITIVA — compatible con el código ya desplegado hoy.
--
-- Tarea B5a (= Tarea 12 de docs/RIESGOS_RESIDUALES.md): bloque
-- "Recordatorios de mañana" en la agenda. Guarda cuándo se le mandó el
-- recordatorio por WhatsApp a un turno, para sacarlo de la lista de
-- pendientes. Nulo = todavía no se le recordó. No necesita policy nueva:
-- la de "bookings: staff read and manage" ya deja al staff del negocio
-- actualizar sus propios turnos.
alter table public.bookings
  add column if not exists reminded_at timestamptz;
