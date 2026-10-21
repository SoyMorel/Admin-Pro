-- 0044_businesses_private.sql
--
-- RESTRICTIVA — APLICAR DESPUÉS DEL DEPLOY. Requiere 0043 (RPCs).
--
-- B4b caso 3: cierra el `select * from businesses` abierto a cualquiera.
-- Después de esto:
--   - anon no lee la tabla: el sitio público usa get_business_by_slug /
--     get_business_by_domain / get_business_public (una barbería a la vez,
--     solo columnas públicas).
--   - un usuario con sesión lee solo la fila de SU negocio (antes: todas).
--   - "businesses: staff write" no cambia. Ojo: un UPDATE con WHERE también
--     necesita poder VER la fila; la policy de lectura propia de acá abajo
--     es la que mantiene funcionando "Guardar" en Página principal.
--     Probado con scripts/preview-restrictive.mjs antes de aplicar.
--
-- Por qué recién después del deploy: el código viejo busca el negocio con
-- un select directo a businesses; con esto aplicado antes, ningún sitio
-- público resuelve su negocio (todos irían a la página 404).
--
-- Probar antes de aplicar: node scripts/preview-restrictive.mjs supabase/migrations/0044_businesses_private.sql
--
-- Reversión, si algo falla:
--   create policy "businesses: public read" on public.businesses for select to anon, authenticated using (true);
--   grant select on public.businesses to anon;

drop policy if exists "businesses: public read" on public.businesses;
drop policy if exists "businesses: staff read own business" on public.businesses;
create policy "businesses: staff read own business"
  on public.businesses for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.business_id is not null
        and profiles.business_id = businesses.id
    )
  );
revoke select on public.businesses from anon;
