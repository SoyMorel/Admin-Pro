-- supabase/migrations/0019_businesses_table.sql
--
-- Primera pieza de la migración a multi-tenant (ver
-- docs/superpowers/specs/2026-09-03-multi-tenant.md). business_config
-- deja de ser una fila fija (id=1) y pasa a ser esta tabla, una fila por
-- negocio. theme_color/logo_url/theme_font son la personalización visual
-- básica por negocio (Decisión 9 del spec) — nullable: sin definir, cada
-- negocio usa el look de fábrica (ver Task 9).
--
-- El negocio que ya existe hoy en la base se migra acá mismo como
-- "negocio #1", con slug fijo 'negocio-1' — así sigue siendo alcanzable
-- exactamente en la misma URL raíz que usa hoy (ver Task 4).

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  custom_domain text unique,
  whatsapp text,
  hero_title text,
  hero_desc text,
  open_hour text,
  close_hour text,
  address text,
  schedule_text text,
  gallery text[] not null default '{}',
  theme_color text,
  logo_url text,
  theme_font text,
  created_at timestamptz not null default now()
);

alter table public.businesses enable row level security;

-- Lectura pública: el sitio público necesita poder resolver "qué negocio
-- tiene este slug" sin que el visitante esté logueado.
drop policy if exists "businesses: public read" on public.businesses;
create policy "businesses: public read"
  on public.businesses for select
  to anon, authenticated
  using (true);

-- Escritura: nadie todavía (el alta autoadministrable de Task 8 usa la
-- service-role key desde server.js, que ignora RLS). No hay policy de
-- ALL/INSERT/UPDATE para authenticated a propósito — cambiar el propio
-- negocio (tema, WhatsApp, horario) pasa por server.js en tareas futuras,
-- no directo desde el cliente. (Nota: saveConfigDb en Task 5 sigue
-- escribiendo directo por ahora iguel que hoy — ver ese Task por qué eso
-- es aceptable a corto plazo.)

-- Migra el negocio existente. Si business_config todavía no tiene fila
-- (base nueva, sin usar), esto no inserta nada — fromwork queda vacío,
-- Task 2 no tiene nada que backfillear y el sistema arranca sin negocios,
-- lo cual es correcto para una base nueva.
insert into public.businesses (
  name, slug, whatsapp, hero_title, hero_desc, open_hour, close_hour,
  address, schedule_text, gallery
)
select
  coalesce(name, 'Mi negocio'), 'negocio-1', whatsapp, hero_title, hero_desc,
  open_hour, close_hour, address, schedule_text, gallery
from public.business_config
where id = 1
on conflict (slug) do nothing;
