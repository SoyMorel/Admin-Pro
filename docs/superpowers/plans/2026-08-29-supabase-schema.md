# Supabase Schema & RLS Implementation Plan (Plan 1 of 5)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up every Postgres table, RLS policy, and the auth trigger this
app needs in the client's Supabase project — no `app.js`/`server.js` changes
in this plan, just the database. When this plan is done, the schema can be
verified independently of the running app.

**Architecture:** One `.sql` file per task under `supabase/migrations/`,
applied in order against `SUPABASE_DB_URL` (the pooler connection string
already in `.env`) with a small Node script (`scripts/run-sql.mjs`) built in
Task 0. A second script, `scripts/verify-schema.mjs`, reports every table,
its columns, its RLS status, and its policies — run after every task as the
"test," and left in the repo afterward as a permanent template tool (a new
client can run it after cloning their own Supabase project to sanity-check
their setup).

**Tech Stack:** Postgres (via Supabase), the `pg` npm package (Node driver,
already installed with `npm install pg --no-save`; this plan adds it to
`package.json` for real), `dotenv` (already a dependency).

**Spec:** `docs/superpowers/specs/2026-08-29-supabase-migration.md` — this
plan implements that spec's "Schema", "RLS policy design", "Auth trigger",
and "Usuarios tab" (`profiles` table only — the API routes are Plan 3) sections.

## Global Constraints

- Every table's primary key is `id uuid primary key default gen_random_uuid()`
  unless the spec says otherwise (`business_config` uses a fixed integer PK;
  `client_notes` is keyed by `client_key text`).
- Every SQL file must be safe to look at and understand on its own — this is
  a template product, so each migration file opens with a comment block
  saying what it creates and, where non-obvious, why a column exists.
- There is no git repository in this project yet, so "commit" steps below
  mean "the file is saved and the migration has been applied and verified" —
  not an actual `git commit`. If a git repo gets added later, these files are
  already organized as clean, meaningful, independent commits.
- Every task's SQL must be **idempotent** (`create table if not exists`,
  `create or replace function`, `drop trigger if exists ... ; create trigger`)
  — this plan's tasks may need to be re-run while iterating, and a client
  re-running the whole migration folder on a fresh project must not error.
- RLS is enabled on every business table with `alter table ... enable row
  level security;` — never ship a table without it.

---

### Task 0: Migration runner + schema verifier

**Files:**
- Create: `scripts/run-sql.mjs`
- Create: `scripts/verify-schema.mjs`
- Modify: `package.json` (add `pg` to `dependencies`, add two `scripts` entries)

**Interfaces:**
- Produces: `node scripts/run-sql.mjs <path-to-sql-file>` — runs one SQL file
  against `SUPABASE_DB_URL`. `node scripts/verify-schema.mjs` — prints every
  public-schema table/column/RLS status/policy. Both are used by every task
  below and by the client after they set up their own Supabase project.

- [ ] **Step 1: Add `pg` as a real dependency**

```bash
npm install pg --save
```

- [ ] **Step 2: Write the SQL runner**

```js
// scripts/run-sql.mjs
//
// Applies one .sql file to the database at SUPABASE_DB_URL. Used to apply
// every file in supabase/migrations/, in order, when setting up a new
// client's Supabase project — or to re-run one file while iterating.
//
// Usage: node scripts/run-sql.mjs supabase/migrations/0001_profiles_and_trigger.sql
import "dotenv/config";
import { readFileSync } from "node:fs";
import pg from "pg";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/run-sql.mjs <path-to-sql-file>");
  process.exit(1);
}

const sql = readFileSync(file, "utf8");
const client = new pg.Client({
  connectionString: process.env.SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
try {
  await client.query(sql);
  console.log(`Applied ${file}`);
} finally {
  await client.end();
}
```

- [ ] **Step 3: Write the schema verifier**

```js
// scripts/verify-schema.mjs
//
// Read-only report of everything in the `public` schema: tables, columns,
// RLS on/off, and policies. Run this after applying migrations to confirm
// they landed — and run it any time something in the app can't read/write
// data, since a missing RLS policy is the most common cause.
//
// Usage: node scripts/verify-schema.mjs
import "dotenv/config";
import pg from "pg";

const client = new pg.Client({
  connectionString: process.env.SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: false },
});

async function main() {
  await client.connect();

  const tables = await client.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' ORDER BY table_name;
  `);
  console.log("=== TABLES ===");
  console.log(tables.rows.map((r) => r.table_name).join(", ") || "(none)");

  for (const { table_name } of tables.rows) {
    const cols = await client.query(
      `SELECT column_name, data_type, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1
       ORDER BY ordinal_position;`,
      [table_name],
    );
    console.log(`\n--- ${table_name} ---`);
    cols.rows.forEach((c) =>
      console.log(`  ${c.column_name} : ${c.data_type} ${c.is_nullable === "NO" ? "NOT NULL" : ""} ${c.column_default ? "DEFAULT " + c.column_default : ""}`),
    );
  }

  const rls = await client.query(`
    SELECT relname AS table_name, relrowsecurity AS rls_enabled
    FROM pg_class JOIN pg_namespace ON pg_namespace.oid = pg_class.relnamespace
    WHERE pg_namespace.nspname = 'public' AND relkind = 'r' ORDER BY relname;
  `);
  console.log("\n=== RLS STATUS ===");
  rls.rows.forEach((r) => console.log(`  ${r.table_name}: ${r.rls_enabled ? "ENABLED" : "DISABLED"}`));

  const policies = await client.query(`
    SELECT tablename, policyname, cmd, roles FROM pg_policies WHERE schemaname = 'public' ORDER BY tablename, policyname;
  `);
  console.log("\n=== POLICIES ===");
  if (policies.rows.length === 0) console.log("  (none defined)");
  policies.rows.forEach((p) => console.log(`  ${p.tablename}.${p.policyname} (${p.cmd}) roles=${p.roles}`));

  const triggers = await client.query(`
    SELECT tgname, relname FROM pg_trigger
    JOIN pg_class ON pg_class.oid = pg_trigger.tgrelid
    WHERE NOT tgisinternal ORDER BY tgname;
  `);
  console.log("\n=== TRIGGERS ===");
  if (triggers.rows.length === 0) console.log("  (none defined)");
  triggers.rows.forEach((t) => console.log(`  ${t.tgname} on ${t.relname}`));

  await client.end();
}

main().catch((err) => {
  console.error("ERROR:", err.message);
  process.exit(1);
});
```

- [ ] **Step 4: Register npm scripts**

In `package.json`, inside `"scripts"`, add:
```json
"db:migrate": "node scripts/run-sql.mjs",
"db:verify": "node scripts/verify-schema.mjs"
```

- [ ] **Step 5: Run the verifier against the current (empty-of-our-tables) database to confirm it works**

Run: `npm run db:verify`
Expected: prints `pedidos` and `productos` (the old tables, still there —
this plan doesn't drop them until the last task), no errors connecting.

- [ ] **Step 6: Save**

Files are in place; `scripts/run-sql.mjs` and `scripts/verify-schema.mjs`
verified working against the live database.

---

### Task 1: `profiles` table + role trigger

**Files:**
- Create: `supabase/migrations/0001_profiles_and_trigger.sql`

**Interfaces:**
- Produces: `public.profiles(id uuid, email text, role text, created_at)`,
  one row per `auth.users` row, auto-created by trigger
  `on_auth_user_created`. Every later task that needs "is this caller staff"
  checks `exists (select 1 from profiles where id = auth.uid())`.

- [ ] **Step 1: Write the migration**

```sql
-- supabase/migrations/0001_profiles_and_trigger.sql
--
-- profiles: one row per Supabase Auth user, carrying the business role
-- Supabase Auth itself doesn't have. A trigger creates this row the moment
-- someone signs up (including when an admin creates a user from the
-- Usuarios tab in Plan 3 — auth.admin.createUser() also inserts into
-- auth.users, which fires this same trigger).
--
-- role defaults to 'employee'. There is no client-facing way to become
-- 'admin' except an existing admin changing it from the Usuarios tab
-- (Plan 3) or, before any admin exists, a manual update run once in the
-- Supabase SQL editor:
--   update public.profiles set role = 'admin' where email = 'you@example.com';

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  role text not null default 'employee' check (role in ('admin', 'employee')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles: user reads own row" on public.profiles;
create policy "profiles: user reads own row"
  on public.profiles for select
  using (id = auth.uid());

-- Deliberately NO update policy: `for update using (id = auth.uid())` with
-- no `with check` would let a user overwrite every column of their own row
-- from the client, including `role` — a self-promotion-to-admin hole (found
-- in task review, see the spec's "RLS policy design" section). Nothing in
-- this app needs a user to edit their own profile row client-side; role
-- changes happen server-side only (Plan 3's admin API, via service_role,
-- which bypasses RLS entirely). This line is a no-op on a fresh project and
-- actively removes the policy if this file is re-run against a database
-- where an earlier version of this migration already created it.
drop policy if exists "profiles: user updates own row" on public.profiles;

-- Inserts only ever happen via the trigger below (security definer, so it
-- runs with the privileges of the function owner, not the calling user) —
-- there is deliberately no insert policy for regular clients.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, role)
  values (new.id, new.email, 'employee');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
```

- [ ] **Step 2: Apply it**

Run: `npm run db:migrate supabase/migrations/0001_profiles_and_trigger.sql`
Expected: `Applied supabase/migrations/0001_profiles_and_trigger.sql`

- [ ] **Step 3: Verify**

Run: `npm run db:verify`
Expected: `profiles` appears under `=== TABLES ===` with columns `id, email,
role, created_at`; `profiles: ENABLED` under `=== RLS STATUS ===`; exactly
one policy listed under `profiles` (`user reads own row` — no update policy,
see the comment in the migration for why); `on_auth_user_created on users`
under `=== TRIGGERS ===`.

- [ ] **Step 4: Save**

---

### Task 2: `business_config` (singleton settings row)

**Files:**
- Create: `supabase/migrations/0002_business_config.sql`

**Interfaces:**
- Produces: `public.business_config`, always exactly one row (`id = 1`).
  Public (`anon`) can read it; only staff can update it.

- [ ] **Step 1: Write the migration**

```sql
-- supabase/migrations/0002_business_config.sql
--
-- business_config: one row (id is always 1, enforced below) holding every
-- setting the public site and the admin Config tab read/write — name,
-- WhatsApp number, hero copy, business hours, address, gallery images.
-- Replaces the old sr_config localStorage key.
--
-- To re-theme this for a new client: this table is data, not code — set
-- these values from the admin Config tab after setup, nothing to edit here.

create table if not exists public.business_config (
  id integer primary key default 1 check (id = 1),
  name text,
  whatsapp text,
  hero_title text,
  hero_desc text,
  professionals text[] not null default '{}',
  open_hour text,
  close_hour text,
  address text,
  schedule_text text,
  gallery text[] not null default '{}'
);

-- Seed the single row if it doesn't exist yet, so the app always has
-- something to read even before anyone opens the Config tab.
insert into public.business_config (id, name, whatsapp, hero_title, hero_desc, open_hour, close_hour, address, schedule_text)
values (
  1,
  'Studio Nyx',
  '5491122334455',
  'Tu espacio de <em>belleza</em> y bienestar',
  'Elegí tu servicio, tu horario ideal y confirmá en segundos. Sin llamadas, sin esperas.',
  '09:00',
  '19:00',
  'Av. Corrientes 1234, CABA',
  'Lun a Sáb de 9 a 19hs'
)
on conflict (id) do nothing;

alter table public.business_config enable row level security;

drop policy if exists "business_config: public read" on public.business_config;
create policy "business_config: public read"
  on public.business_config for select
  to anon, authenticated
  using (true);

drop policy if exists "business_config: staff write" on public.business_config;
create policy "business_config: staff write"
  on public.business_config for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid()))
  with check (exists (select 1 from public.profiles where id = auth.uid()));
```

- [ ] **Step 2: Apply it**

Run: `npm run db:migrate supabase/migrations/0002_business_config.sql`

- [ ] **Step 3: Verify**

Run: `npm run db:verify`
Expected: `business_config` listed with all 10 columns; `ENABLED`; two
policies (`business_config: public read`, `business_config: staff write`).

- [ ] **Step 4: Save**

---

### Task 3: `services` and `bookings`

**Files:**
- Create: `supabase/migrations/0003_services_and_bookings.sql`

**Interfaces:**
- Produces: `public.services`, `public.bookings`. `bookings.service_id`
  references `services.id` (nullable, `on delete set null` — deleting a
  service must never delete its booking history).

- [ ] **Step 1: Write the migration**

```sql
-- supabase/migrations/0003_services_and_bookings.sql
--
-- services: the public catalog (public.site "Nuestros servicios" section
-- and the admin Servicios tab). Replaces sr_services.
--
-- bookings: one row per reservation (public booking wizard, admin Turnos
-- tab). Replaces sr_bookings. service_title/category/price are a SNAPSHOT
-- taken when the booking is made — editing a service's price later must
-- not rewrite historical bookings, so these are deliberately duplicated
-- rather than looked up through service_id at read time.

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  price integer not null,
  duration integer not null,
  category text,
  image text,
  is_combo boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  service_id uuid references public.services (id) on delete set null,
  service_title text not null,
  category text,
  price integer not null,
  date date not null,
  time text not null,
  professional text,
  client_name text not null,
  client_phone text,
  status text not null default 'pendiente' check (status in ('pendiente', 'confirmado', 'atendido', 'cancelado')),
  created_at timestamptz not null default now()
);

alter table public.services enable row level security;
alter table public.bookings enable row level security;

drop policy if exists "services: public read" on public.services;
create policy "services: public read"
  on public.services for select
  to anon, authenticated
  using (true);

drop policy if exists "services: staff write" on public.services;
create policy "services: staff write"
  on public.services for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid()))
  with check (exists (select 1 from public.profiles where id = auth.uid()));

-- bookings has no public read policy at all: the booking wizard only ever
-- INSERTs (a client reserving a turno), and only staff read the list back.
drop policy if exists "bookings: public insert" on public.bookings;
create policy "bookings: public insert"
  on public.bookings for insert
  to anon, authenticated
  with check (true);

drop policy if exists "bookings: staff read and manage" on public.bookings;
create policy "bookings: staff read and manage"
  on public.bookings for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid()))
  with check (exists (select 1 from public.profiles where id = auth.uid()));
```

- [ ] **Step 2: Apply it**

Run: `npm run db:migrate supabase/migrations/0003_services_and_bookings.sql`

- [ ] **Step 3: Verify**

Run: `npm run db:verify`
Expected: both tables listed with their columns; both `ENABLED`; `services`
has 2 policies, `bookings` has 2 policies.

- [ ] **Step 4: Save**

---

### Task 4: `team`, `portfolio`, `testimonials`, `faq`

**Files:**
- Create: `supabase/migrations/0004_content_tables.sql`

**Interfaces:**
- Produces: `public.team`, `public.portfolio`, `public.testimonials`,
  `public.faq` — four simple content tables, all public-read/staff-write,
  same policy shape as `services`.

- [ ] **Step 1: Write the migration**

```sql
-- supabase/migrations/0004_content_tables.sql
--
-- Four public-site content tables, grouped in one file because they share
-- the exact same shape: small, public-read, staff-write, no relationships
-- to other tables. Replaces sr_team, sr_portfolio, sr_testimonials, sr_faq.

create table if not exists public.team (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  specialty text,
  commission_rate numeric not null default 40,
  photo text,
  created_at timestamptz not null default now()
);

create table if not exists public.portfolio (
  id uuid primary key default gen_random_uuid(),
  category text,
  image text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.testimonials (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  stars integer not null check (stars between 1 and 5),
  comment text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.faq (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  answer text not null,
  created_at timestamptz not null default now()
);

-- Policy names are SQL identifiers, not string literals — %I (not %L)
-- quotes them correctly (found necessary during implementation: %L would
-- have produced `create policy 'team: public read' on ...`, a syntax
-- error, since policy names can't be single-quoted string literals).
do $$
declare
  t text;
begin
  foreach t in array array['team', 'portfolio', 'testimonials', 'faq']
  loop
    execute format('alter table public.%I enable row level security;', t);

    execute format('drop policy if exists %I on public.%I;', t || ': public read', t);
    execute format(
      'create policy %I on public.%I for select to anon, authenticated using (true);',
      t || ': public read', t
    );

    execute format('drop policy if exists %I on public.%I;', t || ': staff write', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (exists (select 1 from public.profiles where id = auth.uid())) with check (exists (select 1 from public.profiles where id = auth.uid()));',
      t || ': staff write', t
    );
  end loop;
end $$;
```

- [ ] **Step 2: Apply it**

Run: `npm run db:migrate supabase/migrations/0004_content_tables.sql`

- [ ] **Step 3: Verify**

Run: `npm run db:verify`
Expected: `team`, `portfolio`, `testimonials`, `faq` all listed, all
`ENABLED`, each with 2 policies.

- [ ] **Step 4: Save**

---

### Task 5: `products`, `product_sales`, `stock_movements`

**Files:**
- Create: `supabase/migrations/0005_products_and_stock.sql`

**Interfaces:**
- Produces: `public.products` (public-read, like services), plus
  `public.product_sales` and `public.stock_movements` (staff-only, both
  reference `products.id` nullably with `on delete set null` for the same
  history-preservation reason as `bookings.service_id`).

- [ ] **Step 1: Write the migration**

```sql
-- supabase/migrations/0005_products_and_stock.sql
--
-- products: the shop catalog, public-read like services. Replaces sr_products.
-- product_sales: one row per sale registered from the Barberos tab, used to
-- compute commissions. Replaces sr_product_sales.
-- stock_movements: ingresos/ajustes logged from the Stock tab. Replaces
-- sr_stock_movements. quantity is a SIGNED delta (positive = added,
-- negative = removed) — matches registerStockMovement in the current app.js.
--
-- Neither product_sales nor stock_movements is public-read: only staff ever
-- see sales/stock history.

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price integer not null,
  stock integer not null default 0,
  low_stock_threshold integer not null default 5,
  image text,
  created_at timestamptz not null default now()
);

create table if not exists public.product_sales (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products (id) on delete set null,
  product_name text not null,
  price integer not null,
  qty integer not null,
  total integer not null,
  professional text,
  sale_date date not null default current_date,
  created_at timestamptz not null default now()
);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products (id) on delete set null,
  product_name text not null,
  type text not null check (type in ('ingreso', 'ajuste')),
  quantity integer not null,
  note text,
  movement_date date not null default current_date,
  created_at timestamptz not null default now()
);

alter table public.products enable row level security;
alter table public.product_sales enable row level security;
alter table public.stock_movements enable row level security;

drop policy if exists "products: public read" on public.products;
create policy "products: public read"
  on public.products for select
  to anon, authenticated
  using (true);

drop policy if exists "products: staff write" on public.products;
create policy "products: staff write"
  on public.products for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid()))
  with check (exists (select 1 from public.profiles where id = auth.uid()));

drop policy if exists "product_sales: staff only" on public.product_sales;
create policy "product_sales: staff only"
  on public.product_sales for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid()))
  with check (exists (select 1 from public.profiles where id = auth.uid()));

drop policy if exists "stock_movements: staff only" on public.stock_movements;
create policy "stock_movements: staff only"
  on public.stock_movements for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid()))
  with check (exists (select 1 from public.profiles where id = auth.uid()));
```

- [ ] **Step 2: Apply it**

Run: `npm run db:migrate supabase/migrations/0005_products_and_stock.sql`

- [ ] **Step 3: Verify**

Run: `npm run db:verify`
Expected: all three tables listed, all `ENABLED`; `products` has 2
policies, the other two have 1 each.

- [ ] **Step 4: Save**

---

### Task 6: `attendance`, `client_notes`

**Files:**
- Create: `supabase/migrations/0006_attendance_and_clients.sql`

**Interfaces:**
- Produces: `public.attendance`, `public.client_notes` — both staff-only,
  no relationships to other tables. `client_notes` is keyed by
  `client_key` (a phone number, or a client's name if they have no phone
  on file — matches the key logic in the current `app.js`), not a `uuid`.

- [ ] **Step 1: Write the migration**

```sql
-- supabase/migrations/0006_attendance_and_clients.sql
--
-- attendance: check-in/check-out log from the Barberos tab. Replaces
-- sr_attendance.
--
-- client_notes: free-text notes per client, from the Clientes (CRM) tab.
-- Replaces sr_client_notes. Keyed by client_key = phone number, or the
-- client's name if no phone is on file — this matches how the current
-- app.js identifies a "client" (there's no separate clients table; a
-- client is inferred from their bookings' clientPhone/clientName).

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  professional text not null,
  attendance_date date not null,
  check_in text,
  check_out text,
  created_at timestamptz not null default now()
);

create table if not exists public.client_notes (
  client_key text primary key,
  notes text,
  updated_at timestamptz not null default now()
);

alter table public.attendance enable row level security;
alter table public.client_notes enable row level security;

drop policy if exists "attendance: staff only" on public.attendance;
create policy "attendance: staff only"
  on public.attendance for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid()))
  with check (exists (select 1 from public.profiles where id = auth.uid()));

drop policy if exists "client_notes: staff only" on public.client_notes;
create policy "client_notes: staff only"
  on public.client_notes for all
  to authenticated
  using (exists (select 1 from public.profiles where id = auth.uid()))
  with check (exists (select 1 from public.profiles where id = auth.uid()));
```

- [ ] **Step 2: Apply it**

Run: `npm run db:migrate supabase/migrations/0006_attendance_and_clients.sql`

- [ ] **Step 3: Verify**

Run: `npm run db:verify`
Expected: both tables listed (`client_notes` has no `id` column — that's
correct, its PK is `client_key`), both `ENABLED`, one policy each.

- [ ] **Step 4: Save**

---

### Task 7: Drop the old `pedidos`/`productos` tables

**Files:**
- Create: `supabase/migrations/0007_drop_legacy_tables.sql`

**Interfaces:**
- Consumes: nothing from earlier tasks (this is cleanup).
- Produces: a clean `public` schema with only this app's 12 tables.

- [ ] **Step 1: Write the migration**

```sql
-- supabase/migrations/0007_drop_legacy_tables.sql
--
-- pedidos/productos were an earlier, unrelated attempt at this schema
-- (no primary keys, didn't match what this app needs — see the spec's
-- "Current state" section for the full story). Superseded by bookings/
-- products above. Safe to drop: there's no real data in them yet.

drop table if exists public.pedidos;
drop table if exists public.productos;
```

- [ ] **Step 2: Apply it**

Run: `npm run db:migrate supabase/migrations/0007_drop_legacy_tables.sql`

- [ ] **Step 3: Final full verification**

Run: `npm run db:verify`
Expected output, in full:
- `=== TABLES ===`: exactly `attendance, bookings, business_config,
  client_notes, faq, product_sales, products, profiles, portfolio,
  services, stock_movements, team, testimonials` (13 tables — 12 business
  tables + `profiles`). No `pedidos`, no `productos`.
- `=== RLS STATUS ===`: every one of those 13 tables shows `ENABLED`.
- `=== POLICIES ===`: 2 policies each on `business_config`, `services`,
  `team`, `portfolio`, `testimonials`, `faq`, `products` (public read +
  staff write) and on `bookings` (`public insert` + `staff read and
  manage`); exactly 1 each on `attendance`, `client_notes`, `product_sales`,
  `stock_movements` (staff only — no public policy at all) and on
  `profiles` (`user reads own row` — no update policy).
- `=== TRIGGERS ===`: `on_auth_user_created on users`.

- [ ] **Step 4: Save**

---

## Self-review notes (from writing this plan)

- **Spec coverage:** every table in the spec's "Schema" section has a task;
  the "Auth trigger" section is Task 1; "RLS policy design" is folded into
  every table's task rather than being its own task, since a table without
  its policies isn't a meaningful deliverable on its own. The "Usuarios tab"
  section's *server-side API* is explicitly Plan 3, not here — this plan only
  builds `profiles`, which that API depends on.
- **Not covered here (by design, per the spec's "Out of scope"):** stricter
  per-role RLS, and migrating real `localStorage` data (there isn't any yet).
- **Type consistency:** every `references public.X (id)` matches the `id
  uuid primary key` of table `X` defined in an earlier task in this same
  plan (`bookings.service_id` → Task 3's own `services.id`;
  `product_sales.product_id`/`stock_movements.product_id` → Task 5's own
  `products.id`) — no forward references to a table defined in a later task.
