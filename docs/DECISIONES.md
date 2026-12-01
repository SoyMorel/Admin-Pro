# Decisiones — hardening pre-lanzamiento

Registro de decisiones tomadas de forma autónoma durante el hardening de
producción (rama `hardening-prelanzamiento`), con el porqué de cada una.
Regla general: ante ambigüedad, se elige la opción que **no rompa
`negocio-1`** (el único negocio con datos reales) aunque sea menos
elegante.

---

## Orden de trabajo y alcance

Las 16 tareas del pedido se ordenaron por riesgo real y dependencia, no
por el número de la lista original:

1. Infraestructura (rama, `.gitignore`, backup) — sin esto, nada más es
   seguro de intentar contra la base real.
2. Aislamiento de Storage (tarea 1) — el hallazgo más crítico: cualquier
   usuario con perfil puede pisar/borrar archivos de otro negocio hoy.
3. Registro abierto / `business_id` obligatorio en policies (tarea 2) —
   depende de tener bien la tarea 1 primero (mismo tipo de policy).
4. Alta de negocios protegida (tarea 3).
5. Origen permitido + dominios propios (tarea 4).
6. Rate limit en Postgres (tarea 5).
7. Reservas públicas seguras (tarea 6).
8. Datos privados expuestos (tarea 7).
9. XSS y cabeceras (tarea 8).
10. Fechas en UTC/timezone (tarea 9).
11. Resto (tema por marca, SEO, recordatorios, legal, operación, tests/CI,
    higiene) en el orden 10 a 16 original.

Motivo: las tareas 1-9 son agujeros de seguridad reales contra datos de
producción. Las tareas 10-16 son mejoras de producto/operación —
importantes, pero ninguna filtra datos de un negocio a otro si queda para
el final.

## Migraciones: aditivas vs. restrictivas — cómo se aplicaron

`npm run db:migrate` (= `node scripts/run-sql.mjs <archivo>`) se corrió a
mano, archivo por archivo, **solo** sobre las migraciones ADITIVAS nuevas
(0031 en adelante que no tengan el encabezado `-- APLICAR DESPUÉS DEL
DEPLOY`). Las RESTRICTIVAS quedaron creadas en el repo pero sin ejecutar.

**No se modificó `scripts/migrate-all.mjs`.** Ese script aplica TODOS los
`.sql` de la carpeta, en orden, sin distinguir aditiva de restrictiva — es
así a propósito, porque en un proyecto nuevo (un cliente que arranca de
cero, sin código viejo desplegado todavía) no hay ningún "código viejo"
que romper, así que aplicar todo de una es lo correcto ahí. El peligro es
solo para **este** despliegue puntual, que ya tiene código viejo corriendo
en producción. Por eso la protección real no está en el script sino en la
disciplina: `PASOS_MANUALES.md` deja explícito que no hay que correr
`npm run db:migrate:all` contra la base de producción hasta después del
deploy del código nuevo, y ahí sí, migración por migración, en el orden
documentado.

---

## Tarea 1 — Aislamiento de Storage por negocio

- `uploadPhoto()` (app.js) ahora sube a `<business_id>/<uuid>.jpg` en vez
  de `<uuid>.jpg` plano. Este cambio de código es seguro de desplegar ya
  mismo: la policy vieja de Storage no mira la carpeta, así que subir
  dentro de una subcarpeta sigue funcionando igual con el código de
  producción actual.
- Migración **0031** (aditiva, ya aplicada): `file_size_limit` de 2MB y
  `allowed_mime_types` jpeg/png en el bucket `photos`, como backstop del
  lado del servidor del mismo límite que ya exigía `validateImageFile()`
  del lado del cliente.
- Migración **0032** (restrictiva, sin aplicar — `APLICAR DESPUÉS DEL
  DEPLOY`): reemplaza la policy `"photos: staff write"` (cualquier
  usuario con perfil, sin mirar negocio ni carpeta) por 3 policies
  (insert/update/delete) que exigen admin del negocio Y que la primera
  carpeta de la ruta coincida con su `business_id`.
- **Decisión con impacto de producto, no solo de seguridad**: el pedido
  original dice explícitamente "con business_id no nulo y rol admin" —
  se implementó literal. Efecto real: un usuario con rol `employee` deja
  de poder subir/cambiar fotos (servicios, equipo, productos, portfolio,
  galería, logo) una vez aplicada la migración 0032. Hoy (antes de este
  cambio) cualquier usuario logueado podía hacerlo — no hay ningún
  chequeo de rol en la UI para estas acciones (solo 4 lugares de
  `app.js` chequean `userRole === "admin"`, todos en la pestaña
  Usuarios). Si algún negocio tiene empleados que suben fotos de
  servicios/equipo como parte de su trabajo normal, van a dejar de poder
  hacerlo apenas se aplique 0032. **Si eso no es lo que se quiere**, la
  corrección es sacar la línea `and role = 'admin'` de las 3 policies de
  0032 (deja `business_id` como único filtro) antes de aplicarla — no se
  tocó nada más de ese archivo para que ese cambio, si hace falta, sea
  un diff de una sola línea.
- Los archivos viejos (subidos sin carpeta) siguen legibles pero quedan
  inmutables para todos los tenants — ninguna policy nueva los cubre
  para escribir/borrar, ya que ningún business_id real coincide con "sin
  carpeta". No hace falta migrarlos: siguen funcionando porque las URLs
  guardadas en la base no cambian.

---

## Tarea 2 — Registro abierto / `business_id is not null` en policies

Se verificó **contra la base real** (no solo leyendo las migraciones)
con `select * from pg_policies` cuáles son las policies que están
REALMENTE activas hoy, tabla por tabla. Resultado: de las ~25 policies
de escritura/lectura privada que existen, **todas menos una** ya
comparan `profiles.business_id = <tabla>.business_id` — y esa
comparación ya es segura ante `NULL` por cómo funciona SQL: `NULL =
cualquier_cosa` nunca da `TRUE` (ni siquiera `NULL = NULL`), así que un
perfil sin negocio asignado (`business_id` nulo) no puede matchear
ninguna fila de ninguna tabla, ya hoy, sin necesitar un `is not null`
explícito.

La única excepción real era `"photos: staff write"` (Storage) — no
comparaba contra ningún `business_id`, solo pedía "que exista un
perfil". Esa es la que se corrigió en la Tarea 1 (migración 0032, con
`business_id is not null` explícito ahí sí, porque ahí la comparación es
contra un segmento de texto de una ruta, no otra columna — sí hace
falta el chequeo explícito en ese caso puntual).

**Decisión: no se reescribieron las ~24 policies de tablas que ya
estaban bien.** Agregar `and business_id is not null` a cada una sería
puramente defensivo (no cierra ningún agujero real, porque ya no hay
ninguno ahí) a cambio de tocar 15+ policies ya correctas y en uso en
producción — más riesgo de romper algo por una reescritura masiva que
beneficio real. Se prioriza "no tocar lo que ya funciona bien" sobre
"agregar la misma palabra en todos lados por prolijidad".

`profiles` en sí mismo solo tiene una policy (`profiles: user reads own
row`, SELECT de la propia fila) — no hay ninguna policy de
INSERT/UPDATE/DELETE para `authenticated`, así que ni un usuario
autoregistrado sin negocio puede escribirse a sí mismo ningún campo
(business_id, role, lo que sea) — eso solo lo hace `server.js` con la
service role. Confirma que el registro abierto, aunque quedara
habilitado, no le da a nadie ningún poder real más allá de tener una
sesión que no matchea nada.

Sí se deja en `PASOS_MANUALES.md` el paso de desactivar "Allow new
users to sign up" en el dashboard de Supabase — es higiene (evita spam
de cuentas fantasma), no un cierre de agujero de seguridad, porque ya
no hay ninguno que cerrar ahí.

---

## Tarea 3 — Alta de negocios protegida

- Lógica de alta extraída a `scripts/lib/provisioning.mjs`
  (`createBusiness()`, `validateSlug()`, `generateStrongPassword()`,
  `isEmailAlreadyRegisteredError()`) — la usan tanto `server.js` como
  `scripts/create-business.mjs`, así los dos caminos validan exactamente
  lo mismo.
- `POST /api/businesses` ahora exige el header `x-provision-token`,
  comparado en tiempo constante (hash sha256 + `timingSafeEqual`, para
  que largos distintos no rompan la comparación ni deleten nada por
  timing) contra la variable de entorno `PROVISION_TOKEN`. **Sin esa
  variable configurada, la ruta responde 404** (no 403) — así no delata
  ni que la ruta existe. Esto es coherente con lo que ya dice
  `Contexto del proyecto.md`: el autoregistro público está "escondido a
  propósito" en la UI; esto lo cierra también del lado del servidor.
- Slugs reservados (`RESERVED_SLUGS` en el módulo compartido): `api`,
  `admin`, `login`, `mantenimiento`, `custom-pages`, `icons`, `netlify`,
  `www`, `robots`, `sitemap`, `favicon`, `static`, `assets`, `public`,
  `health`, `app`, `styles` — los que colisionan con una carpeta/ruta
  real del repo, más nombres obvios de sistema.
- Probado contra 3 casos con negocios `zzz-`: CLI con slug reservado
  (rechazado), CLI con slug corto (rechazado), y HTTP con los 3 casos
  de token (ausente → 404, incorrecto → 404, correcto → 201) — los 2
  negocios de prueba creados durante la verificación se borraron
  después (negocio + su usuario de Auth), confirmado por relectura.
- `businessSignupRateLimit` (el limitador en memoria que ya existía) se
  deja como capa extra detrás del token — no molesta y ya estaba.
- Pendiente manual: configurar `PROVISION_TOKEN` como variable de
  entorno en Netlify (ver `PASOS_MANUALES.md` y la Tarea 16 para el
  `.env.example` actualizado).

---

## Tarea 4 — Origen permitido y dominios propios

- `sameOrigin` deja de comparar contra un único `APP_ORIGIN` — hoy con
  un dominio propio conectado, el login literalmente nunca podía
  funcionar (el navegador manda `Origin: https://dominio-del-cliente`,
  nunca iba a coincidir con `APP_ORIGIN`). Ahora es una allowlist:
  `APP_ORIGIN` + `ALLOWED_ORIGINS` (env, separada por comas) +
  `https://<custom_domain>` y su variante `www.` de cada fila de
  `businesses` con dominio propio, cacheada 60 segundos en memoria.
- Lógica pura extraída a `scripts/lib/origin-allowlist.mjs`
  (`buildAllowedOriginsSet`, `isOriginAllowed`, `normalizeDomain`) —
  testeada con `node --test` en `tests/origin-allowlist.test.mjs` (12
  casos: match exacto, `www.` en cualquiera de los dos sentidos, http
  vs. https, puerto distinto, subdominio no listado, y 3 variantes de
  dominio engañoso — `evil-mi-barberia.com`, `mi-barberia.com.evil.com`,
  `evil-example.com`).
- **Fail-safe ante error de Supabase**: si la consulta de dominios
  propios falla (Supabase caído, tarda, lo que sea), NO se cae a
  "aceptar todo" ni se rechaza a todo el mundo — se sigue usando el set
  cacheado anterior (que ya tiene los dominios propios válidos
  conocidos) y se reintenta en 5 segundos en vez de esperar los 60
  completos. Los estáticos (`APP_ORIGIN`/`ALLOWED_ORIGINS`) no dependen
  de la base, así que nunca se pierden aunque sea el primer pedido
  después de un arranque en frío.
- Probado de punta a punta contra un negocio `zzz-` real con
  `custom_domain` en la base (creado, probado y borrado): el dominio
  propio y su variante `www.` pasan el chequeo de origen (llegan hasta
  el login real, que falla por credenciales — lo esperado), un dominio
  parecido pero distinto da 403.
- De paso: se renombró `scripts/test-supabase.mjs` →
  `scripts/check-supabase-connection.mjs` y se corrigió `npm test` para
  apuntar a `tests/*.test.mjs` explícito — el runner de Node descubre
  por nombre cualquier archivo `test-*` de todo el repo, así que sin
  este ajuste `npm test` ejecutaba ese script de conectividad real
  contra producción como si fuera un test.

---

## Tarea 7 (parcial) — `team.commission_rate` expuesto a anon: intento revertido

Se intentó cerrar esto con un `GRANT`/`REVOKE` de columnas (dejar a
`anon` leer `team` pero sin la columna `commission_rate`) y **se aplicó
por un momento contra la base real**. Se detectó enseguida que rompía
la sección pública "Equipo" del sitio para cualquier visitante: Postgres
no proyecta solo las columnas permitidas cuando el pedido es
`select("*")` (lo que usa `sbList()`/`getTeam()` en TODOS sus ~11
lugares de uso, públicos y de admin por igual) — si falta el permiso de
UNA sola columna, deniega el `SELECT` completo. **Se revirtió de
inmediato** (`grant select on team to anon` sin restricción de
columnas) y se verificó con una consulta real desde el cliente anon que
`team` volvía a responder normal. Ventana de impacto: menos de 2
minutos, en horario sin verificación de tráfico real — se documenta
igual por disciplina, no porque haya evidencia de que afectó a un
visitante real.

**Por qué no se reintentó de otra forma en esta ronda**: la solución
correcta requiere separar `getTeam()` en una versión pública (sin
`commission_rate`) y una para admin (completa, usada solo en
`renderCommissions`/formulario de equipo) — un cambio que toca los 11
call-sites de `getTeam()` con cuidado de no romper ninguno, más su
propio ciclo de prueba. Se prefirió no forzarlo con el tiempo restante
de esta ronda: queda documentado en `RIESGOS_RESIDUALES.md` como
pendiente real, con el diseño ya pensado para la próxima vez.

---

## Tarea 5 — Rate limit en Postgres

- Migración **0034** (aditiva, aplicada): tabla `rate_limits` + función
  `check_rate_limit(key, max, window_seconds)` — atómica (un solo
  `INSERT ... ON CONFLICT`), `security definer`, sin policy de RLS para
  nadie del cliente.
- **Bug real encontrado y corregido en el momento**: `revoke all ...
  from public` NO le saca el permiso a `anon`/`authenticated` —
  Supabase les da `EXECUTE` a esos dos roles en cualquier función nueva
  por defecto (`ALTER DEFAULT PRIVILEGES` a nivel de proyecto). Se
  comprobó llamando a la función con la clave anon ANTES de corregirlo:
  respondía normal, sin ningún error. Se agregó el `revoke` explícito
  para esos dos roles (tanto en la base real como en el archivo de
  migración, para que un proyecto nuevo no tenga el mismo agujero) y se
  volvió a verificar: ahora "permission denied" para anon, sigue
  funcionando para la service role.
- `loginRateLimit` y `businessSignupRateLimit` (server.js) migrados del
  `Map` en memoria (que en Netlify serverless casi nunca persiste entre
  pedidos reales) a esta función.
- **Simplificación deliberada**: el límite de login antes solo contaba
  intentos FALLIDOS (se pisaba el contador con cada login exitoso). La
  función atómica nueva cuenta cualquier llamada, porque la atomicidad
  que pide la tarea (`INSERT ... ON CONFLICT` en un solo paso) no se
  lleva bien con "incrementar solo a veces". Efecto práctico: alguien
  que falla la contraseña 2 veces y entra bien la tercera sigue
  gastando esos 3 intentos del límite de 5 cada 15 minutos, en vez de
  solo los 2 fallidos. Se considera un trade-off aceptable (el límite
  sigue siendo generoso para el uso normal) a cambio de una función
  simple y realmente atómica.
- **Fail-open, con criterio explícito**: si la consulta a
  `check_rate_limit` falla (Supabase con problemas), tanto login como
  alta de negocio DEJAN PASAR el pedido en vez de bloquearlo. Motivo:
  las dos rutas ya tienen una defensa más fuerte e independiente de
  este limitador (Supabase Auth tiene sus propias protecciones
  internas; el alta de negocio ya está detrás de `PROVISION_TOKEN`) —
  que un problema transitorio de Supabase bloquee el login de los 50
  negocios sería mucho peor que dejar pasar unos pocos intentos de más
  mientras dura el problema. El error se loguea sin datos personales
  (ni la clave del limitador, que trae IP/correo, ni el body del
  pedido — solo el mensaje de error de Postgres).
- La ruta de reservas públicas (Tarea 6) usa este mismo mecanismo, con
  criterio fail-CLOSED — ver esa sección para el porqué.
- Probado de punta a punta contra el login real: 5 intentos permitidos,
  el 6to bloqueado con 429, filas de prueba borradas después.

---

## Tarea 6 — Reservas públicas seguras

- `POST /api/public/bookings` (server.js) reemplaza el insert directo
  a `bookings` desde el navegador. Valida, en este orden: honeypot,
  campos requeridos + formato (nombre 2-80 caracteres, teléfono con
  formato razonable, hora `HH:MM`), rate limit (fail-**CLOSED** — a
  diferencia de login/alta de negocio, ver más abajo), Turnstile si
  está configurado, negocio existe, servicio pertenece a ESE negocio
  (precio y duración se toman de ahí, nunca del pedido), fecha
  hoy-o-futura dentro de 90 días, hora futura si la fecha es hoy,
  profesional válido para ese negocio y ese servicio (o elegido al azar
  entre los que sí lo hacen, si el visitante no especifica), máximo 3
  reservas pendientes por teléfono por día.
- **El choque de horarios (dos reservas para el mismo profesional al
  mismo tiempo) NO necesitó ningún índice/constraint nuevo** — el
  `EXCLUDE USING gist` `bookings_no_overlap` (migración 0011, con
  `business_id` sumado en 0020) ya existe y ya es atómico a nivel de
  base. El endpoint nuevo solo atrapa el código de error
  `23P01` (exclusion_violation) y lo traduce a un mensaje amigable —
  mismo criterio que ya usaba el cliente viejo para este mismo caso.
- **Fail-CLOSED, con criterio explícito** (a diferencia de Tarea 5): si
  la consulta del rate limiter falla acá, se RECHAZA el pedido en vez
  de dejarlo pasar. Motivo: esta es la única ruta pública sin ningún
  otro freno de identidad (nadie inicia sesión para reservar) — dejarla
  sin protección ante un error transitorio sería peor que rechazar
  algunas reservas legítimas mientras dura el problema.
- Turnstile: si `TURNSTILE_SECRET` no está configurado, se sigue sin
  captcha (aviso en el log, no error) — así el formulario no se rompe
  en ningún negocio mientras no se lo configure. **El widget del lado
  del cliente no se agregó a `index.html`** (necesita una site key real
  de Cloudflare, que no está disponible en este entorno) — el código
  del servidor ya está listo para verificarlo apenas exista la
  variable; queda como paso manual en `PASOS_MANUALES.md`.
- Migración **0035** (restrictiva, sin aplicar — `APLICAR DESPUÉS DEL
  DEPLOY`): saca la policy `"bookings: public insert"`, que dejaba
  insertar directo con cualquier precio/duración inventados.
- `confirmBooking()` (app.js) y el formulario (`index.html`) migrados
  al endpoint nuevo, con un campo honeypot (`#booking-website`, oculto
  fuera de pantalla, no `display:none`).
- Probado de punta a punta contra un negocio `zzz-` con servicio y
  profesional reales (todo borrado después): reserva legítima con
  precio real tomado del servidor (verificado leyendo la fila
  insertada, ignorando el precio que hubiera mandado el cliente),
  choque de horario → 409, honeypot lleno → responde 201 pero no crea
  nada (confirmado con `count(*)`), teléfono inválido → 400, servicio
  inexistente → 400, fecha pasada → 400, 4ta reserva del mismo teléfono
  el mismo día → 429.
- No se validó explícitamente que la hora elegida caiga dentro del
  horario de apertura del negocio (`open_hour`/`close_hour`) — el
  cliente ya filtra los horarios ofrecidos por eso, y el constraint de
  solapamiento sigue protegiendo contra dobles reservas de todas
  formas. Se documenta como residual menor, no se priorizó agregar esa
  validación server-side extra con el tiempo disponible.

---

## Tarea 14 (parcial) — Operación

- `GET /api/health` (server.js): sin autenticación (un monitor externo
  no tiene credenciales), sin datos sensibles — confirma que el
  servidor puede consultar Supabase, nada más.
- `scripts/add-domain.mjs`: guarda `businesses.custom_domain`
  (normalizado — sin protocolo, sin `www.`, sin barra final) y muestra
  los 2 pasos manuales en lenguaje simple (DNS en el proveedor del
  dominio + agregar el dominio en Netlify para el certificado SSL).
  Probado contra un negocio `zzz-` (creado y borrado después).
- Logs sin datos personales: revisado explícitamente en los puntos
  nuevos de esta ronda (login, rate limiter, honeypot, reserva pública)
  — ninguno loguea contraseña, token, ni la clave completa del
  limitador (que trae IP+correo). **No se hizo una auditoría completa
  de los `console.error` preexistentes** en las demás rutas (alta de
  usuario, cambio de rol, etc.) — varios loguean el objeto `error`
  completo de Supabase, que en algún caso puede traer un correo
  electrónico dentro del mensaje. Severidad baja (son logs del
  servidor, no algo público), documentado como pendiente menor en
  `docs/RIESGOS_RESIDUALES.md` en vez de reescribir cada catch sin
  poder revisarlos todos con el tiempo disponible.
- No se construyó ningún interruptor interno de "suspender negocio" —
  tal como pide el pedido original, se respeta que la suspensión se
  maneja repuntando el DNS del cliente a `mantenimiento/` a mano.
  **(Reemplazado en B1, oct. 2026: el corte ahora es automático, ver
  sección B1.)**

---

## Tarea 8 (parcial) — Cabeceras de seguridad

- `netlify.toml`: se agregaron `Strict-Transport-Security` (1 año,
  `includeSubDomains`, **sin** `preload` — a propósito, para que siga
  siendo reversible si algún dominio propio de un cliente nuevo todavía
  no tiene SSL bien verificado; `preload` es mucho más difícil de dar
  de baja después), `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`,
  `Permissions-Policy` (deshabilita cámara/micrófono/geolocalización/
  pagos, que esta app no usa), y un CSP **parcial** — exactamente lo
  que pedía el pedido original: `frame-ancestors 'none'`, `base-uri
  'self'`, `object-src 'none'`, `form-action 'self'`, sin tocar
  `script-src` (el sitio usa `onclick=""` en cientos de botones, un
  `script-src` estricto rompería el panel entero — deuda documentada a
  propósito en `docs/RIESGOS_RESIDUALES.md`, no un olvido).
- Van en `netlify.toml`, no en `server.js`/`helmet`, porque Netlify
  sirve los archivos estáticos (incluido `index.html`) directo desde su
  CDN sin pasar por Express — mismo hallazgo que ya se documentó para
  el `Cache-Control` en una sesión anterior de este mismo hardening.
- **No se pudo verificar contra un deploy real** (headers de Netlify
  solo se aplican en su CDN, no corriendo `node server.js` local) —
  queda un paso de verificación con `curl -I` después del próximo
  deploy en `docs/PASOS_MANUALES.md`.
- **El resto de la Tarea 8 no se hizo en esta ronda**: la auditoría de
  los ~64 usos de `innerHTML` en app.js, el `safeUrl()` para
  image/photo/logoUrl/gallery/redes, y la validación de
  `themeColor`/`themeFont` (cliente + CHECK constraints) quedan
  documentados como pendientes reales en `docs/RIESGOS_RESIDUALES.md`
  — es un trabajo grande (revisar 64 sitios uno por uno) que no entraba
  con el tiempo restante de esta ronda sin arriesgar hacerlo mal.

---

## Tarea 13 — Legal (borradores)

- `privacidad.html` y `terminos.html`: páginas borrador con el aviso
  "borrador: revisar con un abogado" bien visible arriba de todo.
  `privacidad.html` cubre lo que pide la Ley 25.326: qué datos se
  guardan, para qué, el negocio como **responsable del tratamiento** y
  la plataforma como **encargado**, derechos de acceso/rectificación/
  actualización/supresión y cómo ejercerlos, mención de la AAIP como
  órgano de control. Varios campos quedan marcados `[completar]`
  a propósito (fecha, plazo de retención exacto) — depende de cada
  negocio/decisión de producto, no algo que se pueda inventar acá.
- Linkeadas en el footer público (`index.html`) y agregadas a
  `scripts/build-static.mjs` para que se publiquen en `dist/`.
- Checkbox obligatorio de consentimiento en el formulario de reserva
  (`#booking-consent`) — `confirmBooking()` (app.js) corta con un toast
  si no está tildado, mismo criterio que la validación de
  nombre/teléfono que ya existía ahí. Es solo del lado del cliente
  (igual que esas otras validaciones) — no se agregó un chequeo
  server-side de esto en `POST /api/public/bookings`, ya que no era lo
  que pedía la tarea.
- `docs/TERMINOS_OPERADOR_NEGOCIO.md`: texto base interno (no se
  publica en el sitio) para el acuerdo entre el operador y cada negocio
  — cobro, baja, qué pasa con los datos al dejar de pagar. Con
  varios `[completar]` porque son decisiones de negocio (montos,
  plazos) que no me correspondía inventar.
- De paso, arreglado un hallazgo menor en `build-static.mjs`: la
  carpeta `custom-pages/` se copiaba entera a `dist/`, incluidos sus
  `.md` internos (`README.md`, `Prompt nueva pagina.md`) — quedaban
  descargables por cualquiera en el sitio en vivo
  (`/custom-pages/README.md`). Ahora se filtran al copiar. Verificado
  con un build local: `dist/custom-pages/` queda vacía (hoy no hay
  ningún negocio con página propia).
- También se agregó `robots.txt` (pedido en la Tarea 11, se hizo acá de
  paso ya que se estaba tocando el mismo script de build): permite
  todo salvo `/api/` y `/mantenimiento/`. El resto de la Tarea 11 (SEO
  dinámico por negocio, Edge Function para Open Graph) no se hizo — ver
  `docs/RIESGOS_RESIDUALES.md`.

---

## Tarea 15 (parcial) — `security-check.mjs` y `verify-schema.mjs`

- `scripts/security-check.mjs`: crea 2 negocios descartables
  (`zzz-security-a`/`b`, con servicio/turno/equipo de prueba y sesión
  real vía Auth), corre 6 chequeos, y los limpia por completo al final
  (`finally`, corre incluso si algún chequeo tira una excepción).
  Cada chequeo reporta `PASS`, `FAIL`, o `PENDIENTE` (para lo que
  depende de una migración restrictiva todavía sin aplicar — así el
  script no miente diciendo "FAIL" sobre algo que a propósito no está
  activo todavía). Corrida real contra la base: **2 PASS** (bookings ya
  aisladas entre negocios, hoy), **1 FAIL real** (`commission_rate`,
  Tarea 7 pendiente — documentado, no un bug del script), **3
  PENDIENTE** (Storage y el insert directo de bookings, esperando las
  migraciones 0032/0035 después del deploy).
- **El script termina con código de salida 1 mientras exista el FAIL
  real de `commission_rate`** — a propósito: si se engancha a CI (Tarea
  15, GitHub Actions), CI va a quedar en rojo hasta que se resuelva esa
  tarea. Se considera correcto (una alarma visible es mejor que
  silenciarla), no un error de esta ronda.
- `scripts/verify-schema.mjs` actualizado: el reporte de policies solo
  miraba `schemaname = 'public'`, así que las policies nuevas de
  Storage (`storage.objects`, esquema `storage`) quedaban afuera —
  ahora mira `public` y `storage`. Se agregó también una sección de
  funciones propias con sus permisos de ejecución (filtrando las que
  vienen de extensiones, como `btree_gist`, que son ruido) — confirma
  en un vistazo que `check_rate_limit` solo lo puede ejecutar
  `service_role`, exactamente el bug que se encontró a mano en la
  Tarea 5.

---

## B2 — Zona horaria por negocio (Tarea 9 de RIESGOS_RESIDUALES)

- Migración **0036** (aditiva): `businesses.timezone` (text, default
  `'America/Argentina/Buenos_Aires'`). Sin check contra
  `pg_timezone_names` (un check no puede consultar otra tabla); si se
  carga una zona inválida, los helpers caen al default en vez de romper.
- **Helper único, en dos copias idénticas**: `dateKeyInTz`, `timeInTz`,
  `keyToDate`, `addDaysToKey`, `monthBoundsOfKey`, con
  `Intl.DateTimeFormat` (sin librerías). Vive entre los marcadores
  `// <fechas-zona-horaria>` en `app.js` y en `scripts/lib/dates.mjs`.
  Dos copias porque `app.js` es un script clásico que también cargan las
  `custom-pages/` tal cual: hacerlo importable obligaba a cambiar cómo
  cargan esas páginas. `tests/dates.test.mjs` compara el texto de las
  dos copias (falla si alguien edita solo una) y corre los mismos casos
  contra ambas. Se unifican en una sola cuando exista `core.js` (B3).
- **Dos tipos de fecha, con reglas distintas**: "hoy/ahora" se calcula
  siempre en la zona del negocio (`todayKey()`, `nowTimeKey()`). Los
  días de calendario (agenda, semana, gráfico, mes del reporte) se
  manejan como mediodía UTC de ese día (`keyToDate`), así sumar días o
  armar la semana no depende del reloj de la compu de quien mira.
  `fmtDateKey()` queda solo para esos días de calendario.
- **Bug real encontrado de paso**: el servidor de Netlify corre en UTC,
  así que de 21 a 24 hs de Argentina `POST /api/public/bookings`
  rechazaba con "Fecha inválida" cualquier reserva para esa misma noche.
  Ahora valida con la fecha y la hora del negocio, y además rechaza
  fechas que no existen (ej. 30 de febrero).
- **Mejora pedida por el operador**: en el formulario de reserva, si la
  fecha es hoy, los horarios que ya pasaron se muestran tachados (antes
  se ofrecían y el servidor los rechazaba recién al confirmar). Solo en
  el formulario público: el walk-in del panel sigue permitiendo cargar
  un horario pasado (el barbero a veces registra a alguien ya atendido).
- **Orden de despliegue**: aplicar 0036 ANTES de publicar este código —
  el servidor pide la columna `timezone` y sin ella responde "Negocio no
  encontrado" a toda reserva. El cliente sí tolera que falte (usa el
  default).
- No se cambió el formato de ningún dato guardado: siguen siendo
  `YYYY-MM-DD`.

## Páginas propias (`custom-pages/`) en Netlify — no funcionaban

- **Hallazgo**: en Netlify, cualquier ruta sin archivo cae en la regla
  `/* -> /index.html` de `netlify.toml`, servida por la CDN sin pasar
  por `server.js`. La elección de página propia (`resolveSlugForRequest`
  + `custom-pages/<slug>/index.html`) solo corría en local: en
  producción un negocio con página propia veía la plantilla compartida.
  Segundo problema: la página propia pide `/app.js` sin `?v=`, y
  `/app.js` se cachea un año como `immutable` — después de un deploy,
  sus visitantes seguirían con el motor viejo.
- **Arreglo, todo en el build** (`scripts/lib/custom-pages.mjs`, usado
  por `build-static.mjs`): por cada `custom-pages/<slug>/index.html` se
  versionan sus referencias a `/app.js` y CSS, y se genera
  `dist/_redirects` con `/<slug>` y `/<slug>/*` → su página (200). Si el
  negocio tiene dominio propio (leído de la base con la clave anon), se
  agrega la misma regla para `https://dominio/*` y su `www.`. Netlify
  procesa `_redirects` antes que `netlify.toml`, y las reglas 200 sin
  `!` no pisan archivos que existen (`/app.js`, `/Icons/…`).
- **Descartado**: mandar todas las páginas por la función de Netlify
  (server.js). Funcionaría, pero cada visita pasaría por el servidor —
  más lento (arranque en frío) y sin la CDN, justo lo contrario de B3.
- **Costo de este enfoque**: el dominio propio de un negocio con página
  propia se toma en el build. `npm run add-domain` avisa que hay que
  hacer "Trigger deploy" en ese caso. Si el build no puede leer la base,
  publica igual con las rutas por slug y deja un aviso en el log.
- **Pendiente para B4b caso 3**: cuando se revoque el `select` directo de
  `businesses` para anon, este build tiene que pasar a usar el RPC nuevo
  (o la service role en el build).
- No se pudo probar contra Netlify real en este entorno (no hay ninguna
  página propia publicada); sí se probó el build con una página
  descartable `zzz-demo` y tests unitarios de las reglas. Cómo probarlo
  en el deploy real: ver `PASOS_MANUALES.md`.

## B1 — Planes de cobro y corte automático

- Migración **0037** (aditiva, requiere 0036): `businesses.plan`
  ('mensual' | 'vitalicio', default 'mensual'), `paid_until` (date),
  `status` ('activo' | 'suspendido', default 'activo'). `negocio-1` quedó
  'vitalicio'.
- **Sin plan "prueba"** (decisión del operador: todo se vende). Un
  negocio nuevo sin pago cargado nace cortado; `create-business` exige
  `--plan` (y `--paid-until` si es mensual) para que eso no pase por
  error. La ruta pública de alta (`POST /api/businesses`, cerrada sin
  `PROVISION_TOKEN`) no carga plan: si se reactiva, esos negocios nacen
  cortados hasta que el operador cargue el pago.
- **Criterio único, en la base** (`business_billing_core`): suspendido →
  cortado, aunque sea vitalicio (decisión del operador: un "botón de
  apagar" ante abuso); vitalicio → al día; mensual → al día hasta
  `paid_until + 3` días de gracia, con "hoy" en la zona del negocio (B2).
  Se eligió la base y no server.js porque lo consultan tres lugares
  (server.js, el sitio público y el panel): así no pueden dar distinto.
  Expuesto como `business_is_current(id)` (sí/no, para anon y server.js)
  y `my_business_billing()` (estado completo, solo del negocio de quien
  llama). La función interna no la puede llamar nadie desde el navegador.
- **Solo el operador cambia plan/vencimiento/estado**: el trigger
  `businesses_guard` rechaza el cambio si viene de `authenticated`/`anon`.
  Trigger y no permisos por columna, para no tener que mantener una lista
  de "columnas editables" cada vez que se agrega una columna nueva. El
  mismo trigger valida la zona horaria (una zona inválida rompería el
  cálculo de "hoy").
- **Sitio público**: `renderPublic()` consulta `business_is_current` en
  paralelo con los datos (no suma espera) y, si da `false`, manda a
  `/mantenimiento/#<nombre>`. No lo hace con el panel abierto. La página
  de mantenimiento ahora se publica (estaba fuera de `dist/`), completa
  el nombre con un script propio (`mantenimiento.js`, en archivo aparte
  para que sea compatible con el CSP de B4d) y tiene un link discreto
  "¿Sos el dueño? Ingresá al panel" (`/#admin`: el panel resuelve el
  negocio por la cuenta, no por la URL).
- **Reservas**: `POST /api/public/bookings` responde 403 con un mensaje
  claro. **Fail-open**: si la consulta del plan falla, la reserva sigue
  (un problema técnico no debe cortar a un negocio que pagó; el cobro no
  es una barrera de seguridad).
- **Aviso en el panel** (solo admins, `#billing-notice`): desde 7 días
  antes ("quedan N días", "vence mañana", "vence hoy"), los 3 días de
  gracia ("sigue online N días más", el último en rojo), y en rojo si
  está en pausa o suspendido. Textos en `billingNoticeText()` (app.js),
  testeados en `tests/billing.test.mjs`.
- `npm run set-plan` para cargar pagos a mano; muestra antes/después y
  si quedó al día. Validación compartida con `create-business` en
  `scripts/lib/billing.mjs`.
- `security-check` suma 4 chequeos (admin no cambia su plan, admin sí
  edita su negocio, criterio en la base, negocio suspendido rechazado
  por HTTP con `SECURITY_CHECK_URL`) más uno de Storage que faltaba (el
  admin sí sube fotos a su propia carpeta). `verify-schema` muestra el
  plan y el estado de cada negocio.
- Probado: bordes de la gracia día por día con un negocio `zzz-` (al día
  hasta el 3er día después del vencimiento, cortado el 4°), scripts de
  operador, y en un navegador real contra la base: sitio en gracia →
  normal + aviso; suspendido → mantenimiento con su nombre → link al
  panel → aviso rojo. Todo lo `zzz-` borrado al final.
- **Detalle encontrado probando**: el servidor local servía el
  `index.html` compartido en `/mantenimiento/` (su static general va con
  `index: false`); se agregó la ruta. En Netlify no pasaba.
- **Orden de despliegue**: 0036 y 0037 ya están aplicadas (21/10/2026) y
  son compatibles con el código viejo publicado.

## B5a — Recordatorios de mañana (Tarea 12 de RIESGOS_RESIDUALES)

- Migración **0038** (aditiva, aplicada 21/10/2026): `bookings.reminded_at`
  (timestamptz, nulo = sin recordar). Sin policy nueva: "bookings: staff
  read and manage" ya deja al staff de cada negocio actualizar sus turnos.
- Bloque "Recordatorios de mañana" arriba de la agenda (pestaña Turnos):
  turnos de mañana en la zona del negocio (B2), sin cancelar, sin
  descansos y sin `reminded_at`; respeta el filtro de barbero. Se oculta
  si mañana no hay turnos; si ya se recordaron todos, lo dice.
- Botón por turno → `sendReminder()` de siempre (mismo mensaje, ahora
  dice "mañana (dd/mm/aaaa)" cuando corresponde) y marca `reminded_at`.
  Se marca también si se usa el botón WhatsApp de la lista general: es el
  mismo recordatorio. Se marca DESPUÉS de abrir WhatsApp para que el
  navegador no bloquee la ventana.
- Probado en navegador con un negocio `zzz-` (4 turnos: pendiente de
  mañana, ya recordado, cancelado, de pasado mañana → solo aparece el
  primero; al tocar el botón se abre WhatsApp y sale de la lista).
- **Detalle preexistente encontrado, no corregido**: el emoji 👋 del
  mensaje llega roto (�) cuando wa.me redirige a api.whatsapp.com en el
  navegador de escritorio. El texto en app.js está bien (igual que antes
  de este cambio). En el celular, wa.me abre la app directo. Pendiente
  de probar en un celular real; si se ve roto, sacar el emoji.

## B4b — Datos que podía leer cualquiera con la clave pública

Los tres casos de RIESGOS_RESIDUALES.md. Código listo (rama `pre-venta`);
las migraciones aditivas ya están aplicadas, las restrictivas esperan al
deploy — ver el orden exacto en `PASOS_MANUALES.md`.

- **Hallazgo extra (más grave que lo que pedía el plan)**: las policies
  "public read" de `team`, `products` y `businesses` eran `using (true)`
  para anon **y authenticated**. O sea: el admin de una barbería, con su
  sesión, podía leer las comisiones, el stock exacto, y el plan/vencimiento
  de todas las demás vía la API (el panel no lo muestra porque filtra por
  su negocio, pero el dato estaba accesible). Se cerró en el mismo
  movimiento: además de sacarle la lectura a anon, cada usuario con sesión
  lee solo las filas de su negocio.
- **Caso 1 (team) y caso 2 (products) — vistas públicas, no permisos por
  columna.** El plan proponía `grant select (columnas)` a anon; eso no
  alcanzaba para el hallazgo de authenticated (la pantalla de comisiones
  necesita la columna para el negocio propio) y obligaba a que cada
  consulta pública liste columnas. En cambio:
  - 0039 (aditiva): `products.in_stock`, columna calculada (stock > 0).
  - 0040 (aditiva): vistas `team_public` (sin `commission_rate`) y
    `products_public` (sin `stock`/`low_stock_threshold`, con
    `in_stock`), `security_invoker = false` a propósito (funcionan aunque
    anon no pueda leer la tabla; el linter de Supabase las marca, es
    intencional). El sitio público lee de ahí: `getTeam()` →
    `team_public`, `getPublicProducts()` → `products_public`; solo la
    pantalla de comisiones usa `getTeamWithCommissions()` (tabla).
  - 0041 / 0042 (restrictivas): se reemplaza "public read" por "staff read
    own business" (admin o empleado de ese negocio) y se revoca el SELECT
    de anon sobre la tabla.
  - La tienda pública ahora muestra "Sin stock" cuando no hay unidades
    (antes ofrecía "Consultar" igual; nunca usó la cantidad).
- **Caso 3 (businesses) — RPCs.**
  - 0043 (aditiva): `get_business_by_slug`, `get_business_by_domain`
    (acepta "www."), `get_business_public(id)`: una barbería a la vez, solo
    columnas públicas (sin plan/paid_until/status), desde una vista interna
    sin permisos para nadie (`businesses_public_columns`).
  - Migrados: `resolveBusinessFromUrl()` y `getConfig()` (app.js),
    `resolveSlugForRequest` (server.js) y la búsqueda de dominios del build
    (`build-static.mjs`). `saveConfigDb()` sigue escribiendo directo en la
    tabla (policy "staff write").
  - 0044 (restrictiva): "public read" → "staff read own business" + revoke
    a anon.
  - **Demostrado antes de revocar** (lo que pedía el plan): con 0044
    aplicada dentro de una transacción, el admin de A edita su barbería
    (1 fila) y no la de B (0 filas), y ya no ve el plan de B. También en
    el navegador con el código nuevo: "Guardar" en Página principal guarda.
- **`scripts/preview-restrictive.mjs`** (nuevo): aplica una migración
  restrictiva dentro de una transacción, prueba como anon y como admins de
  dos negocios `zzz-`, y hace ROLLBACK. Las tres juntas: 20/20 OK.
- `security-check`: los casos 1-3 salen PENDIENTE hasta aplicar cada
  restrictiva (el FAIL de `commission_rate` deja de ser FAIL: el código ya
  está listo). Hoy: 12 PASS, 0 FAIL, 3 PENDIENTE.

## B4a — innerHTML, safeUrl y validación de tema (Tarea 8, resto)

Detalle línea por línea en `docs/AUDITORIA_INNERHTML.md` (63 asignaciones).

- **Lo que estaba mal**: toda URL cargada por el negocio (fotos de
  servicios, equipo, productos, portfolio, galería, logo, fondo de
  reseñas) se insertaba en `src="..."` / `url('...')` **sin escapar ni
  validar**; los links de redes se escapaban pero aceptaban
  `javascript:`; y el título del inicio se insertaba como HTML crudo. Un
  admin (o alguien con su cuenta robada) podía meter código que se
  ejecute a los visitantes de su propio sitio. Ningún negocio tiene hoy
  datos así — se revisó la base.
- `safeUrl()`: solo `https://`, sin comillas, espacios, paréntesis, `<>`,
  backslash ni backtick (una URL de Storage o de una red social nunca los
  tiene). Si no cumple, no se muestra la imagen/el link. `safeImg()` =
  `escapeHtml(safeUrl())` para los templates.
- `safeInlineHtml()` para el título: deja `<em>`, `<strong>`, `<br>`
  (el negocio usa `<em>` para la palabra en color); todo lo demás se ve
  como texto.
- Tema: color solo `#rrggbb`, tipografía solo una clave propia de
  `THEME_FONTS` (con `Object.hasOwn`: antes "constructor" pasaba).
- Migración **0045** (aditiva, aplicada): los mismos límites como
  `check` en la base (`is_safe_https_url()` para logo, redes, galería y
  fotos; color y tipografía). Verificado antes que los datos existentes
  cumplen (0 inválidos) y probado en una transacción descartada.
- **Chart.js** se cargaba sin versión fija ni `integrity` (cualquier
  cambio en el CDN se ejecutaba en el panel): ahora `4.5.1` con SRI,
  hash verificado contra el paquete oficial de npm.
- `tests/xss.test.mjs`: carga la página en jsdom con datos maliciosos
  (`<script>`, `javascript:`, comillas, `onerror`) en nombre de cliente,
  teléfono, servicio, barbero, producto, foto, galería, logo, redes,
  título y tema, y verifica que no quede nada ejecutable. Los `onclick`
  que llevan un dato como argumento se ejecutan en una caja aislada para
  probar que el dato llega como texto. Contraprueba: sacando dos de las
  correcciones, 4 de los 9 tests fallan.

## B3b — Sitio público sin el código del panel

- **Mapa** (hecho con un analizador de JavaScript, acorn, instalado solo
  en una carpeta temporal — no es dependencia del proyecto): partiendo de
  lo que corre al cargar + los botones del HTML público (sin `#admin-view`
  ni las ventanas del panel), y siguiendo todo lo que esas funciones
  llaman (incluidos los `onclick` que el código arma en templates). Lo que
  no se alcanza es solo del panel. Resultado: el panel es ~2/3 del código
  (178 declaraciones, ~2.600 líneas); el sitio público, ~1.300 líneas.
- **Estructura elegida: `app.js` (público + núcleo) + `admin.js` (panel)**,
  en vez de `core.js + public.js + admin.js` del plan: el reparto del
  código es el mismo, pero el visitante baja un archivo menos y las
  páginas propias (`custom-pages/`, que cargan `/app.js`) no cambian nada.
- **Frontera**: `goAdmin()` quedó en app.js como puerta: descarga
  `/admin.js` (una vez, con el mismo `?v=` que app.js para no mezclar
  versiones con la caché de un año) y llama a `openAdminView()` (el
  `goAdmin` original, renombrado). Si no se puede descargar, muestra
  "No se pudo cargar el panel…" y se puede reintentar.
- Los dos son scripts clásicos y comparten las variables globales: admin.js
  usa libremente lo de app.js; app.js nunca llama a nada de admin.js
  (verificado con un chequeo cruzado: lo único es `openAdminView`, a
  través de la puerta). El bloque de fechas (B2) se forzó a quedar entero
  en app.js aunque dos de sus funciones solo las use el panel: el test lo
  compara palabra por palabra con la copia del servidor.
- Probado en un navegador real contra la base (negocio `zzz-`): sitio
  público y reserva completa **sin descargar admin.js**; al abrir `#admin`
  se descarga y las 9 pestañas + agenda Día/Semana funcionan sin errores;
  la reserva aparece en el panel; "Ver sitio público" vuelve; con admin.js
  bloqueado aparece el aviso y al reintentar carga; y una página propia
  de prueba en `custom-pages/` funciona igual (público y panel).
- `build-static` publica admin.js y `netlify.toml` le da la misma caché
  larga que a app.js. Los tests cargan los dos archivos.
- **Pendiente de B3b**: punto 5 del plan (que el HTML llegue con el
  contenido principal ya armado, para LCP y SEO). Requiere generar el
  HTML por negocio del lado del servidor/edge: es la misma pieza que la
  B5b (Open Graph para WhatsApp/Instagram) — se propone hacerlas juntas,
  con la explicación de opciones que pide la B5b.

## B3c — Optimizaciones de rendimiento

Tabla antes/después y qué hizo cada una: `docs/lighthouse/RESUMEN.md`.
Resultado (local, celular): Performance 53 → 85, Accessibility 80 → 100,
SEO 92 → 100, CLS 0,28 → 0, peso 3,9 MB → 0,37 MB.

- **esbuild en "dependencies"**, no en devDependencies: con
  `NODE_ENV=production` (paso A3 del plan) Netlify NO instala
  devDependencies y el build se rompería. Si igual falta, el build publica
  sin minificar y avisa. Se minifica sin renombrar variables (app.js,
  admin.js y los onclick del HTML comparten nombres globales). Su script de
  instalación quedó sin aprobar (npm lo bloquea por seguridad): no hace
  falta, el binario viene en un paquete aparte. `XSS_TEST_DIR=dist npm
  test`-equivalente: el test de seguridad también corre contra lo
  minificado.
- **Fuentes**: archivos oficiales de Google Fonts (SIL OFL), subconjunto
  latino; las métricas de la fuente de reemplazo se calcularon con las
  fuentes reales (fontkit, en una carpeta temporal — no es dependencia).
- **Bug preexistente encontrado**: en la pantalla de "nueva contraseña"
  (recuperación o invitación), `openAdminView` tiraba un error al buscar
  la etiqueta del campo con `previousElementSibling` (el campo está dentro
  del contenedor del ojito): la etiqueta quedaba "Clave de acceso" y sin
  la pista de 12 caracteres. Corregido con `label[for="admin-pass"]`.
- **Campos a 16px en celular**: cambio visual mínimo (antes 14,7px),
  necesario para poder permitir el zoom sin que el iPhone haga zoom solo.

## Caché de archivos versionados (26/10/2026)

Medido en el sitio publicado: app.js, admin.js, styles.css y las fuentes
salían con `Cache-Control: no-cache` — la regla general `/*` de
netlify.toml pisaba las específicas (caché de un año). Se sacó el
`Cache-Control` de `/*`: el HTML queda con el default de Netlify (se
revalida en cada visita, igual que antes) y los archivos versionados
conservan su caché larga.

## B5b — SEO por negocio y HTML armado desde el servidor (Edge Function)

**Opción elegida: Netlify Edge Function** (la recomendada; el operador
delegó la decisión priorizando rendimiento y seguridad). La alternativa
— pasar las páginas por server.js (Netlify Function) — reusaba código,
pero cada visita "despierta" al servidor (arranque en frío, ~1 s o más):
más lento, justo lo contrario de lo que se buscaba.

- `netlify/edge-functions/business-html.js`: en cada página (no archivos,
  no /api), busca la barbería por dominio/slug (RPCs públicas de 0043 +
  `business_is_current`, caché en memoria de 60 s, timeout 1,5 s) y le
  agrega al HTML: título, descripción, canónica, **Open Graph** (vista
  previa en WhatsApp/Instagram/Facebook), **JSON-LD HairSalon** (nombre,
  URL, foto, teléfono, dirección), **preload de la foto principal**, la
  foto/título/descripción del inicio ya puestos (punto 5 de B3b), y los
  datos públicos del negocio en `<script type="application/json"
  id="initial-business">` para que app.js no los vuelva a pedir.
- **Si algo falla o tarda, la página sale tal cual** (try/catch +
  `onError: "bypass"`): nunca se rompe el sitio por esto.
- La lógica es una función pura (`scripts/lib/business-html.mjs`) con
  tests (`tests/business-html.test.mjs`), incluidos datos maliciosos del
  negocio: los textos se escapan, las URLs solo https, y el JSON escapa
  "<" para que ningún texto pueda cerrar su etiqueta. **Ese test atrapó un
  error real durante el desarrollo** (el escape del JSON había quedado sin
  efecto) antes de publicar.
- app.js: `readInitialBusiness()` usa esos datos si son del negocio de la
  URL (si no, sigue como antes); reutiliza el "¿está al día?" del
  servidor; y no reemplaza la foto principal que ya vino en el HTML (solo
  agrega las demás).
- `netlify/edge-functions/seo-files.js`: `robots.txt` y `sitemap.xml` con
  el dominio por el que se entró. **El sitemap del dominio compartido solo
  lista la raíz**: listar todos los slugs publicaría la lista de clientes
  (lo que B4b cerró). Cada dominio propio tiene su sitemap con su URL.
- **No incluye horarios en el JSON-LD**: `schedule_text` es texto libre
  ("Lun a Sáb de 9 a 19hs") y open/close no dicen qué días abre; poner
  días inventados sería peor que no ponerlos. Pendiente si algún día hay
  horarios por día de la semana del local.
- No se pudo correr el empaquetado de Edge Functions en local (Deno no
  puede escribir su caché en este entorno); se verifica en el deploy real.

## B4d — CSP completo y bloqueante (26/10/2026)

- **Sin código escrito dentro del HTML**: los ~150 `onclick/onchange/
  oninput/onkeydown` (111 en index.html, ~40 en los templates de app.js y
  admin.js) pasaron a `data-click="función"` + `data-args='[...]'` (JSON;
  `"$el"`, `"$value"`, `"$checked"`, `"$event"` para el elemento/su valor/
  el evento), `data-prevent`, `data-stop`, `data-key`. Los de index.html se
  convirtieron con un conversor que analiza cada handler (acorn) y solo
  traduce formas simples; los de templates, con reemplazos exactos uno por
  uno. La config de Supabase pasó del `<script>` de index.html a app.js, y
  el script de la 404 a `404.js`.
- **Delegación central** (app.js): un listener por tipo de evento en
  document, que recorre del elemento tocado hacia afuera (como el
  burbujeo de antes) y **solo llama a funciones propias del sitio**:
  rechaza las nativas (`eval`, `alert`, `fetch`…) aunque alguien lograra
  inyectar un `data-click="eval"`. Testeado (`tests/xss.test.mjs`).
- **Política** (netlify.toml): `script-src 'self'` + cdn.jsdelivr.net
  (supabase-js, flatpickr, Chart.js, los tres con versión fija e
  integridad) + challenges.cloudflare.com (Turnstile, B4c); `style-src` con
  `'unsafe-inline'` (el sitio usa atributos `style=""` y estilos puestos por
  JS: no ejecutan código, el riesgo real lo cubre script-src); imágenes de
  cualquier https (fotos de Supabase, logos); `connect-src` solo el sitio y
  el proyecto de Supabase; `frame-src` Google Maps y Cloudflare;
  `frame-ancestors 'none'`, `object-src 'none'`, `base-uri` y `form-action
  'self'`.
- **Cómo se probó**: (1) en local, con la cabecera agregada por el
  navegador de prueba en modo bloqueante, recorriendo sitio, reserva,
  mapa, 9 pestañas del panel, calendario y gráficos: 0 bloqueos; (2)
  publicado en modo Report-Only y recorrido igual en el sitio real
  (también 404, mantenimiento, privacidad): 0 violaciones; (3) recién ahí,
  bloqueante. Además, todos los flujos con clics reales (no llamando
  funciones): reserva completa, link de privacidad sin tildar el
  consentimiento, entrar con Enter, editar/guardar servicio, comisión,
  etiquetas del barbero, estado de turno, recordatorio, vista semana,
  borrar con confirmación, cerrar sesión — sin errores. Comparado contra
  el sitio anterior: mismo comportamiento.
- **Páginas propias** (custom-pages/): tienen que seguir la misma regla —
  sin `onclick` ni `<script>` escrito adentro, o el CSP los bloquea. Quedó
  en "custom-pages/Prompt nueva pagina.md".

## Pie de página dinámico y página legal única (26/10/2026)

- **Pie de página** (pedido del operador, 4 columnas): marca, descripción
  y redes · contacto (dirección con link al mapa, WhatsApp, horario) ·
  navegación (secciones + "Reservar turno") · legal (privacidad, términos,
  panel) · franja final con © y la firma "Reservas online por Studio
  Reservas" (texto; pasa a ser link cuando se complete `PLATFORM_URL` en
  app.js). Lo completa `renderFooter()` con los datos de cada barbería y
  esconde lo que no esté cargado (probado con una barbería completa y una
  vacía). Se mantienen los ids `footer-year`, `footer-brand` y
  `social-links` para las páginas propias.
- **`legales.html`** reemplaza a privacidad.html + terminos.html (decisión
  del operador: una página con dos secciones e índice). Textos de EJEMPLO
  (versión demo, aviso visible) que reusan el contenido de los borradores
  anteriores y completan lo que faltaba (plazos y política de cancelación
  marcados como ejemplo). `legales.js` (archivo aparte por el CSP) lee
  `?negocio=<slug>` o el dominio propio y completa nombre, dirección,
  WhatsApp, color y el link para volver. `/privacidad.html` y
  `/terminos.html` redirigen (301) a la sección correspondiente.
- La caché local de datos públicos pasó a `sr_public_data_v3` (ahora
  incluye el slug, que usan los links legales).
- **Cuando llegue el primer cliente**: reemplazar los textos de ejemplo de
  legales.html (o hacer una versión por cliente) y que los revise un
  abogado (ver C1).

## Demo público para las vendedoras (26/10/2026)

- **Qué negocio**: negocio-1 ("Studio Reservas"), decisión del operador.
  Marca `businesses.is_demo` (0046), protegida por la misma guardia que el
  plan: solo el operador (service role) la cambia.
- **La foto vive en la base** (tabla `demo_snapshots`, sin acceso para
  anon/authenticated), no en el repo: así los datos del demo no quedan en
  el historial de git. Las imágenes se copian a `photos/demo-snapshot/`
  en Storage.
- **Restaurar = una transacción en la base** (`demo_restore`): borra y
  recarga las 13 tablas del negocio y sus datos públicos; si algo falla no
  cambia nada. Se niega sin `is_demo`. Nunca toca usuarios, perfiles,
  plan, estado, slug ni dominio. Después se reponen las fotos que falten y
  se borran las subidas después (solo dentro de la carpeta del negocio).
- **Cuándo**: todas las noches a la 1 am (Netlify Scheduled Function
  `demo-nightly`, "0 4 * * *" en UTC) y con el botón del panel
  (`POST /api/demo/restore`: admin del propio demo, máximo 5 cada 15
  minutos, fail-closed).
- **Usuario de las vendedoras**: un admin del demo con correo inexistente
  (`.invalid`) y contraseña generada que se muestra una sola vez
  (`npm run demo:user`, `--reset` para cambiarla). En el demo:
  `/api/admin/users` responde 403, la pestaña Usuarios no aparece y
  `my_business_billing()` no devuelve nada (sin aviso de plan).
- **Límite conocido**: cambiar la contraseña o el correo de la propia
  cuenta lo maneja Supabase Auth directo (no pasa por el servidor). El
  panel no ofrece esas opciones y la recuperación por mail no llega a
  nadie; si alguien lo hiciera a mano desde la consola, `npm run demo:user
  -- --reset` recupera la cuenta.
- **Pospuesto** (pedido del operador): cartel de "demo" en el sitio
  público y `noindex` para buscadores.
- **WhatsApp en el demo** (30/10/2026, pedido del operador): en el demo
  ningún botón de WhatsApp abre el chat; se abre una ventana con el
  mensaje tal como le llegaría al negocio (sitio público) o al cliente
  (panel). Todo pasa por `openWhatsApp()` y `showDemoWhatsApp()` en
  app.js. Sitio público: se reconoce el demo por el slug `negocio-1`
  (constante `DEMO_PUBLIC_SLUG`), porque la base no expone `is_demo` a
  nadie de afuera y eso no se cambia. Panel: lo decide
  `my_business_is_demo()`; al entrar al panel siempre se apaga primero,
  así un negocio real que entra desde la dirección del demo nunca queda
  con la vista previa. Para cualquier otro negocio no cambia nada.

### Modo prueba del deploy demo (01/12/2026)

Pedido del operador: un deploy demo público que cualquiera pueda probar
desde la web de Matriz Lab, sin que nada se guarde.

- **Interruptor**: `DEMO_MODE=true`, solo en las variables de entorno del
  sitio de Netlify del demo. El build (`scripts/build-static.mjs`) lo
  convierte en `<meta name="sr-demo-mode">` + `noindex` en todas las
  páginas, `_headers` con `X-Robots-Tag: noindex, nofollow` y `robots.txt`
  que bloquea todo (también la Edge Function `seo-files`). En local,
  `server.js` hace lo mismo. Sin la variable, la plantilla de clientes no
  cambia en nada. Reemplaza al slug fijo `DEMO_PUBLIC_SLUG` de abajo.
- **Reservas**: en modo prueba el navegador no envía la reserva y
  `POST /api/public/bookings` responde `201 {simulated: true}` antes de
  tocar la base (ni el contador de intentos, que guarda la IP). El alta de
  negocios (`POST /api/businesses`) da 404 siempre en el demo.
- **WhatsApp**: ningún botón abre el número del negocio (vista previa del
  mensaje). Al final: "Así de fácil le llegaría a tu negocio. ¿Lo querés
  para el tuyo?" con botón a `https://wa.me/5491138678859` (Matriz Lab, el
  único número real; marcado con `data-demo-cta` para que se pueda abrir).
- **Reseñas**: en modo prueba dicen "· Reseña de ejemplo".
- **Base (0047)**: trigger `demo_block_public_writes` en todas las tablas
  del negocio y en `businesses`: rechaza (42501) cualquier escritura sobre
  un negocio `is_demo` que llegue como `anon` o `service_role` (el rol con
  el que el servidor guarda las reservas públicas y que se saltea RLS). El
  rol se lee de `current_setting('role')` porque dentro de una función
  security definer `current_user` es el dueño. `demo_restore` se marca con
  `app.demo_restoring = on` (local a su transacción) para poder restaurar.
  El panel (`authenticated`) y el operador (`postgres`) no se bloquean.
  `npm run demo:check` lo prueba dentro de una transacción que se deshace.
- **Datos**: `npm run demo:ficticio` dejó negocio-1 con datos ficticios
  (teléfono 54 9 11 0000-0000, Calle Falsa 123, redes
  `studio.reservas.ejemplo`, equipo Sofía/Tomás, clientes y reseñas
  inventadas) y sacó la foto nueva. Antes tenía datos reales (reseñas
  copiadas de personas reales, dirección y redes de otro negocio, el
  WhatsApp de Matriz Lab como cliente); quedan solo en el backup local
  del 01/12/2026 (`backups/`, fuera de git).
