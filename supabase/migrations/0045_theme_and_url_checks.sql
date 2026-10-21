-- 0045_theme_and_url_checks.sql
--
-- ADITIVA — compatible con el código ya desplegado hoy: verificado el
-- 21/10/2026 que todos los valores guardados cumplen estas reglas (0
-- inválidos en las 9 columnas), así que ninguna fila existente se rechaza.
--
-- B4a (Tarea 8 de RIESGOS_RESIDUALES): segunda barrera, en la base, de lo
-- que app.js ya valida al mostrar (safeUrl, applyBusinessTheme). Si alguien
-- escribe directo por la API saltándose el panel (o desde una cuenta de
-- admin robada), la base rechaza:
--   - theme_color que no sea #rrggbb
--   - theme_font que no sea una de las claves de THEME_FONTS (app.js)
--   - URLs de imágenes / logo / galería / redes que no sean https:// o que
--     tengan comillas, espacios, paréntesis, <>, backslash o backtick
-- '' (vacío) sigue permitido: el código lo usa como "sin foto".

create or replace function public.is_safe_https_url(url text)
returns boolean
language sql
immutable
as $$
  select url is null or url = '' or url ~ '^https://[^[:space:]"''()<>\\`]+$';
$$;

create or replace function public.all_safe_https_urls(urls text[])
returns boolean
language sql
immutable
as $$
  select coalesce(bool_and(public.is_safe_https_url(u)), true) from unnest(urls) as u;
$$;

do $$
declare
  c record;
begin
  for c in
    select * from (values
      ('businesses', 'businesses_theme_color_check', 'theme_color is null or theme_color ~ ''^#[0-9a-fA-F]{6}$'''),
      ('businesses', 'businesses_theme_font_check', 'theme_font is null or theme_font in (''default'', ''poppins'', ''merriweather'')'),
      ('businesses', 'businesses_logo_url_check', 'public.is_safe_https_url(logo_url)'),
      ('businesses', 'businesses_instagram_url_check', 'public.is_safe_https_url(instagram_url)'),
      ('businesses', 'businesses_facebook_url_check', 'public.is_safe_https_url(facebook_url)'),
      ('businesses', 'businesses_tiktok_url_check', 'public.is_safe_https_url(tiktok_url)'),
      ('businesses', 'businesses_gallery_check', 'public.all_safe_https_urls(gallery)'),
      ('services', 'services_image_check', 'public.is_safe_https_url(image)'),
      ('products', 'products_image_check', 'public.is_safe_https_url(image)'),
      ('team', 'team_photo_check', 'public.is_safe_https_url(photo)'),
      ('portfolio', 'portfolio_image_check', 'public.is_safe_https_url(image)')
    ) as t(tbl, name, expr)
  loop
    if not exists (select 1 from pg_constraint where conname = c.name) then
      execute format('alter table public.%I add constraint %I check (%s)', c.tbl, c.name, c.expr);
    end if;
  end loop;
end $$;
