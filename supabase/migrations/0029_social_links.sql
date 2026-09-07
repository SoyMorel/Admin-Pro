-- 0029_social_links.sql
--
-- Links de redes sociales del negocio (Instagram/Facebook/TikTok), para
-- mostrar como iconos al final de "Encontranos" en el sitio público.
-- Opcionales: si un negocio no carga alguno, ese ícono simplemente no se
-- muestra (ver renderSocialLinks en app.js).
alter table public.businesses add column if not exists instagram_url text;
alter table public.businesses add column if not exists facebook_url text;
alter table public.businesses add column if not exists tiktok_url text;
