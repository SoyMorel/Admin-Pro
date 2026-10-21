-- 0036_businesses_timezone.sql
--
-- ADITIVA — compatible con el código ya desplegado hoy.
--
-- Tarea B2 (= Tarea 9 de docs/RIESGOS_RESIDUALES.md): "qué día es hoy"
-- se calculaba en UTC (toISOString), así que entre las 21:00 y las 23:59
-- de Argentina el sistema ya creía que era el día siguiente. Cada negocio
-- guarda ahora su zona horaria (nombre IANA, ej. 'America/Argentina/
-- Buenos_Aires'), y app.js/server.js calculan "hoy" y "ahora" en esa
-- zona. No cambia el formato de ninguna fecha ya guardada (siguen siendo
-- 'YYYY-MM-DD'), solo cómo se calcula la de hoy.
--
-- Sin check constraint contra pg_timezone_names a propósito: un check no
-- puede consultar otra tabla. Si alguna vez se carga una zona inválida,
-- los helpers de fecha caen al default en vez de romper.
alter table public.businesses
  add column if not exists timezone text not null default 'America/Argentina/Buenos_Aires';
