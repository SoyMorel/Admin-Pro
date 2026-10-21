-- 0039_products_in_stock.sql
--
-- ADITIVA — compatible con el código ya desplegado hoy.
--
-- B4b caso 2: el sitio público solo necesita saber SI un producto tiene
-- stock, no cuántas unidades ni el umbral de "poco stock" (datos internos
-- del negocio). Columna calculada por la base (nadie la escribe a mano,
-- se actualiza sola con cada cambio de stock), para que la migración
-- restrictiva 0041 pueda dejarle a anon solo esta columna.
alter table public.products
  add column if not exists in_stock boolean generated always as (coalesce(stock, 0) > 0) stored;
