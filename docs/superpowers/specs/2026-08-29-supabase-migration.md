# Studio Reservas → Supabase Migration Spec

## Goal

Replace the current persistence model — business data in browser `localStorage`,
auth in a hand-rolled Express + SQLite session system — with Supabase:
Supabase Auth for login/roles, Postgres (with RLS) for every business-data
domain currently in `localStorage`. Admins manage staff accounts from a new
"Usuarios" tab instead of open self-registration. The codebase is organized
and commented so it can be resold as a template: a new client gets their own
Supabase project, swaps a handful of `.env` values and CSS color variables,
and has a working, rebranded copy — no hunting through the code for hardcoded
values.

## Current state (context for implementers)

- `server.js`: Express app. Owns auth (`/api/auth/*` routes), sessions in
  SQLite (`sessions` table), scrypt password hashing, a `users` table with
  `role` in `('admin','employee','user')`. Serves `index.html`/`app.js`/`styles.css`
  statically.
- `app.js`: All business data (services, bookings, team, portfolio, products,
  testimonials, faq, attendance, product_sales, stock_movements, client_notes,
  config) lives in `localStorage` under keys in the `KEYS` object
  (`app.js:19-32`). ~119 functions read/write these via the `DB` wrapper
  (`app.js:6-18`) and `get*`/`save*` helper pairs (`app.js:245-268`).
- Supabase project `lzjezebbvzbdrmtgmphk` already exists with two tables that
  do **not** match this app's needs and will be replaced: `pedidos`
  (servicios, total, dia, horario, estado, negocio_id — no primary key) and
  `productos` (nombre, descripcion, precio, categoria, stock, negocio_id — no
  primary key). Both have RLS enabled with zero policies (currently fully
  locked to everyone but the table owner).

## Target architecture

- **Auth:** Supabase Auth (`@supabase/supabase-js` client, loaded in
  `index.html`, used directly from `app.js` in the browser — no more
  `/api/auth/*` routes, no more `sr-session` cookie, no more SQLite `users`/
  `sessions`/`password_resets` tables). Supabase issues its own session
  (stored by `supabase-js` in the browser) and handles password reset emails
  itself (Supabase Auth's built-in email flow, configured in the Supabase
  dashboard — this replaces the broken custom SMTP forgot-password flow in
  `server.js`).
- **Roles:** Supabase Auth has no built-in business-role concept, so a
  `profiles` table (one row per `auth.users` row) carries `role`. A trigger
  gives every new `auth.users` row a `profiles` row defaulting to
  `'employee'`. There is **no public self-registration** — see "Usuarios tab"
  below. Promoting/demoting a user's role happens from that same tab.
- **Business data:** One Postgres table per current `localStorage` key, all
  under RLS, readable/writable by any row in `profiles` (i.e. any logged-in
  staff member — this app has no public self-service data entry, so there is
  no "owner-only" row-level split within a table, only "authenticated staff
  vs. public"). Public site pages (services, portfolio, team, etc. — the
  parts anonymous visitors browse) are readable by the `anon` role too, but
  only writable by authenticated staff.
- **`server.js` after migration:** mostly a static file server
  (`express.static`), but keeps one small privileged API surface: user
  management (see below), because creating/deleting Supabase Auth users
  requires the `service_role` key, which must never reach the browser. All
  the old `/api/auth/*` routes (login/register/session/logout/password
  reset) and the SQLite database are deleted — those are now Supabase Auth's
  job. `cookie-parser` is removed; `helmet` stays (still serving HTTP,
  still worth the security headers).

## Usuarios tab (new)

Only staff create staff accounts — there's no public "Crear usuario" anymore
(the `auth-register-mode` toggle and `/api/auth/register` route are deleted).
A new `tab-usuarios` section in the admin shell, visible to `role: 'admin'`
only, lists every `profiles` row and lets an admin:

- **Create a user:** email + a temporary password (admin sets it directly —
  no dependency on the client's email deliverability being configured,
  important since this is a template other businesses will run
  unsupervised) + role (`admin`/`employee`). The new employee logs in with
  that email/password immediately; they can change it later from
  "Recuperar contraseña" *if* the client has configured Supabase's email
  sending, but nothing depends on that working.
- **Delete a user:** for someone who left. Removes the `auth.users` row
  (the `profiles` row cascades with it via `on delete cascade`) and, as a
  side effect, all their existing `bookings`/`attendance`/etc. rows keep
  their `professional` text field (a name snapshot, not a foreign key to
  `auth.users` — see schema) so historical records aren't affected.
- **Change a user's role:** flip `employee` ↔ `admin`.

None of this can happen with the `anon`/`authenticated` Supabase client from
the browser — `supabase.auth.admin.*` methods require the `service_role`
key. So these three actions are the one place `server.js` still does
privileged work:

```
POST   /api/admin/users          { email, password, role }  → create
DELETE /api/admin/users/:userId                              → delete
PATCH  /api/admin/users/:userId  { role }                    → change role
GET    /api/admin/users                                      → list (could
    also be done client-side with an RLS policy letting admins select all
    profiles rows — done server-side too, for one consistent place that
    checks "is this caller actually an admin")
```

Each of these routes: reads the caller's Supabase access token from an
`Authorization: Bearer <token>` header (the browser already holds this in
the `supabase-js` session — `app.js` attaches it to these four calls only;
every other data call goes straight to Supabase, no `server.js` involved),
verifies it with a service-role Supabase client
(`supabaseAdmin.auth.getUser(token)`), looks up that user's `profiles.role`,
and 403s if it isn't `'admin'`. Only after that check does it touch
`supabase.auth.admin.*`.

## Schema

All tables live in the `public` schema. All use `id uuid primary key default
gen_random_uuid()` unless noted. Run `create extension if not exists pgcrypto;`
first (needed for `gen_random_uuid()`).

### `profiles`
Maps a Supabase Auth user to a business role. Row is created automatically by
a trigger on `auth.users` insert (see RLS section).

| column | type | notes |
|---|---|---|
| id | uuid PK | references `auth.users(id)` on delete cascade |
| email | text not null | denormalized copy, for display without a join |
| role | text not null default `'employee'` | check in `('admin','employee')` |
| created_at | timestamptz not null default now() | |

### `business_config`
Singleton row (`id = 1`), replaces `sr_config`.

| column | type | notes |
|---|---|---|
| id | integer PK | always `1`, enforced with `check (id = 1)` |
| name | text | |
| whatsapp | text | |
| hero_title | text | |
| hero_desc | text | |
| professionals | text[] | |
| open_hour | text | `"09:00"` format, matches current app |
| close_hour | text | |
| address | text | |
| schedule_text | text | |
| gallery | text[] | list of image URLs |

### `services`
Replaces `sr_services`.

| column | type | notes |
|---|---|---|
| id | uuid PK | |
| title | text not null | |
| price | integer not null | |
| duration | integer not null | minutes |
| category | text | |
| image | text | |
| is_combo | boolean not null default false | |
| created_at | timestamptz not null default now() | |

### `bookings`
Replaces `sr_bookings`. `service_title`/`price`/`category` are captured at
booking time (denormalized) so editing a service later doesn't rewrite
history — this matches current `app.js` behavior (`bookingDraft` snapshot in
`app.js:487-620`).

| column | type | notes |
|---|---|---|
| id | uuid PK | |
| service_id | uuid | references `services(id)` on delete set null, nullable |
| service_title | text not null | |
| category | text | |
| price | integer not null | |
| date | date not null | |
| time | text not null | `"14:30"` format |
| professional | text | |
| client_name | text not null | |
| client_phone | text | |
| status | text not null default `'pendiente'` | check in `('pendiente','confirmado','atendido','cancelado')` |
| created_at | timestamptz not null default now() | |

### `team`
Replaces `sr_team`.

| column | type | notes |
|---|---|---|
| id | uuid PK | |
| name | text not null | |
| specialty | text | |
| commission_rate | numeric not null default 40 | percent |
| photo | text | |
| created_at | timestamptz not null default now() | |

### `portfolio`
Replaces `sr_portfolio`.

| column | type | notes |
|---|---|---|
| id | uuid PK | |
| category | text | |
| image | text not null | |
| created_at | timestamptz not null default now() | |

### `testimonials`
Replaces `sr_testimonials`.

| column | type | notes |
|---|---|---|
| id | uuid PK | |
| name | text not null | |
| stars | integer not null | check between 1 and 5 |
| comment | text not null | |
| created_at | timestamptz not null default now() | |

### `faq`
Replaces `sr_faq`.

| column | type | notes |
|---|---|---|
| id | uuid PK | |
| question | text not null | |
| answer | text not null | |
| created_at | timestamptz not null default now() | |

### `products`
Replaces `sr_products`.

| column | type | notes |
|---|---|---|
| id | uuid PK | |
| name | text not null | |
| price | integer not null | |
| stock | integer not null default 0 | |
| low_stock_threshold | integer not null default 5 | |
| image | text | |
| created_at | timestamptz not null default now() | |

### `product_sales`
Replaces `sr_product_sales`.

| column | type | notes |
|---|---|---|
| id | uuid PK | |
| product_id | uuid | references `products(id)` on delete set null, nullable |
| product_name | text not null | snapshot |
| price | integer not null | snapshot |
| qty | integer not null | |
| total | integer not null | |
| professional | text | |
| sale_date | date not null default current_date | |
| created_at | timestamptz not null default now() | |

### `stock_movements`
Replaces `sr_stock_movements`. `quantity` is signed (positive = stock added,
negative = removed), matching `registerStockMovement` in `app.js:1969-1993`.

| column | type | notes |
|---|---|---|
| id | uuid PK | |
| product_id | uuid | references `products(id)` on delete set null, nullable |
| product_name | text not null | snapshot |
| type | text not null | check in `('ingreso','ajuste')` |
| quantity | integer not null | signed delta |
| note | text | |
| movement_date | date not null default current_date | |
| created_at | timestamptz not null default now() | |

### `attendance`
Replaces `sr_attendance`.

| column | type | notes |
|---|---|---|
| id | uuid PK | |
| professional | text not null | |
| attendance_date | date not null | |
| check_in | text | `"09:00"` or null |
| check_out | text | `"18:00"` or null |
| created_at | timestamptz not null default now() | |

### `client_notes`
Replaces `sr_client_notes`. Keyed by phone (or name if no phone), matching
the key logic in `app.js:2031` (`b.clientPhone && b.clientPhone !== "-" ? b.clientPhone : b.clientName`).

| column | type | notes |
|---|---|---|
| client_key | text PK | phone number, or client name if no phone |
| notes | text | |
| updated_at | timestamptz not null default now() | auto-set on every update, see trigger below |

`updated_at` needs a trigger to actually mean "last touched" — a plain
`default now()` only fires on insert. (Found in the final whole-branch
review of the schema plan: as first written, the column silently never
updated.) One shared trigger function, reused by any future table that
needs the same behavior:

```sql
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger set_client_notes_updated_at
  before update on public.client_notes
  for each row execute function public.set_updated_at();
```

## RLS policy design

Two access tiers, same shape on every business table except `profiles`:

1. **Public read** on the tables the public site renders without login:
   `services`, `portfolio`, `team`, `testimonials`, `faq`, `products`,
   `business_config`. Policy: `for select using (true)` for role `anon` and
   `authenticated`.
2. **Staff read/write** on every business table (including the ones above,
   for write; and all of `bookings`, `product_sales`, `stock_movements`,
   `attendance`, `client_notes`, which have no public read at all). Policy:
   `for all using (exists (select 1 from profiles where id = auth.uid()))
   with check (same)`. Any authenticated user with a `profiles` row (i.e.
   every signed-up user, since the trigger creates one for everybody) passes
   this — the admin/employee distinction is enforced in the UI, not in RLS,
   matching the "one shared panel, some tabs hidden by role" decision already
   made for this app. If a stricter split (e.g. only admins can delete
   bookings) is wanted later, that's a second policy scoped to
   `role = 'admin'` in `profiles` — not in this first pass.

`profiles` policy: a user can `select` their own row (`id = auth.uid()`) —
**no update policy**. Role changes only ever happen server-side (Plan 3's
admin API, using the `service_role` key, which bypasses RLS) — there is no
feature anywhere in this app where a user edits their own profile row from
the client, so the safest shape is to not expose write access at all rather
than try to scope it to "every column except `role`". (An earlier version of
this spec had a same-row UPDATE policy with no column restriction — caught in
task review as a privilege-escalation hole: `using (id = auth.uid())` with no
`with check` lets a user set their own `role` to `'admin'`. Removed instead of
narrowed.) Insert happens only via the trigger (`security definer`), never
directly from the client.

## Auth trigger

```sql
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

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
```

## `app.js` data-layer mapping

Every `get*`/`save*` pair (`app.js:245-268`) changes from sync `localStorage`
calls to async `supabase-js` calls. Callers become `async`. Example:

```js
// before
const getServices = () => DB.get(KEYS.SERVICES, []);
const saveServices = (v) => DB.set(KEYS.SERVICES, v);

// after
const getServices = async () => {
  const { data, error } = await supabase.from("services").select("*").order("created_at");
  if (error) { toast("No se pudieron cargar los servicios"); return []; }
  return data;
};
const saveService = async (service) => {
  const { error } = service.id
    ? await supabase.from("services").update(service).eq("id", service.id)
    : await supabase.from("services").insert(service);
  if (error) toast("No se pudo guardar el servicio");
  return !error;
};
```

`seedIfEmpty()` (`app.js:36-242`) is deleted — seed data becomes SQL `insert`
statements run once during migration, not client-side bootstrap logic.

## Template / white-label requirements

This app gets resold to other businesses. Two concrete deliverables, both
mechanical (no new features), that make a new client's setup a config edit
instead of a code hunt:

1. **No stray colors outside `:root`.** `styles.css:2-17` already defines a
   `:root { ... }` block with every base color as a commented variable — that
   part's done, don't rebuild it. What's left: 11 hardcoded hex values still
   appear further down the file (verified with
   `grep -n '#[0-9a-fA-F]\{3,6\}' styles.css`, everything past line 17),
   all of them re-uses of colors that are one shade off an existing variable
   and should just become new named variables in that same `:root` block:

   | hex | occurrences | new variable | comment to attach |
   |---|---|---|---|
   | `#e6c158` | `styles.css:94,101` | `--gold-light` | tono claro para el degradé de botones dorados (arranque del gradiente en `.btn-gold`, `.btn-gallery-add`) |
   | `#161207` | `styles.css:95,102,390,993,1081,1318` | `--on-gold` | color de texto sobre fondos dorados (botones y badges dorados) |
   | `#f0d477` | `styles.css:103` | `--gold-border` | borde claro en `.btn-gallery-add` |
   | `#04120a` | `styles.css:121` | `--on-whatsapp` | color de texto sobre el fondo verde de WhatsApp (`.btn-whatsapp`) |
   | `#fff` | `styles.css:411` | `--photo-frame` | borde tipo marco de foto en las miniaturas del portfolio |

   After this, `:root` is the *only* place a color hex code appears in the
   whole file — a new client re-themes the entire site by editing that one
   block.
2. **Comments aimed at a future editor, not just a reader.** Every new file
   this migration adds (`supabaseClient.js`, the rewritten data-layer
   functions in `app.js`, the new `server.js` admin routes, the SQL
   migration file) gets a comment at the top of each major section
   explaining *what a client-specific customization would touch here* —
   e.g. "cambiar el nombre de la tabla acá si el cliente ya tiene un
   catálogo con otro nombre" where relevant — not a restatement of what the
   code obviously does.

## Out of scope for this spec

- Stricter per-role RLS (e.g. employees can't delete bookings). Ship with the
  single staff-tier policy; tighten later if the business asks for it.
- Migrating existing `localStorage` data into Supabase (there's no real
  production data yet — the app has only ever run with seed data).
- A generic multi-tenant setup (one Supabase project serving many
  businesses via `negocio_id`, which is what the old `pedidos`/`productos`
  tables hinted at). This template is one Supabase project per client
  instead — simpler to reason about, and each client's data is fully
  isolated by construction rather than by a filter that has to be right
  everywhere. Revisit only if a real multi-tenant customer shows up.
