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
