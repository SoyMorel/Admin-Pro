-- 0037_business_plans.sql
--
-- ADITIVA — compatible con el código ya desplegado hoy (el código viejo
-- no mira estas columnas ni llama a estas funciones). Requiere 0036
-- (businesses.timezone) aplicada antes.
--
-- Tarea B1: planes de cobro por negocio y corte automático.
--   plan       'mensual' (suscripción) | 'vitalicio' (pago único)
--   paid_until hasta qué día está pago (solo importa en 'mensual')
--   status     'activo' | 'suspendido' (corte manual del operador)
--
-- Criterio único de "negocio al día" (business_billing_core, la ÚNICA
-- implementación — server.js, el sitio público y el panel lo consultan):
--   - status 'suspendido'  -> NO al día, sea cual sea el plan.
--   - plan 'vitalicio'     -> al día.
--   - plan 'mensual'       -> al día hasta paid_until + 3 días de gracia,
--                             con "hoy" en la zona horaria del negocio.
--   - sin paid_until       -> NO al día.
--
-- Solo el operador (service_role / postgres) cambia plan, paid_until y
-- status: un trigger lo rechaza si el pedido viene de un usuario del
-- panel (rol 'authenticated') o anónimo — aunque la policy
-- "businesses: staff write" le deje editar el resto de su negocio.

alter table public.businesses
  add column if not exists plan text not null default 'mensual',
  add column if not exists paid_until date,
  add column if not exists status text not null default 'activo';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'businesses_plan_check') then
    alter table public.businesses
      add constraint businesses_plan_check check (plan in ('mensual', 'vitalicio'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'businesses_status_check') then
    alter table public.businesses
      add constraint businesses_status_check check (status in ('activo', 'suspendido'));
  end if;
end $$;

-- El negocio original es vitalicio (decisión del operador).
update public.businesses set plan = 'vitalicio' where slug = 'negocio-1' and plan <> 'vitalicio';

-- ---------------------------------------------------------------------
-- Guardia: plan/paid_until/status solo los cambia el operador. Valida
-- además la zona horaria (0036): "now() at time zone" tira error con un
-- nombre inválido, así que nunca queda guardada una zona que rompa el
-- cálculo de "hoy".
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
          or new.status is distinct from old.status) then
    raise exception 'Solo el operador puede cambiar el plan, el vencimiento o el estado de un negocio'
      using errcode = '42501';
  end if;
  if tg_op = 'INSERT' or new.timezone is distinct from old.timezone then
    perform now() at time zone new.timezone;
  end if;
  return new;
end;
$$;

drop trigger if exists businesses_guard on public.businesses;
create trigger businesses_guard
  before insert or update on public.businesses
  for each row execute function public.businesses_guard();

-- ---------------------------------------------------------------------
-- El cálculo, en un solo lugar. No se expone a nadie directamente.
create or replace function public.business_billing_core(p_business_id uuid)
returns table (is_current boolean, plan text, status text, paid_until date, days_left integer, grace_days integer)
language sql
stable
security definer
set search_path = public
as $$
  with b as (
    select b.plan, b.status, b.paid_until, (now() at time zone b.timezone)::date as today
    from public.businesses b
    where b.id = p_business_id
  )
  select
    b.status = 'activo'
      and (b.plan = 'vitalicio' or (b.paid_until is not null and b.today <= b.paid_until + 3)),
    b.plan,
    b.status,
    b.paid_until,
    b.paid_until - b.today,
    3
  from b;
$$;
revoke all on function public.business_billing_core(uuid) from public, anon, authenticated;

-- Sí/no, para el sitio público (anon) y server.js. Un negocio que no
-- existe da false.
create or replace function public.business_is_current(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select c.is_current from public.business_billing_core(p_business_id) c), false);
$$;
revoke all on function public.business_is_current(uuid) from public;
grant execute on function public.business_is_current(uuid) to anon, authenticated, service_role;

-- Estado completo del negocio de QUIEN LLAMA (sin parámetro: nadie puede
-- pedir el de otro negocio), para el aviso del panel.
create or replace function public.my_business_billing()
returns table (is_current boolean, plan text, status text, paid_until date, days_left integer, grace_days integer)
language sql
stable
security definer
set search_path = public
as $$
  select c.*
  from public.profiles p
  cross join lateral public.business_billing_core(p.business_id) c
  where p.id = auth.uid();
$$;
revoke all on function public.my_business_billing() from public, anon;
grant execute on function public.my_business_billing() to authenticated, service_role;
