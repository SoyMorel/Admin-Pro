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
