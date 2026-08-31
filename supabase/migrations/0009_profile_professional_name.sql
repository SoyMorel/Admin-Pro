-- supabase/migrations/0009_profile_professional_name.sql
--
-- Enlaza una cuenta de empleado con su nombre de "profesional" tal como
-- aparece en business_config.professionals y en bookings.professional
-- (son texto libre, no una tabla propia). Un empleado ve solo los turnos
-- de hoy donde bookings.professional = su profiles.professional_name.
-- Lo carga el admin al crear el usuario en la pestaña Usuarios — tiene
-- que escribirse igual que en Configuración → Profesionales.

alter table public.profiles add column if not exists professional_name text;
