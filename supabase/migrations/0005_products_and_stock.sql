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
