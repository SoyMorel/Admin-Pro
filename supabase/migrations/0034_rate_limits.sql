-- 0034_rate_limits.sql
--
-- ADITIVA — tabla y función nuevas, no tocan nada existente.
--
-- Hallazgo del hardening pre-lanzamiento (sep. 2026, ver
-- docs/DECISIONES.md): los limitadores de intentos (login, alta de
-- negocio) viven hoy en un Map en memoria de server.js — funciona
-- corriendo como servidor de verdad, pero Netlify ejecuta cada pedido
-- en una instancia de función potencialmente nueva (serverless), así
-- que ese Map casi nunca persiste entre pedidos reales: el límite deja
-- de contar de verdad.
--
-- check_rate_limit(key, max, window_seconds): true si el pedido puede
-- seguir, false si ya se pasó del límite en la ventana. Atómico vía
-- INSERT ... ON CONFLICT (una sola sentencia, sin race condition entre
-- leer y escribir el contador). security definer + sin policy de RLS
-- para anon/authenticated: solo se puede llamar con la service role
-- (server.js), nunca directo desde el navegador.
create table if not exists public.rate_limits (
  key text primary key,
  count integer not null default 0,
  window_start timestamptz not null default now()
);

alter table public.rate_limits enable row level security;
-- Sin ninguna policy para anon/authenticated a propósito: nadie del
-- cliente puede leer ni escribir esta tabla directo. Solo la función
-- de abajo (security definer) y la service role (que ignora RLS).

create or replace function public.check_rate_limit(p_key text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  -- Limpieza de filas viejas en cada llamada (barato, sin cron aparte)
  -- — cualquier fila sin actividad en la última hora ya perdió toda
  -- relevancia para cualquier ventana razonable que use esta función.
  delete from public.rate_limits
  where window_start < now() - interval '1 hour';

  insert into public.rate_limits as rl (key, count, window_start)
  values (p_key, 1, now())
  on conflict (key) do update
  set
    count = case
      when rl.window_start < now() - (p_window_seconds || ' seconds')::interval then 1
      else rl.count + 1
    end,
    window_start = case
      when rl.window_start < now() - (p_window_seconds || ' seconds')::interval then now()
      else rl.window_start
    end
  returning count into v_count;

  return v_count <= p_max;
end;
$$;

-- OJO — Supabase le da EXECUTE a "anon" y "authenticated" en cualquier
-- función nueva por defecto (ALTER DEFAULT PRIVILEGES a nivel de
-- proyecto), así que "revoke ... from public" NO alcanza para
-- bloquearlos: hay que revocárselo a cada uno explícitamente. Esto se
-- comprobó en carne propia contra la base real durante este hardening
-- (ver docs/DECISIONES.md, Tarea 5) — sin estas dos líneas, cualquiera
-- con la clave anon podía llamar a esta función directo.
revoke all on function public.check_rate_limit(text, integer, integer) from public;
revoke execute on function public.check_rate_limit(text, integer, integer) from anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;
