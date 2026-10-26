# Riesgos residuales — hardening pre-lanzamiento

Lo que se dejó pendiente **a propósito** durante este hardening, con el
motivo y el impacto real si no se hace. No son bugs olvidados — son
decisiones conscientes de alcance.

(Se completa a medida que aparece cada caso — ver el resumen final para
el estado completo.)

---

## Tarea 8 (resto) — auditoría de `innerHTML`, `safeUrl()`, validación de tema — ✅ RESUELTA (B4a, oct. 2026)

Ver `docs/AUDITORIA_INNERHTML.md` y `docs/DECISIONES.md` (sección B4a). Texto original abajo como registro.

**Estado**: sin hacer. Solo se aplicaron las cabeceras HTTP (HSTS,
nosniff, Referrer-Policy, Permissions-Policy, CSP parcial) — ver
`DECISIONES.md`. Lo que sigue pendiente:

1. **Auditar los ~64 usos de `innerHTML` en `app.js`** — confirmar que
   todo lo que viene de la base de datos pasa por `escapeHtml()` antes
   de insertarse en el DOM. La mayoría ya lo hace (patrón establecido
   en el proyecto), pero no se revisó uno por uno en esta ronda.
2. **`safeUrl()`**: función nueva que solo acepte URLs `https:` (más un
   `data:image/...` propio de placeholder, si existe uno) — aplicarla a
   cada lugar que interpola `image`, `photo`, `logoUrl`, `gallery`, y
   los links de redes sociales antes de meterlos en un `src=`/`href=`
   (evita que un admin de un negocio, o alguien que comprometa su
   cuenta, guarde `javascript:...` en uno de estos campos).
3. **Validación de `themeColor`/`themeFont`**: regex hex estricto para
   color (`/^#[0-9a-f]{6}$/i`) del lado del cliente, más un `check
   constraint` en la migración de `businesses` (`theme_color ~
   '^#[0-9a-f]{6}$'`); `themeFont` limitado a las claves conocidas de
   `THEME_FONTS` en app.js, mismo criterio (constraint `check
   (theme_font is null or theme_font in (...))`).

**Por qué no se hizo**: es un trabajo grande (revisar 64 sitios uno por
uno con cuidado de no romper el render de ningún negocio) que no
entraba con el tiempo restante de esta ronda sin arriesgar hacerlo
superficialmente. El CSP parcial ya aplicado (Tarea 8, parcial) reduce
algo el impacto de un XSS que sí exista (no puede iframear el sitio en
otro, no puede mandar un formulario a otro origen), pero no lo
elimina.

**Impacto real si se deja así**: medio — un admin comprometido de un
negocio, o un bug de escapeo no detectado, podría inyectar HTML/JS en
el sitio público de SU PROPIO negocio (no afecta a otros negocios,
gracias al aislamiento por `business_id` que sí está bien cubierto).

---

## Tarea 9 — Fechas en UTC / zona horaria por negocio: ✅ RESUELTA (B2, oct. 2026)

Resuelta: ver `docs/DECISIONES.md`, sección "B2 — Zona horaria por negocio". Se deja el texto original abajo como registro.

**Estado**: sin empezar.

Todo el sistema arma sus claves de fecha con `.toISOString().slice(0,
10)` (`fmtDateKey` en app.js y sus ~10 usos: dashboard, ventas, agenda,
walk-ins), que calcula la fecha en UTC, no en la zona horaria real del
negocio. Para un negocio en Argentina (UTC-3), esto se nota cerca de la
medianoche: un turno cargado a las 21:30 hora local todavía cae del
lado equivocado de la fecha en algunos cálculos según cómo interprete
el navegador de quien lo carga.

**Cómo resolverlo, la próxima vez**:
1. Columna `timezone` en `businesses` (default
   `'America/Argentina/Buenos_Aires'`) — migración aditiva simple.
2. Un helper que formatee usando `Intl.DateTimeFormat` con esa zona
   horaria en vez de `toISOString()` crudo, y reemplazar los ~10 usos
   de `fmtDateKey`/cálculos de "hoy" por él.
3. Tests para el caso límite: 21:30-23:59 hora local (que cruza a "otro
   día" en UTC) y el último día del mes (para los reportes mensuales de
   ventas/comisiones).

**Por qué no se hizo**: toca ~10 lugares distintos del código con
cálculos de fecha ya delicados (turnos, comisiones, dashboard) — se
priorizaron las tareas de aislamiento entre negocios (1-7) por sobre
esta, que es un bug de precisión, no un agujero de seguridad.

**Impacto real**: bajo-medio, solo cerca de la medianoche, y solo para
negocios que ya están en un huso horario distinto de UTC (todos, si son
de Argentina).

## Tarea 10 — Tema por marca ampliado: no se hizo

**Estado**: sin empezar. Sigue funcionando el sistema actual (un solo
acento `theme_color` + `theme_font`, sin paleta completa, sin
`scripts/set-theme.mjs`, sin chequeo de contraste WCAG). Ver
`Contexto del proyecto.md`, sección 4, para cómo funciona hoy y por qué
el operador decidió no construirle pantalla en el panel.

**Por qué no se hizo**: es una feature grande (columna jsonb nueva,
derivación de tonos, chequeo de contraste, script CLI nuevo) sin
relación con seguridad — quedó fuera del alcance priorizado de esta
ronda de hardening.

## Tarea 11 (resto) — SEO dinámico por negocio: ✅ RESUELTA (B5b, 26/10/2026)

Ver `docs/DECISIONES.md`, sección "B5b". Texto original abajo como registro.

**Estado**: solo se hizo `robots.txt` (ver Tarea 13 en
`DECISIONES.md`). El resto — `document.title`/description/Open Graph
por negocio, y la Netlify Edge Function para que WhatsApp/Instagram
(que no ejecutan JS) vean el título/imagen correctos al compartir un
link — no se hizo.

**Por qué no se hizo**: la Edge Function es una pieza de infraestructura
nueva (no solo código de la app) que requeriría probarse contra un
deploy real de Netlify, algo que no se pudo hacer en este entorno (ver
Tarea 8, mismo motivo para las cabeceras HTTP).

## Tarea 12 — Recordatorios de mañana: ✅ RESUELTA (B5a, oct. 2026)

Resuelta: ver `docs/DECISIONES.md`, sección "B5a". Se deja el texto original abajo como registro.

**Estado**: sin empezar. No se agregó el bloque "Recordatorios de
mañana" en la agenda ni la columna `reminded_at` en `bookings`.

**Cómo resolverlo, la próxima vez**: es chico y acotado — una migración
aditiva (`alter table bookings add column if not exists reminded_at
timestamptz`), una consulta que filtre turnos de mañana sin
`reminded_at`, y reusar `sendReminder()`/el patrón de
`sendConfirmation()` que ya existen en app.js para el link de wa.me.

**Por qué no se hizo**: quedó al final de la lista de prioridad (no es
un tema de seguridad ni de aislamiento entre negocios) y no alcanzó el
tiempo de esta ronda.

---

## `team.commission_rate` sigue siendo legible por `anon` — ✅ RESUELTO (B4b, migración 0041 aplicada el 26/10/2026)

Ver `docs/DECISIONES.md`, sección "B4b". Texto original abajo como registro.

**Estado**: sin resolver. Se intentó y se revirtió — ver
`docs/DECISIONES.md`, sección "Tarea 7 (parcial)".

**Qué es**: cualquier visitante del sitio público (sin login) puede
leer el % de comisión de cada barbero/estilista de cualquier negocio,
vía la API pública de Supabase con la clave anon (que ya está expuesta
en el navegador, como en cualquier app de Supabase). No es una
contraseña ni un dato de un cliente final — es un número interno de
negocio (cuánto le paga el dueño a su empleado).

**Por qué no se cerró en esta ronda**: `getTeam()` (app.js) se usa en
~11 lugares distintos, tanto en el sitio público como en el panel
admin, todos pidiendo `select("*")`. Restringir la columna
`commission_rate` a nivel de base para el rol `anon` rompe el `SELECT`
COMPLETO en Postgres si el pedido es `"*"` (no proyecta solo lo
permitido, deniega todo) — se comprobó esto rompiendo por un momento la
sección "Equipo" del sitio público antes de revertir.

**Cómo resolverlo bien, la próxima vez**:
1. Separar `getTeam()` en dos funciones: `getTeam()` (pública, `select`
   explícito de `id, name, photo, service_ids, business_id,
   created_at` — SIN `commission_rate`) y `getTeamWithCommissions()`
   (autenticada, columnas completas) — usada solo donde hace falta:
   `renderCommissions()` y, si el formulario de edición de equipo
   también expone el campo, ahí también.
2. Actualizar cada uno de los ~11 call-sites según si necesita el dato
   de comisión o no (la mayoría no lo necesita — son renders públicos
   o listas de nombres).
3. Desplegar ese cambio de código.
4. Recién ahí aplicar la migración restrictiva:
   `revoke select on public.team from anon; grant select (id, name,
   photo, service_ids, business_id, created_at) on public.team to
   anon;` — en ese orden, nunca antes del deploy.

**Impacto real si se deja así**: bajo-medio. Es un dato interno, no de
un cliente final ni una credencial — pero es información que el dueño
de cada negocio probablemente no espera que sea pública.

## `products.stock` y `products.low_stock_threshold` públicos — ✅ RESUELTO (B4b, migración 0042 aplicada el 26/10/2026)

Ver `docs/DECISIONES.md`, sección "B4b". Texto original abajo como registro.

**Estado**: revisado, sin resolver — severidad baja, no se priorizó.

El stock exacto y el umbral de "poco stock" de cada producto son
legibles por cualquier visitante anónimo (misma causa raíz: `products:
public read` sin restricción de columnas). Es información
competitiva menor (un competidor podría scrapear el inventario exacto),
no un dato personal ni sensible de un cliente. Mismo patrón de arreglo
que `commission_rate` si se decide cerrarlo — separar el `select()`
público del admin.

## Listado completo de negocios accesible con la clave anon — ✅ RESUELTO (B4b, migración 0044 aplicada el 26/10/2026)

Ver `docs/DECISIONES.md`, sección "B4b". Texto original abajo como registro.

**Estado**: sin resolver del todo — ver Tarea 7 en `DECISIONES.md`.

`businesses: public read` (`using(true)`) deja que cualquiera con la
clave anon (pública, embebida en el sitio) haga `select * from
businesses` sin ningún filtro y traiga nombre, WhatsApp, horarios,
dirección y dominio propio de los ~50 negocios de una sola vez, en vez
de tener que conocer el slug de cada uno. Ninguno de esos datos es
secreto en sí mismo (es lo mismo que muestra la página pública de cada
negocio), pero permite armar de una sola consulta la lista completa de
clientes de la plataforma — valor competitivo/de spam, no una fuga de
datos de clientes finales.

**Por qué no se cerró**: la corrección real (RPCs `get_business_by_slug`
/`get_business_by_domain` + revocar el `select` directo de la tabla)
requiere migrar `getConfig()`/`resolveBusinessFromUrl()` en app.js
(y el `resolveSlugForRequest` equivalente en server.js) al RPC, y
verificar que la policy de escritura de admins (`businesses: staff
write`, que compara `business_id = businesses.id` en su `USING`) siga
funcionando después de revocar el `SELECT` de tabla a `authenticated`
— no se pudo confirmar ese punto con el tiempo disponible en esta
ronda, y tocar la escritura del propio negocio de un admin es
demasiado sensible para arriesgarlo sin probarlo primero.

**Impacto real si se deja así**: bajo. No hay datos de clientes finales
ni credenciales — es exactamente la misma información que ya es pública
en la propia página de cada negocio, solo que se puede pedir toda junta
en vez de negocio por negocio.

---
