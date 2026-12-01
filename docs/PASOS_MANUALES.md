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

## B4b — orden exacto para cerrar los datos públicos

✅ **HECHO el 26/10/2026**: código publicado (commit 87641c1) y 0041, 0042 y
0044 aplicadas de a una, cada una probada antes con preview-restrictive y
verificada después en el sitio real (equipo, tienda, reserva, panel y
"Guardar" en Página principal). security-check contra producción: 15/15
PASS, 0 PENDIENTE. Se deja el procedimiento como referencia:

1. Publicar el código de la rama `pre-venta` (merge a `main` + push).
   Esperar a que Netlify termine y abrir el sitio: tiene que cargar normal
   (equipo, tienda, reservas) — ya usa las vistas y las RPC nuevas.
2. Antes de cada migración restrictiva, probarla sin aplicarla:
   `node scripts/preview-restrictive.mjs supabase/migrations/00XX_....sql`
   (tiene que terminar en "Todo OK").
3. Aplicar de a UNA, y después de cada una abrir el sitio público de
   negocio-1, reservar hasta el paso 3 sin confirmar, y entrar al panel:
   - `npm run db:migrate -- supabase/migrations/0041_team_private.sql`
     → mirar: sección Equipo del sitio, pestaña Barberos > comisiones.
   - `npm run db:migrate -- supabase/migrations/0042_products_private.sql`
     → mirar: tienda del sitio, pestaña Stock.
   - `npm run db:migrate -- supabase/migrations/0044_businesses_private.sql`
     → mirar: el sitio carga (no va a 404), Página principal > Guardar.
4. `npm run security-check`: tiene que dar 0 FAIL y 0 PENDIENTE.

Si algo se rompe después de una de ellas: cada archivo trae su
"Reversión" en el encabezado (una o dos líneas para pegar).

---

## Vista previa al compartir un link (B5b) — cómo comprobarla

1. Pegá el link de una barbería en https://www.opengraph.xyz (o en el
   "Sharing Debugger" de Facebook): tiene que mostrar su nombre, su
   descripción y su foto principal.
2. En WhatsApp: mandate el link a vos mismo. WhatsApp guarda la vista
   previa un tiempo; si cambiaste la foto o el texto, puede tardar en
   actualizarse (agregar "?v=2" al final del link fuerza una nueva).
3. Si un negocio cambia nombre/descripción/foto desde el panel, la vista
   previa se actualiza en hasta 1 minuto (caché de la Edge Function).

---

## Planes y cobros (B1) — uso diario

- Cuando un negocio te paga: `npm run set-plan -- --slug <slug> --paid-until AAAA-MM-DD`
  (la fecha hasta la que queda pago). El script te dice si quedó al día.
- Negocio nuevo: `npm run create-business -- --name "..." --slug ... --email ... --plan mensual --paid-until AAAA-MM-DD`
  (o `--plan vitalicio`).
- Cortar a mano (abuso, pedido del cliente): `--status suspendido`; reactivar: `--status activo`.
- Ver el estado de todos: `npm run db:verify` → sección PLANES.
- Regla: el panel avisa desde 7 días antes; el sitio se pausa al 4° día
  después del vencimiento. Los datos nunca se borran solos.

---

## Demo para las vendedoras (negocio-1) — uso diario

El demo es "Studio Reservas" (negocio-1). Las vendedoras entran al panel
con su propio usuario y pueden tocar todo (turnos, servicios, precios,
fotos, textos); a la 1 am se vuelve solo a como estaba. Si un cliente
quiere verlo "limpio" en el momento, el botón **Restaurar demo** (arriba
en el panel) hace lo mismo al instante.

- **Crear el usuario de las vendedoras** (una sola vez):
  `npm run demo:user` → muestra usuario y contraseña UNA vez; copiarla y
  pasársela por un canal privado. No se guarda en ningún lado.
- **Cambiarle la contraseña** (se perdió, o una vendedora dejó de
  trabajar): `npm run demo:user -- --reset --simple` → contraseña nueva
  fácil de recordar (3 palabras + número, ej. "tijera-navaja-peine-47");
  sin `--simple` sale una de 20 caracteres al azar. La vieja deja de andar.
- **Cambiar lo que se restaura** (ej. agregaste un servicio al demo y
  querés que quede fijo): dejá el demo como querés mostrarlo y corré
  `npm run demo:snapshot`. Desde ahí, la 1 am y el botón vuelven a ESE
  estado.
- **Restaurar a mano desde la compu**: `npm run demo:restore`.
- Qué NO puede hacer el usuario de las vendedoras: crear/borrar usuarios
  (la pestaña Usuarios no aparece y el servidor lo bloquea), ver plan o
  vencimiento, ni recuperar la contraseña por mail (su correo no existe a
  propósito).
- **Ver si corrió la tarea de la 1 am**: Netlify → Logs → Functions →
  `demo-nightly` (dice "restaurado" o el error).

### Deploy demo público con modo prueba (sitio aparte de Netlify)

Es un segundo sitio de Netlify conectado al MISMO repo y a la MISMA base;
lo único distinto es una variable. El sitio de los clientes no se toca.

1. Netlify → "Add new site" → "Import an existing project" → este repo,
   rama `main`. Build y publish salen solos de `netlify.toml`.
2. Variables de entorno de ESE sitio: las mismas que el sitio de clientes
   (copiarlas desde el panel de Netlify, no pegarlas en ningún chat) **más
   `DEMO_MODE` = `true`**. Nunca poner `DEMO_MODE` en el sitio de clientes.
3. `APP_ORIGIN` = la dirección del sitio demo (ej.
   `https://demo-xxx.netlify.app`).
4. Deploy. Probar `/negocio-1`: reservar un turno tiene que terminar en
   "Así de fácil le llegaría a tu negocio…" y el botón tiene que abrir el
   WhatsApp de Matriz Lab.
5. Desactivar la tarea de la 1 am en uno de los dos sitios (la corren los
   dos; no rompe nada, pero alcanza con una).

Comandos: `npm run demo:check` (verifica el bloqueo en la base, no deja
nada guardado) · `npm run demo:ficticio` (vuelve a poner los datos
ficticios y saca la foto).

### Primera vez (orden)

1. `npm run db:backup`
2. Aplicar `supabase/migrations/0046_demo.sql` (aditiva).
3. Dejar el demo como se quiere mostrar y correr `npm run demo:snapshot`.
4. `npm run demo:user` y guardar la contraseña.
5. Publicar el código (rama `demo` → main, cuando el operador lo pida).
6. `SECURITY_CHECK_URL=https://barberia-matriz-lab.netlify.app npm run security-check`
   → 0 FAIL, 0 PENDIENTE.

---

## B2 (zona horaria) — orden de publicación

1. ✅ Hecho (21/10/2026): 0036 y 0037 aplicadas. En un proyecto nuevo,
   aplicarlas ANTES de publicar el código (el servidor las necesita):
   ```
   npm run db:migrate -- supabase/migrations/0036_businesses_timezone.sql
   ```
2. Recién ahí, merge a `main` y push.

---

## Primera página propia (custom-pages/) — cómo confirmar que anda en Netlify

Cuando subas la primera carpeta `custom-pages/<slug>/` y Netlify publique:
1. Abrí `https://tu-sitio.netlify.app/<slug>` — tiene que verse el diseño
   propio, no la plantilla compartida.
2. En Netlify → Deploys → el último → "Deploy log": tiene que decir
   `páginas propias: <slug>`.
3. Si el negocio tiene dominio propio: abrirlo y confirmar lo mismo. Si
   conectaste el dominio DESPUÉS del último deploy, primero "Trigger deploy".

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

## Checklist final antes de lanzar de verdad

En el orden en que tiene más sentido hacerlos:

### 1. Variables de entorno nuevas en Netlify (Site settings → Environment variables)

- [ ] `PROVISION_TOKEN` — generá uno vos mismo, largo y al azar (por
  ejemplo corriendo `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
  en tu terminal) y guardalo en un lugar seguro — sin esto, la ruta de
  alta de negocio autoadministrada sigue cerrada (lo cual está bien:
  vos das de alta negocios con `npm run create-business`, no hace
  falta esta variable para eso).
- [ ] `NODE_ENV` = `production`
- [ ] `APP_ORIGIN` = la URL real de tu sitio (ej.
  `https://studioreservas.com`, con `https://`)
- [ ] `ALLOWED_ORIGINS` — normalmente podés dejarlo vacío (los dominios
  propios de cada negocio se toman solos de la base de datos).
- [ ] `TURNSTILE_SECRET` / `TURNSTILE_SITE_KEY` — solo si hiciste el
  paso de Turnstile de más arriba.

### 2. Plan pago de Supabase

- [ ] Si vas a tener las ~50 barberías activas a la vez, el plan
  gratis de Supabase no alcanza (límites de conexiones, tamaño de
  base, ancho de banda). Pasate al plan Pro desde el dashboard de
  Supabase → Settings → Billing, antes de que el uso real lo obligue de
  urgencia.

### 3. SMTP propio (para que los mails de invitación de usuarios y de
   recuperación de contraseña no cansen el límite gratis de Supabase)

- [ ] Crear cuenta en [Resend](https://resend.com) o
  [SendGrid](https://sendgrid.com) (los dos tienen plan gratis chico).
- [ ] Verificar tu propio dominio ahí (agrega unos registros DNS,
  similar a lo de "Conectar dominio propio" de más abajo).
- [ ] Supabase Dashboard → Project Settings → Auth → SMTP Settings →
  cargar los datos que te da Resend/SendGrid.

### 4. Rotar credenciales (buena práctica antes de un lanzamiento real,
   ya que estas se manejaron/probaron mucho durante el desarrollo)

- [ ] Supabase Dashboard → Settings → API → "Reset" en Service Role
  Key → actualizar `SUPABASE_SERVICE_ROLE` en Netlify.
- [ ] Supabase Dashboard → Settings → Database → "Reset database
  password" → actualizar `SUPABASE_DB_URL` en tu `.env` local (para
  seguir pudiendo correr migraciones) — **ojo**: esto no se guarda en
  Netlify normalmente (Netlify no necesita `SUPABASE_DB_URL`, solo tu
  máquina para migraciones).

### 5. Alertas y monitoreo

- [ ] Netlify → Site settings → Notifications → activar alertas de
  deploy fallido (por mail).
- [ ] Supabase Dashboard → Settings → alertas de uso (para que te
  avise antes de pegarle a un límite del plan).
- [ ] Monitoreo externo de `/api/health` (por ejemplo
  [UptimeRobot](https://uptimerobot.com), gratis) — apuntalo a
  `https://tu-sitio.com/api/health` y que te avise por mail/WhatsApp si
  deja de responder `{"status":"ok"}`.

### 6. Probar una restauración del backup

- [ ] Correr `npm run db:backup` una vez ya en producción, y confirmar
  a mano que el JSON de `backups/<fecha>/` tiene datos reales de
  negocio-1 (no solo que el script no tiró error). No hace falta
  restaurarlo de verdad contra la base real para probarlo — alcanza
  con abrir 1-2 de los archivos y confirmar que los datos tienen
  sentido.

---
