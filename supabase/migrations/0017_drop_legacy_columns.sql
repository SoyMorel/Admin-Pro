-- supabase/migrations/0017_drop_legacy_columns.sql
--
-- Dos columnas confirmadas sin uso en todo el código (frontend, backend,
-- scripts) — verificado con grep exhaustivo antes de esta migración, ver
-- auditoría de performance/limpieza del 2026-09-01:
--
-- business_config.professionals: reemplazada hace tiempo por la tabla
-- team. getConfig()/saveConfigDb() (app.js) usan listas explícitas de
-- columnas — nunca leen ni escriben "professionals", aunque el select("*")
-- la trae de la base. Valor actual: [].
--
-- team.specialty: reemplazada por team.service_ids (tags de servicios).
-- Cero apariciones de ".specialty" como acceso a propiedad en todo el
-- repo — la única coincidencia de la palabra es la clase CSS "specialty"
-- (el estilo del subtítulo de la tarjeta de equipo), que es un string de
-- HTML sin relación con esta columna. saveTeamMember() (app.js) arma a
-- mano el objeto que escribe en team (name, service_ids, photo) y nunca
-- incluye specialty. Tabla team con 0 filas al momento de esta migración.

alter table public.business_config drop column if exists professionals;
alter table public.team drop column if exists specialty;
