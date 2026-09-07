-- supabase/migrations/0026_security_hardening.sql
--
-- Auditoría de seguridad enfocada en acceso a cuentas (no en aislamiento
-- entre negocios, que ya se revisó aparte). Dos correcciones de fondo
-- acá:
--
-- 1) attendance: la pestaña "Asistencia" (dentro de Barberos) solo la ve
--    un admin en la interfaz — pero la policy de escritura nunca chequeó
--    el rol, solo el negocio, así que un empleado con su propio token
--    real podía escribir ahí de todas formas llamando a la API directo
--    (nunca a través de la pantalla, pero sí posible). Esto importaba en
--    especial porque check_in/check_out son texto libre que se mostraba
--    sin escapar en el panel (ver fix aparte en app.js) — quedaba una
--    vía de que un empleado inyectara algo que se ejecutara en la
--    sesión de un admin. El escape ya cierra la ejecución; esto cierra
--    además que un empleado pueda escribir ahí para empezar, quedando
--    consistente con el resto de las tablas "solo admin" (services,
--    team, products, etc., migraciones 0018/0021).
--
-- 2) bookings: la reserva pública (sin login) no tenía techo de
--    duración ni obligaba type='client' — se probó en vivo que un
--    anónimo podía mandar una reserva de un año de duración y bloquear
--    la agenda real de un profesional por meses, o crear una fila
--    type='break' (que se ve como "descanso" en el panel) sin ser
--    staff. Se agrega un límite sano de duración (5 a 480 minutos, o
--    sea hasta 8 horas) y se fuerza type='client' en el insert público
--    — un "descanso" solo lo puede cargar staff real, vía la policy
--    "bookings: staff read and manage" que ya existe.

drop policy if exists "attendance: staff only" on public.attendance;
create policy "attendance: staff only"
  on public.attendance for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = attendance.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = attendance.business_id));

alter table public.bookings
  add constraint bookings_duration_sane check (duration between 5 and 480);

drop policy if exists "bookings: public insert" on public.bookings;
create policy "bookings: public insert"
  on public.bookings for insert
  to anon, authenticated
  with check (status = 'pendiente' and type = 'client');
