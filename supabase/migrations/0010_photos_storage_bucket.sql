-- supabase/migrations/0010_photos_storage_bucket.sql
--
-- Bucket público para las fotos de la landing (portfolio, productos, equipo,
-- galería del hero/reseñas). Antes compressImage() (app.js) las convertía a
-- base64 y ese texto enorme se guardaba directo en la columna de la fila
-- (portfolio.image, products.image, team.photo, business_config.gallery) —
-- eso hacía lentísima cualquier consulta que trajera varias filas con foto,
-- portfolio en particular. Ahora esas columnas siguen siendo texto (no
-- hace falta tocar su tipo), pero guardan la URL pública del archivo acá
-- en vez del base64 completo.

insert into storage.buckets (id, name, public)
values ('photos', 'photos', true)
on conflict (id) do nothing;

drop policy if exists "photos: public read" on storage.objects;
create policy "photos: public read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'photos');

drop policy if exists "photos: staff write" on storage.objects;
create policy "photos: staff write"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'photos'
    and exists (select 1 from public.profiles where id = auth.uid())
  )
  with check (
    bucket_id = 'photos'
    and exists (select 1 from public.profiles where id = auth.uid())
  );
