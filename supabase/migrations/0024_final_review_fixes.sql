-- supabase/migrations/0024_final_review_fixes.sql
--
-- Ronda de fix consolidada de la revisión final de rama completa del plan
-- de multi-tenant (docs/superpowers/plans/2026-09-03-multi-tenant.md,
-- "Revisión final de rama completa"). Cubre los 3 hallazgos de esa
-- revisión que requieren cambios de esquema (C1, I2, I3) — C2, I1 e I4 se
-- resuelven en server.js/app.js, sin SQL.

-- ------------------------------------------------------------------
-- C1: bookings_availability nunca tuvo sus privilegios de escritura
-- revocados de anon/authenticated — Supabase deja INSERT/UPDATE/DELETE
-- abiertos por defecto en una vista auto-updatable de una sola tabla, y
-- RLS de la tabla base bookings NO aplica cuando se pasa por la vista
-- (no tiene security_invoker). Probado en vivo: un anon podía UPDATE y
-- DELETE turnos de CUALQUIER negocio a través de la vista. No tocar
-- security_invoker (dejarlo off) — prendiéndolo la vista devolvería 0
-- filas a anon y rompería el wizard público de reservas.
-- ------------------------------------------------------------------
revoke all on public.bookings_availability from anon, authenticated;
grant select on public.bookings_availability to anon, authenticated;

-- ------------------------------------------------------------------
-- I2: client_key (teléfono del cliente) era PRIMARY KEY global — dos
-- negocios con un cliente de mismo teléfono chocaban, y una vez
-- arreglado I1 (business_id en el upsert), un upsert de un negocio
-- ajeno intentaría pisar la fila del otro y RLS lo bloquearía en
-- silencio (0 filas afectadas, sin error). Pasa a ser compuesta.
-- Nombre de constraint confirmado contra la base real antes de escribir
-- esto (information_schema.table_constraints): client_notes_pkey.
-- ------------------------------------------------------------------
alter table public.client_notes drop constraint client_notes_pkey;
alter table public.client_notes add primary key (business_id, client_key);

-- ------------------------------------------------------------------
-- I3: date era UNIQUE global en vez de por negocio — un feriado cargado
-- por un negocio le bloqueaba esa fecha a todos los demás.
-- Nombre de constraint confirmado contra la base real antes de escribir
-- esto (information_schema.table_constraints): shop_closures_date_key.
-- ------------------------------------------------------------------
alter table public.shop_closures drop constraint shop_closures_date_key;
alter table public.shop_closures add constraint shop_closures_business_date_unique unique (business_id, date);
