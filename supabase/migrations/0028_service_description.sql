-- 0028_service_description.sql
--
-- Un servicio suele incluir varias cosas (ej: "Barba" puede ser prolijado
-- + toalla caliente + perfilado) y hoy no hay dónde aclararlo, ni en el
-- panel ni en la tarjeta del catálogo público. Texto libre, opcional (un
-- servicio cargado antes de esta migración simplemente no muestra nada
-- ahí hasta que se le complete).
alter table public.services add column if not exists description text;
