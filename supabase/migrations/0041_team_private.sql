-- 0041_team_private.sql
--
-- RESTRICTIVA — APLICAR DESPUÉS DEL DEPLOY. Requiere 0040 (team_public).
--
-- B4b caso 1: hoy la policy "team: public read" (using true, para anon Y
-- authenticated) deja que cualquiera lea el % de comisión de cada barbero
-- de cualquier negocio — un visitante con la clave pública, y también el
-- admin de OTRA barbería con su sesión. Después de esto:
--   - anon no lee la tabla team (el sitio público usa la vista team_public).
--   - un usuario con sesión lee solo el equipo de SU negocio (admin o
--     empleado), para la pantalla de comisiones.
--   - "team: staff write" (solo admins de ese negocio) no cambia.
--
-- Por qué recién después del deploy: el código viejo lee team directo
-- desde el sitio público; con esto aplicado antes, la sección "Equipo" y
-- la reserva dejan de funcionar para los visitantes.
--
-- Probar antes de aplicar: node scripts/preview-restrictive.mjs supabase/migrations/0041_team_private.sql
--
-- Reversión, si algo falla:
--   create policy "team: public read" on public.team for select to anon, authenticated using (true);
--   grant select on public.team to anon;

drop policy if exists "team: public read" on public.team;
drop policy if exists "team: staff read own business" on public.team;
create policy "team: staff read own business"
  on public.team for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.business_id is not null
        and profiles.business_id = team.business_id
    )
  );
revoke select on public.team from anon;
