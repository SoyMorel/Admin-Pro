-- 0043_business_public_rpcs.sql
--
-- ADITIVA — compatible con el código ya desplegado hoy (el código viejo no
-- llama a estas funciones).
--
-- B4b caso 3: hoy "businesses: public read" (using true) deja que
-- cualquiera con la clave pública haga `select * from businesses` y se
-- lleve la lista completa de clientes de la plataforma de una sola vez
-- (nombre, WhatsApp, dirección, dominio, y desde 0037 también plan y
-- vencimiento). Estas funciones devuelven UNA barbería a la vez, buscada
-- por slug, dominio o id — hay que conocerla para pedirla — y solo sus
-- columnas públicas. La migración restrictiva 0044 cierra el SELECT
-- directo.
--
-- Columnas públicas: las que muestra el sitio. NO incluye plan,
-- paid_until ni status (eso lo ve el negocio por my_business_billing, y
-- el sitio público por business_is_current: sí/no).

-- Lista única de columnas públicas (las 3 funciones devuelven esto). No se
-- le da permiso a nadie: si anon pudiera leer la vista, podría listar todo.
create or replace view public.businesses_public_columns with (security_invoker = true) as
  select id, name, slug, custom_domain, whatsapp, hero_title, hero_desc, open_hour, close_hour,
         address, schedule_text, gallery, theme_color, logo_url, theme_font,
         instagram_url, facebook_url, tiktok_url, timezone, created_at
  from public.businesses;
revoke all on public.businesses_public_columns from public, anon, authenticated;

create or replace function public.get_business_by_slug(p_slug text)
returns setof public.businesses_public_columns
language sql
stable
security definer
set search_path = public
as $$
  select * from public.businesses_public_columns where slug = lower(p_slug) limit 1;
$$;

-- Acepta el dominio con o sin "www." (add-domain lo guarda sin www).
create or replace function public.get_business_by_domain(p_domain text)
returns setof public.businesses_public_columns
language sql
stable
security definer
set search_path = public
as $$
  select * from public.businesses_public_columns
  where custom_domain = regexp_replace(lower(p_domain), '^www\.', '')
  limit 1;
$$;

create or replace function public.get_business_public(p_id uuid)
returns setof public.businesses_public_columns
language sql
stable
security definer
set search_path = public
as $$
  select * from public.businesses_public_columns where id = p_id;
$$;

revoke all on function public.get_business_by_slug(text) from public;
revoke all on function public.get_business_by_domain(text) from public;
revoke all on function public.get_business_public(uuid) from public;
grant execute on function public.get_business_by_slug(text) to anon, authenticated, service_role;
grant execute on function public.get_business_by_domain(text) to anon, authenticated, service_role;
grant execute on function public.get_business_public(uuid) to anon, authenticated, service_role;
