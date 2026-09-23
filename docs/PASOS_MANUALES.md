# Pasos manuales — lanzamiento de Studio Reservas

Esta guía es para vos (no técnico en DNS/hosting) — está escrita en
lenguaje simple, paso a paso, en el orden exacto en que hay que hacerlo.
No sigas el orden salteando pasos: varios dependen de que el anterior ya
esté hecho.

**Orden general: 1) desplegar el código nuevo → 2) recién ahí aplicar las
migraciones restrictivas, EN ESTE ORDEN → 3) correr la verificación de
seguridad.**

## Migraciones restrictivas — aplicar en este orden, después del deploy

1. **`0032_photos_storage_isolation.sql`** — hasta que el código nuevo
   (que sube las fotos nuevas a una carpeta por negocio) esté online,
   esta migración deja a TODOS los negocios sin poder subir fotos. Por
   eso primero el deploy, después esto.
   ```
   npm run db:migrate -- supabase/migrations/0032_photos_storage_isolation.sql
   ```

(Este documento se va completando a medida que se resuelve cada tarea —
ver el resumen final para el estado completo.)

---

## Pasos en el panel de Supabase (dashboard, no requieren código)

Vas a [supabase.com](https://supabase.com) → tu proyecto → las
secciones que menciono entre paréntesis.

- [ ] **Desactivar el registro abierto** (Authentication → Providers →
  Email → apagar "Allow new users to sign up"). Explicación simple: hoy
  cualquiera podría crear una cuenta de usuario en tu sistema sin pasar
  por el formulario de "Crear negocio nuevo" — esa cuenta no puede hacer
  nada (no tiene ningún negocio asignado), pero es higiene sacarle esa
  puerta a nadie que no la necesite.

---
