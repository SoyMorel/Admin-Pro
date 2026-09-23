-- 0031_photos_bucket_limits.sql
--
-- ADITIVA — compatible con el código ya desplegado hoy.
--
-- Hallazgo del hardening pre-lanzamiento (sep. 2026, ver
-- docs/DECISIONES.md): el bucket "photos" no tenía límite de tamaño ni
-- de tipo de archivo a nivel de Storage — solo lo validaba app.js del
-- lado del cliente (validateImageFile, máx. 2MB, JPG/PNG), algo que
-- cualquiera puede saltarse llamando a la API de Supabase directo con la
-- clave anon. Esto pone el mismo límite como backstop del lado del
-- servidor. compressImage() ya reencoda siempre a JPEG antes de subir,
-- así que esto no cambia nada del flujo normal — solo bloquea intentos
-- de subir algo que no sea una imagen chica.
update storage.buckets
set file_size_limit = 2097152, -- 2 MiB
    allowed_mime_types = array['image/jpeg', 'image/png']
where id = 'photos';
