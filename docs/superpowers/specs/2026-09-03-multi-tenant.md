# Multi-tenant: de un negocio a una plataforma para ~50 barberías — Spec

Decisiones charladas y confirmadas con el usuario en conversación (2026-09-02
a 2026-09-03), antes de tocar código. Este doc es la referencia de "qué y
por qué"; el plan de implementación (a escribir después, en
`docs/superpowers/plans/`) es el "cómo, paso a paso".

## Problema

Studio Reservas se construyó como un sistema de UN solo negocio: hay una
sola fila de `business_config` (id=1 fijo), y ninguna tabla (`services`,
`team`, `bookings`, `products`, etc.) tiene noción de "a qué negocio
pertenece este dato". Las políticas RLS de lectura pública y escritura
staff son globales, sin ningún filtro por negocio.

El objetivo es venderle este mismo sistema a ~50 barberías, probablemente
todas usándolo al mismo tiempo, sin que:
- Cada una necesite su propia base de datos (operativamente inmanejable:
  el plan gratis de Supabase pausa proyectos inactivos, y cada fix de
  código habría que aplicarlo 50 veces).
- Una vea o pueda tocar los datos de otra.

## Decisiones

1. **Una sola base de datos compartida, no una por negocio.** Se agrega
   una tabla nueva `businesses` (id, nombre, slug/ruta pública, dominio
   propio opcional, datos de tema — ver punto 8, fecha de alta). Todas las
   tablas existentes suman una columna `business_id uuid not null
   references businesses(id)`. `business_config` deja de ser una fila fija
   con `id=1`: sus columnas (whatsapp, horarios, etc.) se mudan a
   `businesses`, una fila por negocio.

2. **`profiles.business_id`: 1 cuenta de login = 1 negocio.** Sin tabla
   intermedia para "una persona con varios negocios" — si alguien tiene 2
   locales, usa 2 cuentas con 2 mails distintos. Ya es así de simple hoy
   (profiles ↔ un solo role); esto solo agrega una columna más al mismo
   patrón.

3. **Aislamiento de datos: RLS existente + un chequeo de `business_id`.**
   Las políticas "staff write" que ya se restringieron a `role = 'admin'`
   (migración `0018_restrict_write_to_admin.sql`) suman una condición más:
   el `business_id` de la fila tiene que ser igual al `business_id` del
   perfil de quien escribe. Mismo mecanismo ya probado (join contra
   `profiles` vía `auth.uid()`), una condición extra. Las tablas privadas
   (`bookings`, `attendance`, `client_notes`, `product_sales`,
   `stock_movements`) quedan bloqueadas por completo entre negocios — ni
   lectura ni escritura cruzada, ni por error de la página ni por alguien
   llamando a la API de Supabase directo.
   Las tablas de lectura pública (`services`, `team`, `portfolio`, etc.)
   siguen con policy de lectura abierta a `anon` — no son datos
   confidenciales, están pensadas para mostrarse sin login — pero el
   sitio público SIEMPRE pide con `.eq('business_id', X)`, así cada uno
   solo ve y muestra lo suyo.

4. **Alta autoadministrable, activa al instante.** Hoy no existe ningún
   flujo de "registrarse sin cuenta previa" — el único camino es que un
   admin ya logueado cree la cuenta de otro (`POST /api/admin/users`,
   protegido por `requireAdmin`). Se agrega una ruta pública nueva
   (`POST /api/businesses` o similar) que, en una sola operación:
   - crea la fila en `businesses`,
   - crea el usuario de Supabase Auth,
   - crea su `profiles` con `role='admin'` y `business_id` = el negocio
     recién creado.
   Sin aprobación manual: queda usable de inmediato. Sin cobro integrado
   (ver punto 7).

5. **Alta de empleados: mismo flujo de hoy, ahora acotado por negocio.**
   `POST /api/admin/users` (ya existe) sigue igual, pero el nuevo empleado
   hereda el `business_id` de quien lo crea — nunca se puede crear (ni por
   bug ni a propósito) un usuario para un negocio ajeno.

6. **Hosting: un solo despliegue en Vercel o Netlify, sin dominio propio
   del operador.** El panel admin vive en una sola URL para los 50
   negocios: qué negocio ve cada uno se resuelve por `profiles.business_id`
   de la cuenta logueada, nunca por la URL. El sitio público de cada
   negocio arranca en una ruta sobre esa misma URL (`.../<slug-del-negocio>`)
   — funciona apenas se da de alta, sin ninguna configuración de DNS.

7. **Dominio propio del cliente: opcional, conectado a mano.** Si un
   negocio quiere `suempresa.com`, se conecta del lado de Vercel/Netlify
   (unos clics del operador) más un dato que el cliente pega en la
   configuración de su propio dominio. No se automatiza (alta frecuencia
   baja para ~50 negocios) — el operador ya usa este mismo sistema para
   guardar el dominio conectado de cada negocio (`businesses.custom_domain`).

8. **Cobro: 100% manual, fuera del sistema.** El sistema no procesa pagos
   ni sabe de planes/tarifas. Cuando el operador cobra (por fuera, como
   sea), activa lo que corresponda a mano (ej: conectar el dominio). Una
   integración de cobro automático queda explícitamente fuera de alcance
   de este spec — sería su propio proyecto aparte si hace falta después.

9. **Personalización visual — dos niveles:**
   - **Tema (la mayoría de los negocios):** `businesses` guarda color
     principal, logo y tipografía. La misma plantilla (`index.html` +
     `app.js` + `styles.css`) los lee al cargar y se pinta con esos
     valores — cero desarrollo por cliente.
   - **Diseño a medida (casos puntuales):** para un negocio que pide un
     layout completamente distinto, se construye un `index.html`/CSS
     propio para ese negocio (operador o Claude), servido en la MISMA
     ruta/dominio que ya tiene ese negocio (punto 6/7) — solo cambia qué
     archivo HTML se sirve ahí, no la infraestructura. Ese archivo se
     conecta a la MISMA base compartida (mismas credenciales de Supabase,
     mismo `business_id`) y reusa `app.js` sin duplicarlo: sus funciones
     ya leen y escriben sobre elementos por `id`, así que un diseño nuevo
     solo necesita reproducir esos mismos `id` en su propio HTML. El panel
     admin nunca se personaliza por negocio — es la misma herramienta de
     trabajo para los 50, sea cual sea el diseño público de cada uno.

10. **Migración de los datos existentes.** El negocio actual (el único que
    hay hoy) se convierte en la primera fila de `businesses` ("negocio
    #1"), y todas las filas existentes de `services`/`team`/`bookings`/etc.
    se les asigna ese `business_id` en la misma migración que agrega la
    columna — nadie pierde datos, el negocio actual sigue funcionando
    exactamente igual, solo que ahora con la etiqueta puesta.

## Explícitamente fuera de alcance (por ahora)

- Una cuenta de login administrando más de un negocio.
- Cobro/facturación automática dentro del sistema.
- Conexión automática de dominios propios (vía API de Vercel/Netlify).
- Aprobación manual de altas nuevas (queda para más adelante si hace
  falta filtrar spam).
- Un editor de "tema" dentro del panel admin (por ahora el operador
  actualiza esos valores directamente; una pantalla para que el propio
  negocio lo cambie solo puede agregarse después sin tocar el resto).

## Nota aparte (tarea distinta, no depende de esto)

El usuario pidió además una auditoría de responsive design (menús
hamburguesa, todas las secciones del panel) en toda la app existente. No
depende de la migración a multi-tenant y no está cubierta por este spec —
se aborda como tarea separada.
