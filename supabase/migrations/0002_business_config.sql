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
