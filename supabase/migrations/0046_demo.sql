-- 0046_demo.sql
--
-- ADITIVA — compatible con el código ya desplegado (no cambia nada de lo
-- que hoy lee o escribe el sitio ni el panel).
--
-- El negocio negocio-1 ("Studio Reservas") es el DEMO PÚBLICO que muestran
-- las vendedoras (decisión del operador, 26/10/2026): datos ficticios, se
-- restaura solo todas las noches y con un botón. Esto agrega:
--   - businesses.is_demo: la marca. Solo el operador la cambia (mismo
--     guardia que plan/paid_until/status).
--   - demo_snapshots: la "foto" del estado limpio, guardada en la base (no
--     en el repo: así los datos del demo no quedan en el historial de git).
--     Sin permisos para anon/authenticated: solo el servidor la lee.
--   - demo_save_snapshot(id, fotos) / demo_restore(id): solo service_role.
--     Las dos se NIEGAN si el negocio no tiene is_demo = true. La
--     restauración es una sola transacción (todo o nada).
--   - my_business_is_demo(): el panel pregunta "¿mi negocio es demo?" (solo
--     el propio; nunca expone la marca de otro negocio).
--   - my_business_billing(): no devuelve nada para un negocio demo (el
--     usuario de las vendedoras no ve plan ni vencimiento).
--
-- Qué se guarda/restaura: todas las tablas con business_id del negocio
-- (turnos, servicios, equipo, horarios, ausencias, productos, ventas,
-- stock, notas de clientes, FAQ, portfolio, reseñas, cierres) y los datos
-- públicos del negocio (nombre, textos, fotos, colores, horarios).
-- NUNCA: profiles ni usuarios (borrarlos borraría las cuentas), ni plan,
-- paid_until, status, is_demo, slug o custom_domain.
--
-- Reversión:
--   drop function if exists public.demo_restore(uuid);
--   drop function if exists public.demo_save_snapshot(uuid, text[]);
--   drop function if exists public.my_business_is_demo();
--   drop table if exists public.demo_snapshots;
--   alter table public.businesses drop column if exists is_demo;
--   (y volver a correr las definiciones de businesses_guard y
--   my_business_billing de 0037)

alter table public.businesses add column if not exists is_demo boolean not null default false;

-- Guardia (reemplaza la de 0037): ahora también protege is_demo.
create or replace function public.businesses_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and current_user in ('authenticated', 'anon')
     and (new.plan is distinct from old.plan
          or new.paid_until is distinct from old.paid_until
          or new.status is distinct from old.status
          or new.is_demo is distinct from old.is_demo) then
    raise exception 'Solo el operador puede cambiar el plan, el vencimiento, el estado o la marca de demo de un negocio'
      using errcode = '42501';
  end if;
  if tg_op = 'INSERT' or new.timezone is distinct from old.timezone then
    perform now() at time zone new.timezone;
  end if;
  return new;
end;
$$;

update public.businesses set is_demo = true where slug = 'negocio-1' and not is_demo;

create table if not exists public.demo_snapshots (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  snapshot jsonb not null,
  photos text[] not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.demo_snapshots enable row level security;
revoke all on public.demo_snapshots from public, anon, authenticated;

-- Saca la foto del estado actual del negocio demo. p_photos: rutas de las
-- fotos de Storage que usa (las calcula y resguarda el script, ver
-- scripts/lib/demo.mjs).
create or replace function public.demo_save_snapshot(p_business_id uuid, p_photos text[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t text;
  rows jsonb;
  tables jsonb := '{}'::jsonb;
  counts jsonb := '{}'::jsonb;
begin
  if not coalesce((select is_demo from public.businesses where id = p_business_id), false) then
    raise exception 'El negocio no está marcado como demo: no se saca la foto' using errcode = '42501';
  end if;
  foreach t in array array['team','services','products','team_schedules','team_absences','bookings',
                           'product_sales','stock_movements','client_notes','faq','portfolio',
                           'testimonials','shop_closures'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x where business_id = $1', t)
      into rows using p_business_id;
    tables := tables || jsonb_build_object(t, rows);
    counts := counts || jsonb_build_object(t, jsonb_array_length(rows));
  end loop;
  insert into public.demo_snapshots (business_id, snapshot, photos, created_at)
  values (
    p_business_id,
    jsonb_build_object(
      'business', (select to_jsonb(c) from public.businesses_public_columns c where c.id = p_business_id),
      'tables', tables
    ),
    coalesce(p_photos, '{}'),
    now()
  )
  on conflict (business_id) do update
    set snapshot = excluded.snapshot, photos = excluded.photos, created_at = excluded.created_at;
  return counts;
end;
$$;

-- Vuelve el negocio demo a su foto, en una sola transacción.
create or replace function public.demo_restore(p_business_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  snap jsonb;
  t text;
  cols text;
  n int;
  counts jsonb := '{}'::jsonb;
  load_order text[] := array['team','services','products','team_schedules','team_absences','bookings',
                             'product_sales','stock_movements','client_notes','faq','portfolio',
                             'testimonials','shop_closures'];
begin
  -- La marca se verifica en la base ANTES de borrar nada (y se bloquea la
  -- fila para que no cambie a mitad de camino).
  if not coalesce((select is_demo from public.businesses where id = p_business_id for update), false) then
    raise exception 'El negocio no está marcado como demo: no se restaura' using errcode = '42501';
  end if;
  select snapshot into snap from public.demo_snapshots where business_id = p_business_id;
  if snap is null then
    raise exception 'El negocio demo no tiene una foto guardada (correr npm run demo:snapshot)';
  end if;

  -- Borrar en orden inverso (primero lo que apunta a otras tablas).
  for i in reverse array_length(load_order, 1)..1 loop
    execute format('delete from public.%I where business_id = $1', load_order[i]) using p_business_id;
  end loop;

  -- Cargar en orden (primero equipo, servicios y productos). Columnas
  -- calculadas (products.in_stock) afuera: las recalcula la base.
  foreach t in array load_order loop
    select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
    from information_schema.columns
    where table_schema = 'public' and table_name = t and is_generated = 'NEVER';
    execute format(
      'insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1) where business_id = $2',
      t, cols, cols, t
    ) using coalesce(snap->'tables'->t, '[]'::jsonb), p_business_id;
    get diagnostics n = row_count;
    counts := counts || jsonb_build_object(t, n);
  end loop;

  -- Datos públicos del negocio (no plan/estado/marca/slug/dominio).
  update public.businesses b set
    (name, whatsapp, hero_title, hero_desc, open_hour, close_hour, address, schedule_text, gallery,
     theme_color, logo_url, theme_font, instagram_url, facebook_url, tiktok_url, timezone) =
    (select r.name, r.whatsapp, r.hero_title, r.hero_desc, r.open_hour, r.close_hour, r.address, r.schedule_text,
            r.gallery, r.theme_color, r.logo_url, r.theme_font, r.instagram_url, r.facebook_url, r.tiktok_url, r.timezone
     from jsonb_populate_record(null::public.businesses, snap->'business') r)
  where b.id = p_business_id;

  return counts;
end;
$$;

revoke all on function public.demo_save_snapshot(uuid, text[]) from public, anon, authenticated;
revoke all on function public.demo_restore(uuid) from public, anon, authenticated;
grant execute on function public.demo_save_snapshot(uuid, text[]) to service_role;
grant execute on function public.demo_restore(uuid) to service_role;

-- "¿Mi negocio es demo?" — solo el de quien pregunta.
create or replace function public.my_business_is_demo()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select b.is_demo from public.profiles p join public.businesses b on b.id = p.business_id
    where p.id = auth.uid()
  ), false);
$$;
revoke all on function public.my_business_is_demo() from public, anon;
grant execute on function public.my_business_is_demo() to authenticated, service_role;

-- Aviso del plan (0037): en un negocio demo no devuelve nada.
create or replace function public.my_business_billing()
returns table (is_current boolean, plan text, status text, paid_until date, days_left integer, grace_days integer)
language sql
stable
security definer
set search_path = public
as $$
  select c.*
  from public.profiles p
  join public.businesses b on b.id = p.business_id and not b.is_demo
  cross join lateral public.business_billing_core(p.business_id) c
  where p.id = auth.uid();
$$;
revoke all on function public.my_business_billing() from public, anon;
grant execute on function public.my_business_billing() to authenticated, service_role;
