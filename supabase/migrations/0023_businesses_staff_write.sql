-- supabase/migrations/0023_businesses_staff_write.sql
--
-- Bug real encontrado durante Task 5 de la migración a multi-tenant
-- (docs/superpowers/plans/2026-09-03-multi-tenant.md): la migración
-- 0019_businesses_table.sql dejó `businesses` sin ninguna policy de
-- escritura para `authenticated` a propósito, con la idea (declarada en
-- su propio comentario) de que cambiar los datos del negocio pasara por
-- server.js en vez de directo desde el cliente. Esa idea no coincide con
-- cómo está armado el resto de esta app: TODOS los demás guardados del
-- panel admin (equipo, servicios, productos, etc.) escriben directo
-- desde el cliente con el mismo patrón — Task 5 sigue exactamente ese
-- mismo patrón para `getConfig()`/`saveConfigDb()`, así que sin esta
-- policy, "Guardar cambios" en Datos del negocio queda en un no-op
-- silencioso (Supabase no tira error al actualizar 0 filas, así que se
-- ve como que funcionó cuando en realidad no cambió nada).
--
-- Se agrega la misma policy que ya tienen las demás tablas del negocio
-- (Task 3, migración 0021): admin de ESE negocio, comparando contra
-- profiles.business_id — acá se compara contra businesses.id en vez de
-- una columna business_id, porque esta fila ES el negocio, no una fila
-- que le pertenece a uno.

drop policy if exists "businesses: staff write" on public.businesses;
create policy "businesses: staff write"
  on public.businesses for update
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = businesses.id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = businesses.id));
