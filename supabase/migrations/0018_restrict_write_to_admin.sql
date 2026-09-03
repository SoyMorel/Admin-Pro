-- supabase/migrations/0018_restrict_write_to_admin.sql
--
-- Hallazgo de la auditoría de seguridad del 2026-09-01: las políticas
-- "staff write" de estas 10 tablas solo chequeaban "¿existe este usuario
-- en profiles?" — sin mirar el role. Cualquier empleado logueado podía,
-- llamando directo a la API de Supabase (sin pasar por el panel), borrar
-- servicios, cambiar el WhatsApp del negocio, eliminar barberos, etc.
--
-- La vista de un empleado (employee-shell en index.html) es de solo
-- lectura — "sus turnos de hoy, nada más" — nunca escribe en ninguna de
-- estas tablas desde la UI. Estas políticas ahora exigen role = 'admin',
-- así RLS refleja lo mismo que ya es cierto en la interfaz.
--
-- No se toca la política "public read" de estas tablas (sigue abierta a
-- anon+authenticated, hace falta para que el sitio público funcione sin
-- login), ni las tablas bookings/attendance/product_sales/stock_movements/
-- client_notes — quedaron fuera de la auditoría original, se evalúan aparte
-- si hace falta.

drop policy if exists "business_config: staff write" on public.business_config;
create policy "business_config: staff write"
  on public.business_config for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

drop policy if exists "faq: staff write" on public.faq;
create policy "faq: staff write"
  on public.faq for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

drop policy if exists "portfolio: staff write" on public.portfolio;
create policy "portfolio: staff write"
  on public.portfolio for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

drop policy if exists "products: staff write" on public.products;
create policy "products: staff write"
  on public.products for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

drop policy if exists "services: staff write" on public.services;
create policy "services: staff write"
  on public.services for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

drop policy if exists "shop_closures: staff write" on public.shop_closures;
create policy "shop_closures: staff write"
  on public.shop_closures for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

drop policy if exists "team: staff write" on public.team;
create policy "team: staff write"
  on public.team for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

drop policy if exists "team_absences: staff write" on public.team_absences;
create policy "team_absences: staff write"
  on public.team_absences for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

drop policy if exists "team_schedules: staff write" on public.team_schedules;
create policy "team_schedules: staff write"
  on public.team_schedules for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

drop policy if exists "testimonials: staff write" on public.testimonials;
create policy "testimonials: staff write"
  on public.testimonials for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));
