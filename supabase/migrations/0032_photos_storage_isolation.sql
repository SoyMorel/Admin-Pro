-- 0032_photos_storage_isolation.sql
--
-- APLICAR DESPUÉS DEL DEPLOY
--
-- RESTRICTIVA — revoca un permiso que el código VIEJO en producción
-- todavía usa hoy (subir sin carpeta, a la raíz del bucket). No aplicar
-- hasta que el deploy con el app.js nuevo (uploadPhoto sube a
-- "<business_id>/<uuid>.jpg") ya esté online — si se aplica antes, todo
-- negocio se queda sin poder subir fotos hasta que el deploy nuevo
-- llegue. Ver docs/PASOS_MANUALES.md para el orden exacto.
--
-- Hallazgo del hardening pre-lanzamiento (sep. 2026, ver
-- docs/DECISIONES.md): "photos: staff write" (0010_photos_storage_bucket.sql)
-- dejaba escribir/pisar/borrar CUALQUIER archivo del bucket a CUALQUIER
-- usuario con una fila en profiles, sin mirar de qué negocio era ni a
-- qué carpeta apuntaba — un empleado del Negocio A podía borrar o
-- reemplazar fotos del Negocio B con solo saber (o adivinar) la URL.
--
-- Se reemplaza por 3 policies (insert/update/delete) que exigen: el
-- usuario es ADMIN de un negocio real (business_id not null) y el
-- primer segmento de la ruta del archivo es exactamente ese business_id.
-- Decisión explícita del pedido original: solo admin, no cualquier
-- staff — un empleado (role='employee') deja de poder subir/cambiar
-- fotos (servicios, equipo, productos, portfolio, galería, logo) una
-- vez aplicada esta migración. Si eso rompe un flujo que se usa hoy,
-- ver docs/DECISIONES.md para el detalle y cómo revertir solo esa
-- condición.
--
-- La lectura pública ("photos: public read") NO cambia — sigue
-- abierta a todos, incluidos los archivos viejos subidos sin carpeta.
-- Esos archivos viejos quedan de hecho inmutables: como no tienen
-- ningún segmento de carpeta que sea un business_id real, ninguna de
-- las policies nuevas los va a dejar pisar ni borrar (y no hace falta:
-- service_role, que es lo único que los tocó alguna vez, ignora RLS).

drop policy if exists "photos: staff write" on storage.objects;

create policy "photos: staff insert own business"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'photos'
    and exists (
      select 1 from public.profiles
      where id = auth.uid()
        and role = 'admin'
        and business_id is not null
        and business_id::text = (storage.foldername(name))[1]
    )
  );

create policy "photos: staff update own business"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'photos'
    and exists (
      select 1 from public.profiles
      where id = auth.uid()
        and role = 'admin'
        and business_id is not null
        and business_id::text = (storage.foldername(name))[1]
    )
  )
  with check (
    bucket_id = 'photos'
    and exists (
      select 1 from public.profiles
      where id = auth.uid()
        and role = 'admin'
        and business_id is not null
        and business_id::text = (storage.foldername(name))[1]
    )
  );

create policy "photos: staff delete own business"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'photos'
    and exists (
      select 1 from public.profiles
      where id = auth.uid()
        and role = 'admin'
        and business_id is not null
        and business_id::text = (storage.foldername(name))[1]
    )
  );
