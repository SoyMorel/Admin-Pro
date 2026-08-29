-- supabase/migrations/0007_drop_legacy_tables.sql
--
-- pedidos/productos were an earlier, unrelated attempt at this schema
-- (no primary keys, didn't match what this app needs — see the spec's
-- "Current state" section for the full story). Superseded by bookings/
-- products above. Safe to drop: there's no real data in them yet.

drop table if exists public.pedidos;
drop table if exists public.productos;
