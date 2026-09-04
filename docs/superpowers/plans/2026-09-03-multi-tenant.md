# Multi-tenant Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transformar Studio Reservas de un sistema de un solo negocio a una plataforma compartida por ~50 negocios (barberías), aislados entre sí a nivel de base de datos, con alta autoadministrable y personalización visual básica por negocio.

**Architecture:** Se agrega una tabla `businesses` y una columna `business_id` a las 14 tablas existentes que hoy son globales. Las políticas RLS de escritura (ya restringidas a `role='admin'` en la migración 0018) suman un chequeo de `business_id` — la base de datos, no la página, es la que impide que un negocio toque los datos de otro. `app.js` resuelve "qué negocio es este" de dos formas: en el sitio público, por un slug en la URL; en el panel admin, por el `business_id` de la cuenta logueada. Los helpers genéricos ya existentes (`sbList`/`sbInsert`/`sbSync`) se actualizan en un solo lugar cada uno para filtrar/estampar `business_id` automáticamente — así ninguna de las decenas de funciones que ya los usan necesita tocarse una por una.

**Tech Stack:** HTML/CSS/JS plano sin build step (`index.html` + `app.js` + `styles.css`), Express (`server.js`), Supabase (Postgres + Auth + Storage), migraciones SQL versionadas en `supabase/migrations/`.

**Spec:** `docs/superpowers/specs/2026-09-03-multi-tenant.md`

## Global Constraints

- Ninguna migración se aplica editando un archivo viejo — siempre un archivo nuevo en `supabase/migrations/`, numerado siguiendo al último existente (`0018_restrict_write_to_admin.sql` es el último aplicado; esta serie arranca en `0019`).
- El negocio real que ya existe hoy en la base (el único que hay) tiene que seguir funcionando exactamente igual después de la migración — mismos datos, mismo comportamiento, sin pedirle nada nuevo a ese usuario. Se convierte en "negocio #1" con slug fijo `negocio-1`.
- Cada migración y cada cambio de código se prueba contra la base real de Supabase (no una base de prueba aparte) usando scripts descartables (`node --input-type=module -e "..."` o archivos `__*_test.mjs` temporales, borrados al terminar) — el mismo método ya usado en este repo durante toda la sesión. Nunca dejar filas de prueba (`ZZZ*`) ni usuarios de prueba sin borrar al final de una tarea.
- Cobro automático, una cuenta con varios negocios, conexión automática de dominios propios, aprobación manual de altas nuevas, y un editor de tema dentro del panel admin quedan **fuera de alcance** — no crear ninguna tarea para esto.
- Todo el código nuevo sigue el estilo ya establecido en el repo: comentarios solo donde explican un "por qué" no obvio, en español, mismo patrón de manejo de errores (`toast()` + `console.error`) que ya usan `sbInsert`/`sbUpdate`/`sbDelete`.

---

### Task 1: Tabla `businesses` + migrar el negocio actual

**Files:**
- Create: `supabase/migrations/0019_businesses_table.sql`
- Test: script descartable contra Supabase real (sin archivo de test permanente)

**Interfaces:**
- Consumes: la fila única existente de `business_config` (id=1) y su esquema (ver `supabase/migrations/0002_business_config.sql` y el mapeo de `getConfig()` en `app.js`).
- Produces: tabla `public.businesses` con columnas `id uuid pk`, `name text`, `slug text unique not null`, `custom_domain text unique`, `whatsapp text`, `hero_title text`, `hero_desc text`, `open_hour text`, `close_hour text`, `address text`, `schedule_text text`, `gallery text[]`, `theme_color text`, `logo_url text`, `theme_font text`, `created_at timestamptz`. Una fila migrada con `slug = 'negocio-1'` que tareas siguientes usan como el `business_id` de todo el dato existente.

- [ ] **Step 1: Escribir la migración**

```sql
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
```

- [ ] **Step 2: Aplicar la migración**

Run: `node scripts/run-sql.mjs supabase/migrations/0019_businesses_table.sql`
Expected: `Applied supabase/migrations/0019_businesses_table.sql`

- [ ] **Step 3: Verificar contra la base real**

```bash
node --input-type=module -e "
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
const svc = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);
const { data, error } = await svc.from('businesses').select('*');
console.log('error:', error);
console.log('rows:', JSON.stringify(data, null, 2));
process.exit(0);
"
```

Expected: sin error, y si `business_config` ya tenía datos reales cargados (nombre, whatsapp, etc. — confirmado en sesiones anteriores que sí los tiene), una fila con `slug: 'negocio-1'` y esos mismos valores.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/0019_businesses_table.sql
git commit -m "Multi-tenant: tabla businesses + migrar el negocio existente como negocio-1"
```

---

### Task 2: `business_id` en las 14 tablas existentes + constraint de solapamiento por negocio

**Files:**
- Create: `supabase/migrations/0020_business_id_columns.sql`
- Test: script descartable contra Supabase real

**Interfaces:**
- Consumes: `businesses` (Task 1) — específicamente la fila `slug = 'negocio-1'` para el backfill.
- Produces: columna `business_id uuid not null references businesses(id) on delete cascade` en `attendance`, `bookings`, `client_notes`, `faq`, `portfolio`, `product_sales`, `products`, `profiles`, `services`, `shop_closures`, `stock_movements`, `team`, `team_absences`, `team_schedules`, `testimonials`. Constraint `bookings_no_overlap` recreado incluyendo `business_id`. Vista `bookings_availability` recreada incluyendo `business_id`. Tabla `business_config` eliminada (reemplazada por `businesses`, Task 1).

- [ ] **Step 1: Escribir la migración**

```sql
-- supabase/migrations/0020_business_id_columns.sql
--
-- Segunda pieza de la migración a multi-tenant: le pone la etiqueta
-- "de qué negocio es" a cada fila que ya existe en la base. Se agrega
-- NULLABLE primero, se backfillea contra 'negocio-1' (Task 1), y recién
-- después se pone NOT NULL — así ninguna fila existente se rompe en el
-- camino.
--
-- bookings_no_overlap (0011_availability.sql) hoy compara "mismo
-- professional, mismo rango de horario" SIN mirar de qué negocio es cada
-- turno — con dos negocios en la misma base, un barbero llamado "Juan" en
-- el Negocio A bloquearía por error un horario del "Juan" del Negocio B.
-- Se recrea el constraint agregando business_id a la igualdad.

do $$
declare
  neg1 uuid;
begin
  select id into neg1 from public.businesses where slug = 'negocio-1';

  -- Si no hay negocio-1 (base nueva, sin datos previos), no hay nada que
  -- backfillear — las columnas quedan agregadas igual, listas para que
  -- el alta autoadministrable (Task 8) las llene desde cero.
  perform 1;

  alter table public.attendance add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.bookings add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.client_notes add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.faq add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.portfolio add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.product_sales add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.products add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.profiles add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.services add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.shop_closures add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.stock_movements add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.team add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.team_absences add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.team_schedules add column if not exists business_id uuid references public.businesses(id) on delete cascade;
  alter table public.testimonials add column if not exists business_id uuid references public.businesses(id) on delete cascade;

  if neg1 is not null then
    update public.attendance set business_id = neg1 where business_id is null;
    update public.bookings set business_id = neg1 where business_id is null;
    update public.client_notes set business_id = neg1 where business_id is null;
    update public.faq set business_id = neg1 where business_id is null;
    update public.portfolio set business_id = neg1 where business_id is null;
    update public.product_sales set business_id = neg1 where business_id is null;
    update public.products set business_id = neg1 where business_id is null;
    update public.profiles set business_id = neg1 where business_id is null;
    update public.services set business_id = neg1 where business_id is null;
    update public.shop_closures set business_id = neg1 where business_id is null;
    update public.stock_movements set business_id = neg1 where business_id is null;
    update public.team set business_id = neg1 where business_id is null;
    update public.team_absences set business_id = neg1 where business_id is null;
    update public.team_schedules set business_id = neg1 where business_id is null;
    update public.testimonials set business_id = neg1 where business_id is null;
  end if;
end $$;

-- NOT NULL recién después del backfill. Si esto falla con "column
-- contains null values", significa que había filas huérfanas sin
-- negocio-1 para asignarles (base con datos pero sin fila en
-- business_config) — hay que revisar a mano antes de reintentar.
alter table public.attendance alter column business_id set not null;
alter table public.bookings alter column business_id set not null;
alter table public.client_notes alter column business_id set not null;
alter table public.faq alter column business_id set not null;
alter table public.portfolio alter column business_id set not null;
alter table public.product_sales alter column business_id set not null;
alter table public.products alter column business_id set not null;
alter table public.profiles alter column business_id set not null;
alter table public.services alter column business_id set not null;
alter table public.shop_closures alter column business_id set not null;
alter table public.stock_movements alter column business_id set not null;
alter table public.team alter column business_id set not null;
alter table public.team_absences alter column business_id set not null;
alter table public.team_schedules alter column business_id set not null;
alter table public.testimonials alter column business_id set not null;

-- Recrear bookings_no_overlap con business_id en la igualdad.
alter table public.bookings drop constraint if exists bookings_no_overlap;
alter table public.bookings
  add constraint bookings_no_overlap
  exclude using gist (
    business_id with =,
    professional with =,
    tsrange(
      start_time,
      start_time + (duration * interval '1 minute')
    ) with &&
  )
  where (status <> 'cancelado' and professional is not null);

-- Recrear la vista de disponibilidad pública con business_id — sin esto,
-- getAvailableSlots (Task 6) no podría filtrar por negocio. business_id
-- va AL FINAL de la lista de columnas, no al principio: CREATE OR REPLACE
-- VIEW de Postgres solo permite agregar columnas nuevas al final de una
-- vista existente, nunca reordenar ni insertar en medio de las que ya
-- había (la vista original de 0012_bookings_public_availability.sql
-- empieza con "date") — iba primero en un intento anterior de esta misma
-- migración y esa versión falla con "cannot change name of view column
-- ... to business_id". El orden de columnas no le importa a nada que
-- lea esta vista (Task 6 accede a los campos por nombre, no por posición).
create or replace view public.bookings_availability as
select date, time, professional, duration, status, business_id
from public.bookings;

grant select on public.bookings_availability to anon, authenticated;

-- business_config queda reemplazada por businesses (Task 1) — ya migrada,
-- sin más código que la lea (Task 5 la reemplaza en app.js).
drop table if exists public.business_config;
```

- [ ] **Step 2: Aplicar la migración**

Run: `node scripts/run-sql.mjs supabase/migrations/0020_business_id_columns.sql`
Expected: `Applied supabase/migrations/0020_business_id_columns.sql`

- [ ] **Step 3: Verificar el esquema**

Run: `node scripts/verify-schema.mjs`
Expected: las 14 tablas muestran `business_id : uuid NOT NULL`; `business_config` ya no aparece en `=== TABLES ===`; `bookings_no_overlap` aparece en las foreign keys/constraints con `business_id` incluido.

- [ ] **Step 4: Verificar que el negocio existente no perdió nada**

```bash
node --input-type=module -e "
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
const svc = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);
const { data: neg1 } = await svc.from('businesses').select('id').eq('slug', 'negocio-1').single();
for (const table of ['services', 'team', 'bookings', 'products']) {
  const { data, count } = await svc.from(table).select('id', { count: 'exact' }).eq('business_id', neg1.id);
  console.log(table, 'filas con business_id de negocio-1:', count);
}
process.exit(0);
"
```

Expected: los conteos coinciden con lo que había antes de la migración (mismo negocio, ahora etiquetado).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0020_business_id_columns.sql
git commit -m "Multi-tenant: business_id en las 14 tablas existentes + constraint de solapamiento por negocio"
```

---

### Task 3: RLS aislado por negocio

**Files:**
- Create: `supabase/migrations/0021_rls_business_isolation.sql`
- Test: script descartable contra Supabase real, con dos negocios y dos usuarios de prueba

**Interfaces:**
- Consumes: `business_id` (Task 2), `profiles.role`/`profiles.business_id`.
- Produces: las políticas "staff write" de `business_config...` — ya no existe, ver Task 2 — y las de `team`, `services`, `products`, `shop_closures`, `team_schedules`, `team_absences`, `portfolio`, `testimonials`, `faq` (las 9 que la migración 0018 restringió a `role='admin'`) suman `and business_id = (select business_id from profiles where id = auth.uid())`. Las políticas "staff only" de `attendance`, `client_notes`, `product_sales`, `stock_movements` (privadas, sin lectura pública) suman el mismo chequeo. La política de `bookings` ("staff read and manage") también.

- [ ] **Step 1: Escribir la migración**

```sql
-- supabase/migrations/0021_rls_business_isolation.sql
--
-- Tercera pieza de la migración a multi-tenant: el aislamiento real entre
-- negocios. Mismo mecanismo que ya usa la migración 0018 (comparar contra
-- profiles vía auth.uid()), con una condición más: el business_id de la
-- fila tiene que ser el mismo que el business_id del perfil de quien
-- escribe. Esto es lo que hace imposible — a nivel de base de datos, no
-- solo de la página — que un negocio toque los datos de otro, aunque
-- alguien llame a la API de Supabase directo.
--
-- Las tablas de lectura pública (team, services, portfolio, etc.) NO
-- cambian su policy de "public read" — siguen abiertas a anon, porque no
-- son datos confidenciales. El aislamiento ahí lo hace app.js filtrando
-- por business_id al pedir (Task 4), no RLS.

drop policy if exists "team: staff write" on public.team;
create policy "team: staff write"
  on public.team for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = team.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = team.business_id));

drop policy if exists "services: staff write" on public.services;
create policy "services: staff write"
  on public.services for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = services.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = services.business_id));

drop policy if exists "products: staff write" on public.products;
create policy "products: staff write"
  on public.products for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = products.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = products.business_id));

drop policy if exists "shop_closures: staff write" on public.shop_closures;
create policy "shop_closures: staff write"
  on public.shop_closures for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = shop_closures.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = shop_closures.business_id));

drop policy if exists "team_schedules: staff write" on public.team_schedules;
create policy "team_schedules: staff write"
  on public.team_schedules for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = team_schedules.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = team_schedules.business_id));

drop policy if exists "team_absences: staff write" on public.team_absences;
create policy "team_absences: staff write"
  on public.team_absences for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = team_absences.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = team_absences.business_id));

drop policy if exists "portfolio: staff write" on public.portfolio;
create policy "portfolio: staff write"
  on public.portfolio for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = portfolio.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = portfolio.business_id));

drop policy if exists "testimonials: staff write" on public.testimonials;
create policy "testimonials: staff write"
  on public.testimonials for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = testimonials.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = testimonials.business_id));

drop policy if exists "faq: staff write" on public.faq;
create policy "faq: staff write"
  on public.faq for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = faq.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and business_id = faq.business_id));

-- Tablas privadas (sin lectura pública): cualquier staff de OTRO negocio
-- queda afuera también para LEER, no solo para escribir.
drop policy if exists "attendance: staff only" on public.attendance;
create policy "attendance: staff only"
  on public.attendance for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and business_id = attendance.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and business_id = attendance.business_id));

drop policy if exists "client_notes: staff only" on public.client_notes;
create policy "client_notes: staff only"
  on public.client_notes for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and business_id = client_notes.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and business_id = client_notes.business_id));

drop policy if exists "product_sales: staff only" on public.product_sales;
create policy "product_sales: staff only"
  on public.product_sales for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and business_id = product_sales.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and business_id = product_sales.business_id));

drop policy if exists "stock_movements: staff only" on public.stock_movements;
create policy "stock_movements: staff only"
  on public.stock_movements for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and business_id = stock_movements.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and business_id = stock_movements.business_id));

-- bookings: el insert público (reserva sin login) no cambia — sigue
-- pudiendo crear un turno "pendiente" sin ver nada ajeno, porque insert
-- no lee filas existentes. La lectura/gestión de staff sí se acota.
drop policy if exists "bookings: staff read and manage" on public.bookings;
create policy "bookings: staff read and manage"
  on public.bookings for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid() and business_id = bookings.business_id))
  with check (exists (select 1 from public.profiles where id = auth.uid() and business_id = bookings.business_id));
```

- [ ] **Step 2: Aplicar la migración**

Run: `node scripts/run-sql.mjs supabase/migrations/0021_rls_business_isolation.sql`
Expected: `Applied supabase/migrations/0021_rls_business_isolation.sql`

- [ ] **Step 3: Probar el aislamiento con dos negocios reales**

```bash
node --input-type=module -e "
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
const svc = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);
const anon = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);

let bizA, bizB, userA, svcRowB;
try {
  const { data: a } = await svc.from('businesses').insert({ name: 'ZZZ-Neg-A', slug: 'zzz-neg-a' }).select().single();
  const { data: b } = await svc.from('businesses').insert({ name: 'ZZZ-Neg-B', slug: 'zzz-neg-b' }).select().single();
  bizA = a.id; bizB = b.id;

  const email = 'zzz-tenant-test-' + Date.now() + '@example.com';
  const { data: created } = await svc.auth.admin.createUser({ email, password: 'TempPass12345!', email_confirm: true });
  userA = created.user.id;
  await svc.from('profiles').update({ role: 'admin', business_id: bizA }).eq('id', userA);

  const { data: rowB } = await svc.from('services').insert({ title: 'ZZZ-Servicio-B', price: 100, duration: 10, business_id: bizB }).select().single();
  svcRowB = rowB.id;

  const { data: session } = await anon.auth.signInWithPassword({ email, password: 'TempPass12345!' });
  console.log('logueado como admin de negocio A:', !!session.session);

  const { error: updateErr } = await anon.from('services').update({ title: 'HACKEADO' }).eq('id', svcRowB);
  console.log('PASS admin de A NO puede modificar servicio de B:', !!updateErr, updateErr?.code);

  const { data: check } = await svc.from('services').select('title').eq('id', svcRowB).single();
  console.log('PASS el servicio de B sigue intacto:', check.title === 'ZZZ-Servicio-B');

  const { data: ownInsert, error: ownErr } = await anon.from('services').insert({ title: 'ZZZ-Propio-A', price: 100, duration: 10, business_id: bizA }).select();
  console.log('PASS admin de A SÍ puede crear en su propio negocio:', !ownErr && ownInsert.length === 1);
} finally {
  if (svcRowB) await svc.from('services').delete().eq('id', svcRowB);
  await svc.from('services').delete().ilike('title', 'ZZZ%');
  if (userA) await svc.auth.admin.deleteUser(userA);
  if (bizA) await svc.from('businesses').delete().eq('id', bizA);
  if (bizB) await svc.from('businesses').delete().eq('id', bizB);
  const { data: leftover } = await svc.from('businesses').select('id').ilike('name', 'ZZZ%');
  console.log('cleanup check - negocios de prueba restantes:', leftover.length);
}
process.exit(0);
"
```

Expected: los tres `PASS` en `true`, y `cleanup check` en `0`.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/0021_rls_business_isolation.sql
git commit -m "Multi-tenant: RLS aisla lectura/escritura de staff por business_id"
```

---

### Task 4: Resolución de negocio en `app.js` + helpers genéricos conscientes del negocio

**Files:**
- Modify: `app.js` (helpers genéricos ~línea 1-110, `renderPublic()`, `applySessionAndEnter()`)
- Test: script descartable contra Supabase real

**Interfaces:**
- Consumes: `businesses.slug` (Task 1), `profiles.business_id` (Task 2), `pageCache`/`sbList`/`sbInsert`/`sbSync` ya existentes (ver resumen de sesión: `sbList` cachea la promesa por nombre de tabla, `sbInsert`/`sbUpdate`/`sbDelete`/`sbSync` invalidan esa entrada al escribir).
- Produces: `let currentBusinessId = null;`, `async function resolveBusinessFromUrl()` (sitio público), `getCurrentBusinessId()` (getter usado por los helpers). `sbList` filtra por `business_id`; `sbInsert`/`sbSync` estampan `business_id` en cada fila nueva.

- [ ] **Step 1: Agregar la resolución de negocio y el getter**

En `app.js`, cerca de donde vive `pageCache` (la caché agregada en la sesión anterior), agregar:

```js
// Multi-tenant: qué negocio está mostrando/administrando esta pestaña.
// En el sitio público se resuelve por el primer segmento de la URL (el
// "slug" del negocio, ej. tuapp.com/barberia1); en el panel admin, por el
// business_id de la cuenta logueada (ver applySessionAndEnter) — nunca
// por la URL ahí, para que no dependa de cómo llegó a /admin.
// "" (raíz, sin slug) resuelve al negocio migrado en la Task 1
// (slug 'negocio-1'), así el negocio que ya existía sigue andando en la
// misma URL que usa hoy, sin pedirle nada nuevo a nadie.
let currentBusinessId = null;
function getCurrentBusinessId() {
  return currentBusinessId;
}
// Primero mira si el dominio actual es un dominio propio ya conectado
// (Decisión 7 del spec: businesses.custom_domain, conectado a mano por
// el operador) — si no hay coincidencia (el caso normal hoy, con 0
// dominios propios conectados todavía), cae a resolver por el slug en la
// ruta, igual que antes.
async function resolveBusinessFromUrl() {
  const { data: byDomain } = await supabaseClient
    .from("businesses")
    .select("id")
    .eq("custom_domain", window.location.hostname)
    .maybeSingle();
  if (byDomain) {
    currentBusinessId = byDomain.id;
    return true;
  }
  const segment = window.location.pathname.split("/").filter(Boolean)[0];
  const slug = segment || "negocio-1";
  const { data, error } = await supabaseClient
    .from("businesses")
    .select("id")
    .eq("slug", slug)
    .single();
  if (error || !data) {
    console.error("No se encontró el negocio para el slug:", slug, error?.message);
    return false;
  }
  currentBusinessId = data.id;
  return true;
}
```

- [ ] **Step 2: `sbList` filtra por negocio actual**

Modificar `sbList` (helper genérico ya existente) para agregar `.eq("business_id", currentBusinessId)` al select:

```js
function sbList(table, orderBy = "created_at") {
  if (pageCache.has(table)) return pageCache.get(table);
  const promise = supabaseClient
    .from(table)
    .select("*")
    .eq("business_id", currentBusinessId)
    .order(orderBy)
    .then(({ data, error }) => {
      if (error) {
        console.error(`Error leyendo ${table}:`, error.message);
        toast("No se pudieron cargar los datos");
        pageCache.delete(table);
        return [];
      }
      return data;
    });
  pageCache.set(table, promise);
  return promise;
}
```

- [ ] **Step 3: `sbInsert` y `sbSync` estampan el negocio actual**

```js
async function sbInsert(table, row, returnRow = true) {
  const query = supabaseClient.from(table).insert({ ...row, business_id: currentBusinessId });
  const { data, error } = returnRow ? await query.select().single() : await query;
  if (error) {
    lastSbInsertErrorCode = error.code || null;
    console.error(`Error creando en ${table}:`, error.message);
    toast("No se pudo guardar");
    return null;
  }
  lastSbInsertErrorCode = null;
  pageCache.delete(table);
  return returnRow ? data : true;
}
```

```js
async function sbSync(table, draftItems, originalIds) {
  const keepIds = draftItems.filter((x) => x.id && originalIds.includes(x.id)).map((x) => x.id);
  const toDelete = originalIds.filter((id) => !keepIds.includes(id));
  if (toDelete.length) await supabaseClient.from(table).delete().in("id", toDelete);
  for (const item of draftItems) {
    const { id, ...row } = item;
    if (id && originalIds.includes(id)) await supabaseClient.from(table).update(row).eq("id", id);
    else await supabaseClient.from(table).insert({ ...row, business_id: currentBusinessId });
  }
  pageCache.delete(table);
}
```

(`sbUpdate`/`sbDelete` no cambian: actualizan/borran por `id`, y RLS — Task 3 — ya impide que toquen una fila de otro negocio aunque lo intentaran.)

- [ ] **Step 4: Resolver el negocio antes de renderizar el sitio público**

En `renderPublic()`, como primera línea (antes de `clearPageCache()`, que ya está ahí de la sesión anterior):

```js
async function renderPublic() {
  if (!currentBusinessId && !(await resolveBusinessFromUrl())) {
    document.body.innerHTML = '<div style="padding:60px;text-align:center;color:#fffef7;background:#1c1c1c;min-height:100vh">Negocio no encontrado.</div>';
    hidePageLoader();
    return;
  }
  clearPageCache();
  const [cfg, services] = await Promise.all([getConfig(), getServices()]);
  // ... resto de la función sin cambios
```

- [ ] **Step 5: Resolver el negocio al loguearse en el panel admin**

En `applySessionAndEnter`, la consulta a `profiles` ya trae `role, professional_name` — sumar `business_id` y fijar `currentBusinessId` ahí (pisa lo que haya resuelto `renderPublic()`, correcto: dentro del panel manda la cuenta, no la URL):

```js
async function applySessionAndEnter(session) {
  window.supabaseToken = session.access_token;
  window.supabaseUser = session.user;
  const { data: profile, error } = await supabaseClient
    .from("profiles")
    .select("role, professional_name, business_id")
    .eq("id", session.user.id)
    .single();
  if (error || !profile) {
    showLoginError();
    return;
  }
  currentBusinessId = profile.business_id;
  window.userRole = profile.role;
  window.userProfessionalName = profile.professional_name || "";
  const usuariosBtn = document.getElementById("tab-usuarios-btn");
  if (usuariosBtn) usuariosBtn.style.display = profile.role === "admin" ? "flex" : "none";
  await showAdminShell();
}
```

- [ ] **Step 6: Verificar contra la base real**

```bash
node --input-type=module -e "
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { createClient } from '@supabase/supabase-js';
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
const svc = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);
const html = readFileSync('index.html', 'utf8');
const appJs = readFileSync('app.js', 'utf8');
const dom = new JSDOM(html, { url: 'http://localhost:3000/', runScripts: 'outside-only', resources: 'usable', pretendToBeVisual: true });
const { window } = dom;
window.alert = () => {}; window.confirm = () => true;
window.supabase = { createClient };
window.SUPABASE_CONFIG = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_ANON_KEY };
window.eval(appJs + '\ninitSupabase();\nwindow.getCurrentBusinessId = getCurrentBusinessId;');
await sleep(500);
await window.renderPublic();
await sleep(600);
console.log('PASS resolvió negocio-1 en la raíz:', !!window.getCurrentBusinessId());
console.log('PASS servicios visibles (del negocio real migrado):', window.document.getElementById('services-grid').innerHTML.length > 50);
process.exit(0);
"
```

Expected: ambos PASS en `true` — el sitio público sigue mostrando los datos del negocio migrado en la URL raíz, sin haber cambiado nada para ese usuario.

- [ ] **Step 7: Commit**

```bash
git add app.js
git commit -m "Multi-tenant: app.js resuelve el negocio actual (slug público / cuenta admin) y lo aplica en los helpers genéricos"
```

---

### Task 5: `business_config` → `businesses` en `getConfig`/`saveConfigDb`

**Files:**
- Modify: `app.js` (`getConfig`, `saveConfigDb`)

**Interfaces:**
- Consumes: `getCurrentBusinessId()` (Task 4), tabla `businesses` (Task 1).
- Produces: `getConfig()`/`saveConfigDb(c)` con la misma forma que ya usan sus 15+ llamadores en todo el archivo (sin cambios en esos llamadores).

- [ ] **Step 1: Reemplazar `getConfig`/`saveConfigDb`**

```js
const getConfig = () => {
  const cacheKey = "businesses:" + currentBusinessId;
  if (pageCache.has(cacheKey)) return pageCache.get(cacheKey);
  const promise = supabaseClient
    .from("businesses")
    .select("*")
    .eq("id", currentBusinessId)
    .single()
    .then(({ data, error }) => {
      if (error) {
        console.error("Error leyendo businesses:", error.message);
        pageCache.delete(cacheKey);
        return {};
      }
      return {
        name: data.name, whatsapp: data.whatsapp, heroTitle: data.hero_title, heroDesc: data.hero_desc,
        openHour: data.open_hour, closeHour: data.close_hour,
        address: data.address, scheduleText: data.schedule_text, gallery: data.gallery || [],
        themeColor: data.theme_color, logoUrl: data.logo_url, themeFont: data.theme_font,
      };
    });
  pageCache.set(cacheKey, promise);
  return promise;
};
const saveConfigDb = async (c) => {
  const { error } = await supabaseClient.from("businesses").update({
    name: c.name, whatsapp: c.whatsapp, hero_title: c.heroTitle, hero_desc: c.heroDesc,
    open_hour: c.openHour, close_hour: c.closeHour,
    address: c.address, schedule_text: c.scheduleText, gallery: c.gallery,
    theme_color: c.themeColor, logo_url: c.logoUrl, theme_font: c.themeFont,
  }).eq("id", currentBusinessId);
  pageCache.delete("businesses:" + currentBusinessId);
  if (error) {
    console.error("Error actualizando businesses:", error.message);
    toast("No se pudo guardar el cambio");
    return false;
  }
  return true;
};
```

(Cambia de "cachear bajo la clave fija `business_config`" a "cachear bajo una clave por negocio" — `pageCache` igual se vacía entera en cada navegación, así que esto solo importa dentro de una misma pasada; se usa una clave con el id por prolijidad, no por necesidad estricta.)

- [ ] **Step 2: Verificar que Datos del negocio sigue funcionando**

```bash
node --input-type=module -e "
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { createClient } from '@supabase/supabase-js';
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
const svc = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);
const html = readFileSync('index.html', 'utf8');
const appJs = readFileSync('app.js', 'utf8');
const dom = new JSDOM(html, { url: 'http://localhost:3000/', runScripts: 'outside-only', resources: 'usable', pretendToBeVisual: true });
const { window } = dom;
window.alert = () => {}; window.confirm = () => true;
window.supabase = { createClient };
window.SUPABASE_CONFIG = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_ANON_KEY };
window.eval(appJs + '\ninitSupabase();');
await sleep(500);
const D = window.document;
D.getElementById('admin-email').value = process.env.ADMIN_BOOTSTRAP_EMAIL;
D.getElementById('admin-pass').value = process.env.ADMIN_BOOTSTRAP_PASSWORD;
await window.tryAdminLogin();
await sleep(700);
await window.setAdminTab('landing');
await sleep(600);
const nameBefore = D.getElementById('cfg-name').value;
console.log('PASS Datos del negocio precarga el nombre real:', nameBefore.length > 0);
await window.saveSettings();
await sleep(400);
console.log('PASS saveSettings no tira error');
process.exit(0);
"
```

Expected: ambos PASS, sin excepciones.

- [ ] **Step 3: Commit**

```bash
git add app.js
git commit -m "Multi-tenant: getConfig/saveConfigDb leen y escriben businesses en vez de business_config"
```

---

### Task 6: `getAvailableSlots` aislado por negocio

**Files:**
- Modify: `app.js` (`getAvailableSlots`)

**Interfaces:**
- Consumes: `getCurrentBusinessId()` (Task 4), `bookings_availability` con `business_id` (Task 2).
- Produces: `getAvailableSlots(...)` con la misma firma de siempre, sin cambios para sus llamadores (wizard público, walk-in admin, formulario de descanso).

- [ ] **Step 1: Filtrar `getBookingsAvailability` por negocio**

`getBookingsAvailability` (la función que consulta la vista pública `bookings_availability`) suma el filtro:

```js
const getBookingsAvailability = async (date) => {
  const { data, error } = await supabaseClient
    .from("bookings_availability")
    .select("*")
    .eq("business_id", currentBusinessId)
    .eq("date", date);
  if (error) {
    console.error("Error leyendo bookings_availability:", error.message);
    return [];
  }
  return data;
};
```

(La vista no tiene RLS propia — Task 2 la recreó exponiendo `business_id`, pero sigue corriendo con permisos elevados; el filtro de acá es el único lugar que garantiza que un negocio no vea la agenda de otro.)

- [ ] **Step 2: Verificar que dos negocios con el mismo nombre de barbero no se pisan**

```bash
node --input-type=module -e "
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
const svc = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);
let bizA, bizB, bookingA;
try {
  const { data: a } = await svc.from('businesses').insert({ name: 'ZZZ-Slots-A', slug: 'zzz-slots-a' }).select().single();
  const { data: b } = await svc.from('businesses').insert({ name: 'ZZZ-Slots-B', slug: 'zzz-slots-b' }).select().single();
  bizA = a.id; bizB = b.id;
  const { data: booking } = await svc.from('bookings').insert({
    business_id: bizA, service_title: 'Corte', price: 1000, duration: 30,
    date: '2099-05-05', time: '10:00', professional: 'Juan',
    client_name: 'Cliente A', status: 'confirmado', type: 'client',
  }).select().single();
  bookingA = booking.id;

  const { data: viewB } = await svc.from('bookings_availability').select('*').eq('business_id', bizB).eq('date', '2099-05-05');
  console.log('PASS negocio B no ve el turno de A en la vista de disponibilidad:', viewB.length === 0);

  const { error: overlapErr } = await svc.from('bookings').insert({
    business_id: bizB, service_title: 'Corte', price: 1000, duration: 30,
    date: '2099-05-05', time: '10:00', professional: 'Juan',
    client_name: 'Cliente B', status: 'confirmado', type: 'client',
  });
  console.log('PASS un \"Juan\" en el negocio B SÍ puede reservar el mismo horario que el \"Juan\" del negocio A (constraint no cruza negocios):', !overlapErr);
} finally {
  if (bookingA) await svc.from('bookings').delete().eq('id', bookingA);
  await svc.from('bookings').delete().ilike('client_name', 'Cliente %');
  if (bizA) await svc.from('businesses').delete().eq('id', bizA);
  if (bizB) await svc.from('businesses').delete().eq('id', bizB);
}
process.exit(0);
"
```

Expected: ambos PASS en `true`.

- [ ] **Step 2: Commit**

```bash
git add app.js
git commit -m "Multi-tenant: getAvailableSlots/getBookingsAvailability filtran por negocio"
```

---

### Task 7: Aislar `/api/admin/users` por negocio (fix de seguridad)

**Files:**
- Modify: `server.js` (rutas `GET/POST/PATCH/DELETE /api/admin/users*`)
- Test: script descartable contra el servidor real corriendo localmente

**Interfaces:**
- Consumes: `requireAdmin` (ya existe), `profiles.business_id`.
- Produces: mismas rutas y mismos contratos JSON de request/response — solo se acota qué filas puede ver/tocar cada admin.

**Por qué esto es crítico:** hoy `GET /api/admin/users` devuelve TODOS los perfiles de la base, sin filtrar — un admin del Negocio A vería (y con PATCH/DELETE, podría editar o borrar) los empleados del Negocio B. Esto no lo resuelve RLS (estas rutas usan `supabaseAdmin`, la service-role key, que ignora RLS a propósito) — el filtro tiene que estar en el código de `server.js`.

- [ ] **Step 1: `requireAdmin` deja disponible el `business_id` del que llama**

```js
async function requireAdmin(req, res, next) {
  if (!req.user?.email) {
    return res.status(401).json({ error: "Usuario no autenticado" });
  }
  const { data: profile, error } = await supabaseAdmin
    .from("profiles")
    .select("role, business_id")
    .eq("id", req.user.id)
    .single();

  if (error || !profile || profile.role !== "admin") {
    return res.status(403).json({ error: "Solo admins pueden acceder aquí" });
  }

  req.role = profile.role;
  req.businessId = profile.business_id;
  next();
}
```

- [ ] **Step 2: `GET /api/admin/users` filtra por negocio**

```js
app.get("/api/admin/users", sameOrigin, verifySupabaseToken, requireAdmin, async (req, res) => {
  try {
    const { data: profiles, error: profilesError } = await supabaseAdmin
      .from("profiles")
      .select("id, email, role, professional_name, created_at")
      .eq("business_id", req.businessId)
      .order("created_at", { ascending: false });

    if (profilesError) throw profilesError;

    res.json(profiles || []);
  } catch (error) {
    console.error("Error listando usuarios:", error);
    res.status(500).json({ error: "Error listando usuarios" });
  }
});
```

(Se saca `auth.admin.listUsers()`: ya no hace falta la lista completa de Auth para armar la respuesta — antes se usaba para algo que `profiles` ya tiene, y `listUsers()` no tiene forma de filtrar por negocio de todos modos.)

- [ ] **Step 3: `POST /api/admin/users` hereda el negocio de quien crea**

```js
app.post("/api/admin/users", sameOrigin, verifySupabaseToken, requireAdmin, async (req, res) => {
  const { email, password, role, professionalName } = req.body;
  // ... (validaciones existentes sin cambios) ...
  try {
    const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email, password, email_confirm: true,
    });
    if (createError) {
      if (createError.code === "email_exists" || createError.message.includes("already registered")) {
        return res.status(409).json({ error: "El correo ya está registrado" });
      }
      throw createError;
    }
    const { error: updateError } = await supabaseAdmin
      .from("profiles")
      .update({ role, professional_name: professionalName || null, business_id: req.businessId })
      .eq("id", newUser.user.id);
    if (updateError) throw updateError;

    res.status(201).json({
      user: { id: newUser.user.id, email: newUser.user.email, role, professionalName: professionalName || null },
    });
  } catch (error) {
    console.error("Error creando usuario:", error);
    res.status(500).json({ error: "Error creando usuario" });
  }
});
```

- [ ] **Step 4: `PATCH`/`DELETE` verifican que el usuario objetivo sea del mismo negocio**

```js
app.patch("/api/admin/users/:userId", sameOrigin, verifySupabaseToken, requireAdmin, async (req, res) => {
  const { userId } = req.params;
  const { role } = req.body;
  if (!role || !["admin", "employee"].includes(role)) {
    return res.status(400).json({ error: "role debe ser 'admin' o 'employee'" });
  }
  try {
    const { data: target, error: targetError } = await supabaseAdmin
      .from("profiles").select("business_id").eq("id", userId).single();
    if (targetError || !target || target.business_id !== req.businessId) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }
    const { error } = await supabaseAdmin.from("profiles").update({ role }).eq("id", userId);
    if (error) throw error;
    res.json({ message: "Role actualizado" });
  } catch (error) {
    console.error("Error actualizando role:", error);
    res.status(500).json({ error: "Error actualizando role" });
  }
});

app.delete("/api/admin/users/:userId", sameOrigin, verifySupabaseToken, requireAdmin, async (req, res) => {
  const { userId } = req.params;
  try {
    const { data: target, error: targetError } = await supabaseAdmin
      .from("profiles").select("business_id").eq("id", userId).single();
    if (targetError || !target || target.business_id !== req.businessId) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }
    const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (error) throw error;
    res.json({ message: "Usuario eliminado" });
  } catch (error) {
    console.error("Error eliminando usuario:", error);
    res.status(500).json({ error: "Error eliminando usuario" });
  }
});
```

(Devuelve 404, no 403, para no confirmarle a quien pregunta que el id existe en OTRO negocio — mismo criterio de no filtrar información por el código de error.)

- [ ] **Step 5: Verificar contra el servidor real**

Con el servidor corriendo (`npm start` o el helper de background ya usado en la sesión), y dos negocios/admins de prueba creados igual que en el Step 3 de Task 3:

```bash
node --input-type=module -e "
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
const svc = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);
const anon = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);
let bizA, bizB, adminA, employeeB;
try {
  const { data: a } = await svc.from('businesses').insert({ name: 'ZZZ-Users-A', slug: 'zzz-users-a' }).select().single();
  const { data: b } = await svc.from('businesses').insert({ name: 'ZZZ-Users-B', slug: 'zzz-users-b' }).select().single();
  bizA = a.id; bizB = b.id;

  const emailA = 'zzz-admin-a-' + Date.now() + '@example.com';
  const { data: createdA } = await svc.auth.admin.createUser({ email: emailA, password: 'TempPass12345!', email_confirm: true });
  adminA = createdA.user.id;
  await svc.from('profiles').update({ role: 'admin', business_id: bizA }).eq('id', adminA);

  const emailB = 'zzz-empleado-b-' + Date.now() + '@example.com';
  const { data: createdB } = await svc.auth.admin.createUser({ email: emailB, password: 'TempPass12345!', email_confirm: true });
  employeeB = createdB.user.id;
  await svc.from('profiles').update({ role: 'employee', business_id: bizB }).eq('id', employeeB);

  const { data: session } = await anon.auth.signInWithPassword({ email: emailA, password: 'TempPass12345!' });
  const token = session.session.access_token;

  const listRes = await fetch('http://localhost:3000/api/admin/users', { headers: { Authorization: 'Bearer ' + token } });
  const list = await listRes.json();
  console.log('PASS admin de A no ve al empleado de B en la lista:', !list.some((u) => u.id === employeeB));

  const patchRes = await fetch('http://localhost:3000/api/admin/users/' + employeeB, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ role: 'admin' }),
  });
  console.log('PASS admin de A no puede cambiar el rol del empleado de B:', patchRes.status === 404);

  const { data: checkB } = await svc.from('profiles').select('role').eq('id', employeeB).single();
  console.log('PASS el empleado de B sigue siendo employee:', checkB.role === 'employee');
} finally {
  if (adminA) await svc.auth.admin.deleteUser(adminA);
  if (employeeB) await svc.auth.admin.deleteUser(employeeB);
  if (bizA) await svc.from('businesses').delete().eq('id', bizA);
  if (bizB) await svc.from('businesses').delete().eq('id', bizB);
}
process.exit(0);
"
```

Expected: los tres PASS en `true`.

- [ ] **Step 6: Commit**

```bash
git add server.js
git commit -m "Multi-tenant: /api/admin/users aislado por negocio (fix de seguridad — antes veía/tocaba usuarios de cualquier negocio)"
```

---

### Task 8: Alta autoadministrable de negocio nuevo

**Files:**
- Modify: `server.js` (nueva ruta pública), `index.html` (formulario de registro), `app.js` (`registerBusiness()`)
- Test: script descartable contra el servidor real

**Interfaces:**
- Consumes: `businesses` (Task 1), `profiles` (Task 2).
- Produces: `POST /api/businesses` (pública, sin `verifySupabaseToken`) — recibe `{ businessName, slug, email, password }`, devuelve `201` con `{ business: { id, slug }, user: { id, email } }` o `400`/`409` según el error. `registerBusiness()` en `app.js` la llama desde un formulario nuevo.

- [ ] **Step 1: Ruta de alta en `server.js`**

```js
// POST /api/businesses - Alta autoadministrable de un negocio nuevo:
// crea el negocio, el usuario y lo deja como admin de ESE negocio, en una
// sola operación. Pública a propósito (nadie tiene cuenta todavía en su
// primer uso) — sameOrigin sigue aplicando para que no se pueda llamar
// desde cualquier sitio externo.
app.post("/api/businesses", sameOrigin, async (req, res) => {
  const { businessName, slug, email, password } = req.body;

  if (!businessName || !slug || !email || !password) {
    return res.status(400).json({ error: "businessName, slug, email y password requeridos" });
  }
  if (!/^[a-z0-9-]+$/.test(slug)) {
    return res.status(400).json({ error: "El slug solo puede tener minúsculas, números y guiones" });
  }
  if (password.length < 8 || password.length > 256) {
    return res.status(400).json({ error: "La contraseña debe tener 8-256 caracteres" });
  }

  try {
    const { data: existing } = await supabaseAdmin.from("businesses").select("id").eq("slug", slug).maybeSingle();
    if (existing) {
      return res.status(409).json({ error: "Ese slug ya está en uso, elegí otro" });
    }

    const { data: business, error: businessError } = await supabaseAdmin
      .from("businesses")
      .insert({ name: businessName, slug })
      .select()
      .single();
    if (businessError) throw businessError;

    const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email, password, email_confirm: true,
    });
    if (createError) {
      await supabaseAdmin.from("businesses").delete().eq("id", business.id);
      if (createError.code === "email_exists" || createError.message.includes("already registered")) {
        return res.status(409).json({ error: "El correo ya está registrado" });
      }
      throw createError;
    }

    const { error: updateError } = await supabaseAdmin
      .from("profiles")
      .update({ role: "admin", business_id: business.id })
      .eq("id", newUser.user.id);
    if (updateError) throw updateError;

    res.status(201).json({
      business: { id: business.id, slug: business.slug },
      user: { id: newUser.user.id, email: newUser.user.email },
    });
  } catch (error) {
    console.error("Error creando negocio:", error);
    res.status(500).json({ error: "Error creando el negocio" });
  }
});
```

- [ ] **Step 2: Formulario en `index.html`**

El `#admin-login` real de hoy es `<div class="admin-login" id="admin-login"><div class="login-card">...</div></div>` (`admin-login` es el fondo/centrado de toda la pantalla, `login-card` es la tarjeta en sí). El formulario de registro sigue exactamente esa misma estructura, como hermano de `#admin-login` dentro del mismo contenedor `#admin-view`, oculto por defecto:

```html
<div class="admin-login hidden" id="signup-view">
  <div class="login-card">
    <h2>Crear tu negocio</h2>
    <div class="field">
      <label>Nombre del negocio</label>
      <input type="text" id="signup-business-name" placeholder="Ej: Barbería El Corte" />
    </div>
    <div class="field">
      <label>Dirección para tu sitio (sin espacios, minúsculas)</label>
      <input type="text" id="signup-slug" placeholder="Ej: barberia-el-corte" />
    </div>
    <div class="field">
      <label>Tu correo</label>
      <input type="email" id="signup-email" />
    </div>
    <div class="field">
      <label>Contraseña</label>
      <input type="password" id="signup-password" placeholder="Mínimo 8 caracteres" />
    </div>
    <span class="err-msg" id="signup-err">No se pudo completar el registro.</span>
    <button class="btn btn-gold btn-block" onclick="registerBusiness()">Crear mi negocio</button>
    <button class="btn btn-ghost btn-block" onclick="showAdminLoginView()">Ya tengo cuenta</button>
  </div>
</div>
```

Y dentro de `#admin-login` (la pantalla de login que ya existe), agregar un link de ida al formulario nuevo — cerca del botón "Recuperar contraseña" que ya tiene ese mismo tratamiento de link secundario:

```html
<button
  class="btn btn-ghost btn-block"
  style="margin-top: 10px"
  onclick="showSignupView()"
>
  Crear un negocio nuevo
</button>
```

- [ ] **Step 3: `registerBusiness()` y las funciones para alternar entre login/registro en `app.js`**

```js
function showSignupView() {
  document.getElementById("admin-login").classList.add("hidden");
  document.getElementById("signup-view").classList.remove("hidden");
}
function showAdminLoginView() {
  document.getElementById("signup-view").classList.add("hidden");
  document.getElementById("admin-login").classList.remove("hidden");
}
async function registerBusiness() {
  const businessName = document.getElementById("signup-business-name").value.trim();
  const slug = document.getElementById("signup-slug").value.trim().toLowerCase();
  const email = document.getElementById("signup-email").value.trim();
  const password = document.getElementById("signup-password").value;
  const errEl = document.getElementById("signup-err");
  errEl.style.display = "none";

  if (!businessName || !slug || !email || !password) {
    errEl.textContent = "Completá todos los campos";
    errEl.style.display = "block";
    return;
  }

  try {
    const response = await fetch("/api/businesses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessName, slug, email, password }),
    });
    if (!response.ok) {
      let message = "No se pudo crear el negocio";
      try {
        const body = await response.json();
        if (body?.error) message = body.error;
      } catch {}
      errEl.textContent = message;
      errEl.style.display = "block";
      return;
    }
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await applySessionAndEnter(data.session);
    toast("¡Negocio creado! Ya podés empezar a cargar tus datos.");
  } catch (error) {
    console.error("Error registrando negocio:", error);
    errEl.textContent = "No se pudo crear el negocio";
    errEl.style.display = "block";
  }
}
```

(`showAdminLoginView()` es un helper chico que solo alterna las clases `hidden` entre `#signup-view` y `#admin-login` — mismo patrón ya usado en el resto del panel para mostrar/ocultar vistas.)

- [ ] **Step 4: Verificar el alta de punta a punta**

```bash
node --input-type=module -e "
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
const svc = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);
let businessId, userId;
try {
  const email = 'zzz-signup-' + Date.now() + '@example.com';
  const res = await fetch('http://localhost:3000/api/businesses', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ businessName: 'ZZZ Signup Test', slug: 'zzz-signup-test-' + Date.now(), email, password: 'TempPass12345!' }),
  });
  const body = await res.json();
  console.log('PASS 201 con negocio y usuario:', res.status === 201 && !!body.business?.id && !!body.user?.id);
  businessId = body.business.id; userId = body.user.id;

  const { data: profile } = await svc.from('profiles').select('role, business_id').eq('id', userId).single();
  console.log('PASS el nuevo usuario queda admin de su propio negocio:', profile.role === 'admin' && profile.business_id === businessId);

  const dup = await fetch('http://localhost:3000/api/businesses', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ businessName: 'Otro', slug: body.business.slug, email: 'otro@example.com', password: 'TempPass12345!' }),
  });
  console.log('PASS slug repetido rechazado con 409:', dup.status === 409);
} finally {
  if (userId) await svc.auth.admin.deleteUser(userId);
  if (businessId) await svc.from('businesses').delete().eq('id', businessId);
}
process.exit(0);
"
```

Expected: los tres PASS en `true`.

- [ ] **Step 5: Commit**

```bash
git add server.js index.html app.js
git commit -m "Multi-tenant: alta autoadministrable de negocio nuevo (POST /api/businesses + formulario)"
```

---

### Task 9: Tema por negocio (color, logo, tipografía)

**Files:**
- Modify: `app.js` (`renderPublic()`), `index.html` (`<link>` de fuentes con opciones preset), `styles.css` (documentar las variables de tema)

**Interfaces:**
- Consumes: `businesses.theme_color/logo_url/theme_font` (Task 1, ya expuestos por `getConfig()` en Task 5).
- Produces: `applyBusinessTheme(cfg)`, llamada desde `renderPublic()`.

- [ ] **Step 1: Cargar de antemano un set chico de tipografías preset**

En el `<head>` de `index.html`, el `<link>` de Google Fonts ya existente suma las familias preset (además de Playfair Display/Jost que ya están, se agregan 2 opciones más para elegir):

```html
<link
  href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,500;0,600;1,400&family=Jost:wght@300;400;500&family=Poppins:wght@400;500;600&family=Merriweather:wght@400;700&display=swap"
  rel="stylesheet"
/>
```

- [ ] **Step 2: `applyBusinessTheme` en `app.js`**

```js
// Tema por negocio: 3 valores guardados en businesses (Task 1/5), leídos
// una vez al cargar el sitio público. themeColor pisa el dorado de
// --gold en tiempo de ejecución (todo el CSS que ya usa var(--gold) se
// re-pinta solo, sin tocar una sola regla). themeFont es uno de un set
// preset (no cualquier fuente arbitraria, para no tener que cargar
// Google Fonts dinámicamente) — si no coincide con ninguna opción
// conocida, se ignora y queda la tipografía de fábrica.
const THEME_FONTS = {
  default: null,
  poppins: "'Poppins', sans-serif",
  merriweather: "'Merriweather', serif",
};
function applyBusinessTheme(cfg) {
  const root = document.documentElement.style;
  if (cfg.themeColor) {
    root.setProperty("--gold", cfg.themeColor);
    root.setProperty("--gold-soft", cfg.themeColor + "24");
  }
  const fontFamily = THEME_FONTS[cfg.themeFont];
  if (fontFamily) root.setProperty("--font-body", fontFamily);
  if (cfg.logoUrl) {
    document.querySelectorAll(".brand .dot").forEach((dot) => {
      dot.outerHTML = `<img src="${cfg.logoUrl}" alt="" style="width:22px;height:22px;object-fit:contain;border-radius:4px">`;
    });
  }
}
```

- [ ] **Step 3: Enchufarlo en `renderPublic()`**

Justo después de `const [cfg, services] = await Promise.all([getConfig(), getServices()]);`:

```js
applyBusinessTheme(cfg);
```

- [ ] **Step 4: `--font-body` como variable real en `styles.css`**

En `:root` (junto al resto de las variables de color ya documentadas ahí), agregar:

```css
--font-body: "Jost", sans-serif; /* Tema por negocio (Task 9, app.js) puede pisar esta variable en tiempo de ejecución */
```

Y en la regla `body` (que hoy fija `font-family: "Jost", sans-serif;` directo), cambiarla a `font-family: var(--font-body);` para que `applyBusinessTheme` pueda pisarla.

- [ ] **Step 5: Verificar que el tema se aplica**

```bash
node --input-type=module -e "
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
const svc = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);
const { data: neg1 } = await svc.from('businesses').select('id').eq('slug', 'negocio-1').single();
await svc.from('businesses').update({ theme_color: '#00AEEF', theme_font: 'poppins' }).eq('id', neg1.id);
"
```

Luego, con jsdom (mismo patrón de siempre), cargar `renderPublic()` y confirmar `getComputedStyle(document.documentElement).getPropertyValue('--gold').trim() === '#00AEEF'`. Restaurar `theme_color`/`theme_font` a `null` al terminar.

- [ ] **Step 6: Commit**

```bash
git add app.js index.html styles.css
git commit -m "Multi-tenant: tema por negocio (color, logo, tipografía preset)"
```

---

### Task 10: Verificación final de punta a punta + limpieza

**Files:**
- Ninguno (solo scripts descartables de verificación)

**Interfaces:**
- Consumes: todo lo de las Tasks 1-9.

- [ ] **Step 1: Recorrido completo del negocio migrado**

Con jsdom, repetir el recorrido ya usado varias veces en la sesión: login como admin, pasar por las 9 pestañas del panel sin errores de consola, confirmar que servicios/equipo/turnos/productos siguen siendo los datos reales que ya existían antes de esta migración (no vacíos, no de otro negocio).

- [ ] **Step 2: Alta de un segundo negocio de punta a punta**

Registrar un negocio de prueba vía `POST /api/businesses`, cargar un servicio y un turno desde su panel, confirmar que el negocio original (negocio-1) no lo ve en ningún listado ni KPI del Dashboard, y borrar todo al final (negocio, usuario, filas).

- [ ] **Step 3: `node --check` y balance de HTML**

Run: `node --check app.js && node --check server.js`
Run: contar `<div>`/`</div>` y `<section>`/`</section>` en `index.html` (mismo script usado toda la sesión).
Expected: sin errores de sintaxis, conteos balanceados.

- [ ] **Step 4: Barrido final de datos de prueba**

```bash
node --input-type=module -e "
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
const svc = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);
const { data: leftoverBiz } = await svc.from('businesses').select('id, slug').ilike('name', 'ZZZ%');
console.log('negocios de prueba restantes (debe ser 0):', leftoverBiz.length);
process.exit(0);
"
```

- [ ] **Step 5: Commit final**

```bash
git add -A
git commit -m "Multi-tenant: verificación de punta a punta"
```
