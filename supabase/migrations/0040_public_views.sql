-- 0040_public_views.sql
--
-- ADITIVA — compatible con el código ya desplegado hoy (el código viejo no
-- usa estas vistas). Requiere 0039 (products.in_stock).
--
-- B4b casos 1 y 2: "vitrinas" públicas con SOLO las columnas que necesita
-- el sitio público. Las usa cualquier visitante, tenga o no sesión (un
-- admin de una barbería que mira el sitio de otra también pasa por acá).
-- Así, las tablas team y products pueden volverse privadas (migraciones
-- restrictivas 0041 y 0042): solo el staff de cada negocio lee las suyas.
--
--   team_public      sin commission_rate (dato interno: cuánto cobra cada barbero)
--   products_public  sin stock ni low_stock_threshold; con in_stock (sí/no)
--
-- security_invoker = false A PROPÓSITO: la vista se ejecuta con los
-- permisos de su dueño, no con los de quien consulta — por eso sigue
-- funcionando cuando anon ya no puede leer la tabla. Expone todas las
-- filas de todos los negocios, igual que la policy "public read" de hoy:
-- son datos que ya se muestran en el sitio de cada negocio. (El linter de
-- Supabase marca este tipo de vista como "security definer view"; acá es
-- intencional.)

create or replace view public.team_public with (security_invoker = false) as
  select id, name, photo, service_ids, business_id, created_at
  from public.team;

create or replace view public.products_public with (security_invoker = false) as
  select id, name, price, image, in_stock, business_id, created_at
  from public.products;

revoke all on public.team_public, public.products_public from public, anon, authenticated;
grant select on public.team_public, public.products_public to anon, authenticated;
