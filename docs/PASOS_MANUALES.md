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
2. **`0035_bookings_public_insert_revoke.sql`** — hasta que el código
   nuevo (formulario de reserva llamando a `POST
   /api/public/bookings`) esté online, esta migración deja a TODOS los
   negocios sin poder recibir reservas nuevas. Por eso primero el
   deploy, después esto.
   ```
   npm run db:migrate -- supabase/migrations/0035_bookings_public_insert_revoke.sql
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

## Verificar las cabeceras de seguridad después del próximo deploy

No se pudo probar en este entorno (los headers de `netlify.toml` solo
los aplica la CDN real de Netlify). Después de deployar, correr:
```
curl -I https://tu-sitio.netlify.app/
```
Y confirmar que aparecen `strict-transport-security`,
`x-content-type-options`, `referrer-policy`, `permissions-policy` y
`content-security-policy` en la respuesta. Si algo del panel admin
deja de funcionar después de este deploy (un botón que no hace nada,
algo que debería abrirse y no abre), lo primero a sospechar es el CSP
nuevo — se puede sacar la línea `Content-Security-Policy` de
`netlify.toml` como solución rápida mientras se investiga.

---

## GitHub Actions (CI)

- [ ] Ya corre solo en cada push: sintaxis, tests y escaneo de
  secretos (gitleaks) — sin nada que configurar.
- [ ] **Opcional**: para que `npm run security-check` también corra
  en cada push (crea y borra negocios `zzz-` de prueba contra la base
  real de Supabase), hay que hacer 2 cosas en GitHub → Settings del
  repo:
  1. Settings → Secrets and variables → Actions → Secrets: agregar
     `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE`,
     `SUPABASE_DB_URL` (los mismos valores que tenés en tu `.env`).
  2. Settings → Secrets and variables → Actions → Variables: agregar
     `SECURITY_CHECK_ENABLED` = `true`.
  Sin este paso, ese chequeo simplemente no corre en CI — no rompe
  nada, se queda como algo que corrés vos a mano cuando quieras
  (`npm run security-check`).

---

## Turnstile (captcha invisible de Cloudflare) para el formulario de reserva

Opcional pero recomendado — sin esto, el formulario de reserva sigue
funcionando igual, solo que sin esta capa extra contra bots.

- [ ] Crear una cuenta gratis en [Cloudflare](https://dash.cloudflare.com)
  (no hace falta tener el dominio en Cloudflare para usar Turnstile).
- [ ] Turnstile → Add site → elegir "Invisible" — te da dos claves: una
  "Site Key" (pública) y una "Secret Key" (privada).
- [ ] Configurar `TURNSTILE_SECRET` en Netlify con la Secret Key.
- [ ] **Falta un paso de código** que no se hizo en esta ronda: agregar
  el widget de Turnstile al HTML del formulario de reserva con la Site
  Key (ver `docs/DECISIONES.md`, Tarea 6) — sin ese paso, aunque
  configures `TURNSTILE_SECRET`, el formulario nunca va a mandar un
  token válido y las reservas van a empezar a fallar. Pedíselo a la IA
  cuando tengas la Site Key en la mano.

---
