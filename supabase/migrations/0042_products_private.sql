-- 0042_products_private.sql
--
-- RESTRICTIVA — APLICAR DESPUÉS DEL DEPLOY. Requiere 0040 (products_public).
--
-- B4b caso 2: hoy "products: public read" (using true, anon Y
-- authenticated) deja ver el stock exacto y el umbral de "poco stock" de
-- cualquier negocio — un competidor podía scrapear el inventario, y el
-- admin de otra barbería también. Después de esto:
--   - anon no lee la tabla products (la tienda pública usa la vista
--     products_public, que dice si hay stock pero no cuánto).
--   - un usuario con sesión lee solo los productos de SU negocio.
--   - "products: staff write" (solo admins de ese negocio) no cambia.
--
-- Mismo motivo que 0041 para esperar al deploy: el código viejo lee
-- products directo y la tienda del sitio público dejaría de cargar.
--
-- Probar antes de aplicar: node scripts/preview-restrictive.mjs supabase/migrations/0042_products_private.sql
--
-- Reversión, si algo falla:
--   create policy "products: public read" on public.products for select to anon, authenticated using (true);
--   grant select on public.products to anon;

drop policy if exists "products: public read" on public.products;
drop policy if exists "products: staff read own business" on public.products;
create policy "products: staff read own business"
  on public.products for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.business_id is not null
        and profiles.business_id = products.business_id
    )
  );
revoke select on public.products from anon;
