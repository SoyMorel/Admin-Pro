-- 0047_demo_block_public_writes.sql
--
-- ADITIVA — solo afecta al negocio demo (businesses.is_demo = true). Para
-- cualquier otro negocio el trigger sale en la primera línea útil y no
-- cambia nada. Compatible con el código ya desplegado.
--
-- Qué hace: la base rechaza por su cuenta cualquier escritura (alta,
-- cambio o borrado) sobre los datos del negocio demo que llegue como
-- visitante anónimo ("anon") o desde el servidor con la service role
-- (que es por donde entran las reservas del sitio público, POST
-- /api/public/bookings, y que se saltea RLS). No alcanza con que lo
-- bloquee la web: si alguien llama a la API directo, la base igual dice
-- que no.
--
-- Qué sigue funcionando:
--   - La restauración del demo (botón, 1 am, npm run demo:restore):
--     demo_restore() se marca a sí misma con app.demo_restoring = on (solo
--     dentro de su transacción) y el trigger la deja pasar.
--   - El panel (usuario logueado del negocio demo, rol "authenticated"):
--     sigue pudiendo editar como hasta ahora, para mostrarlo/grabarlo; se
--     restaura solo a la noche.
--   - El operador por consola (rol postgres, scripts con SUPABASE_DB_URL).
--
-- Error: código 42501 (sin permiso). server.js lo traduce a un 403.
--
-- Reversión:
--   do $$ declare t text; begin
--     foreach t in array array['team','services','products','team_schedules','team_absences','bookings',
--       'product_sales','stock_movements','client_notes','faq','portfolio','testimonials','shop_closures','businesses'] loop
--       execute format('drop trigger if exists demo_block_public_writes on public.%I', t);
--     end loop; end $$;
--   drop function if exists public.demo_block_public_writes();
--   (y volver a correr la definición de demo_restore de 0046)

create or replace function public.demo_block_public_writes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  -- Rol con el que entró el pedido (PostgREST hace SET ROLE anon /
  -- service_role). current_user no sirve acá: dentro de una función
  -- security definer es el dueño de la función.
  caller text := coalesce(nullif(current_setting('role', true), ''), 'none');
  ids uuid[];
begin
  if caller not in ('anon', 'service_role') then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if coalesce(current_setting('app.demo_restoring', true), '') = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_table_name = 'businesses' then
    ids := case tg_op when 'DELETE' then array[old.id] else array[old.id, new.id] end;
  else
    ids := case tg_op
      when 'INSERT' then array[new.business_id]
      when 'DELETE' then array[old.business_id]
      else array[old.business_id, new.business_id]
    end;
  end if;

  if exists (select 1 from public.businesses b where b.id = any(ids) and b.is_demo) then
    raise exception 'Negocio de demostración: los visitantes no pueden guardar datos'
      using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public.demo_block_public_writes() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['team','services','products','team_schedules','team_absences','bookings',
                           'product_sales','stock_movements','client_notes','faq','portfolio',
                           'testimonials','shop_closures'] loop
    execute format('drop trigger if exists demo_block_public_writes on public.%I', t);
    execute format(
      'create trigger demo_block_public_writes before insert or update or delete on public.%I
         for each row execute function public.demo_block_public_writes()', t);
  end loop;
end $$;

drop trigger if exists demo_block_public_writes on public.businesses;
create trigger demo_block_public_writes before update or delete on public.businesses
  for each row execute function public.demo_block_public_writes();

-- demo_restore (0046) + la marca que el trigger deja pasar. Igual que antes
-- en todo lo demás.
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
  if not coalesce((select is_demo from public.businesses where id = p_business_id for update), false) then
    raise exception 'El negocio no está marcado como demo: no se restaura' using errcode = '42501';
  end if;
  select snapshot into snap from public.demo_snapshots where business_id = p_business_id;
  if snap is null then
    raise exception 'El negocio demo no tiene una foto guardada (correr npm run demo:snapshot)';
  end if;

  -- Solo dentro de esta transacción (true = local): deja pasar el trigger
  -- demo_block_public_writes mientras se restaura.
  perform set_config('app.demo_restoring', 'on', true);

  for i in reverse array_length(load_order, 1)..1 loop
    execute format('delete from public.%I where business_id = $1', load_order[i]) using p_business_id;
  end loop;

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

  update public.businesses b set
    (name, whatsapp, hero_title, hero_desc, open_hour, close_hour, address, schedule_text, gallery,
     theme_color, logo_url, theme_font, instagram_url, facebook_url, tiktok_url, timezone) =
    (select r.name, r.whatsapp, r.hero_title, r.hero_desc, r.open_hour, r.close_hour, r.address, r.schedule_text,
            r.gallery, r.theme_color, r.logo_url, r.theme_font, r.instagram_url, r.facebook_url, r.tiktok_url, r.timezone
     from jsonb_populate_record(null::public.businesses, snap->'business') r)
  where b.id = p_business_id;

  perform set_config('app.demo_restoring', '', true);
  return counts;
end;
$$;

revoke all on function public.demo_restore(uuid) from public, anon, authenticated;
grant execute on function public.demo_restore(uuid) to service_role;
