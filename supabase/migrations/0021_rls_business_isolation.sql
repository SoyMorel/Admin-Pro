-- supabase/migrations/0021_rls_business_isolation.sql
--
-- Tercera pieza de la migración a multi-tenant: el aislamiento real entre
-- negocios. Mismo mecanismo que ya usa la migración 0018 (comparar contra
-- profiles vía auth.uid()), con una condición más: el business_id de la
-- fila tiene que ser el mismo que el business_id del perfil de quien
-- escribe. Esto es lo que hace imposible — a nivel de base de datos, no
-- solo de la página — que un negocio toque los datos de otro, aunque
-- alguien llame a la API de Supabase directo.
--
-- Las tablas de lectura pública (team, services, portfolio, etc.) NO
-- cambian su policy de "public read" — siguen abiertas a anon, porque no
-- son datos confidenciales. El aislamiento ahí lo hace app.js filtrando
-- por business_id al pedir (Task 4), no RLS.

drop policy if exists "team: staff write" on public.team;
create policy "team: staff write"
  on public.team for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = team.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = team.business_id));

drop policy if exists "services: staff write" on public.services;
create policy "services: staff write"
  on public.services for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = services.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = services.business_id));

drop policy if exists "products: staff write" on public.products;
create policy "products: staff write"
  on public.products for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = products.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = products.business_id));

drop policy if exists "shop_closures: staff write" on public.shop_closures;
create policy "shop_closures: staff write"
  on public.shop_closures for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = shop_closures.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = shop_closures.business_id));

drop policy if exists "team_schedules: staff write" on public.team_schedules;
create policy "team_schedules: staff write"
  on public.team_schedules for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = team_schedules.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = team_schedules.business_id));

drop policy if exists "team_absences: staff write" on public.team_absences;
create policy "team_absences: staff write"
  on public.team_absences for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = team_absences.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = team_absences.business_id));

drop policy if exists "portfolio: staff write" on public.portfolio;
create policy "portfolio: staff write"
  on public.portfolio for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = portfolio.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = portfolio.business_id));

drop policy if exists "testimonials: staff write" on public.testimonials;
create policy "testimonials: staff write"
  on public.testimonials for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = testimonials.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = testimonials.business_id));

drop policy if exists "faq: staff write" on public.faq;
create policy "faq: staff write"
  on public.faq for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = faq.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = faq.business_id));

-- Tablas privadas (sin lectura pública): cualquier staff de OTRO negocio
-- queda afuera también para LEER, no solo para escribir.
drop policy if exists "attendance: staff only" on public.attendance;
create policy "attendance: staff only"
  on public.attendance for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and business_id = attendance.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and business_id = attendance.business_id));

drop policy if exists "client_notes: staff only" on public.client_notes;
create policy "client_notes: staff only"
  on public.client_notes for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and business_id = client_notes.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and business_id = client_notes.business_id));

drop policy if exists "product_sales: staff only" on public.product_sales;
create policy "product_sales: staff only"
  on public.product_sales for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and business_id = product_sales.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and business_id = product_sales.business_id));

drop policy if exists "stock_movements: staff only" on public.stock_movements;
create policy "stock_movements: staff only"
  on public.stock_movements for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and business_id = stock_movements.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and business_id = stock_movements.business_id));

-- bookings: el insert público (reserva sin login) no cambia — sigue
-- pudiendo crear un turno "pendiente" sin ver nada ajeno, porque insert
-- no lee filas existentes. La lectura/gestión de staff sí se acota.
drop policy if exists "bookings: staff read and manage" on public.bookings;
create policy "bookings: staff read and manage"
  on public.bookings for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and business_id = bookings.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and business_id = bookings.business_id));
