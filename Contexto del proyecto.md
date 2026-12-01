# Contexto completo del proyecto — Studio Reservas

Pegá este documento entero al principio de la conversación con cualquier
IA nueva (otra sesión de Claude, otra herramienta) para que entienda de
entrada qué es este proyecto, cómo está armado, qué se hizo y qué reglas
tiene que respetar. Está escrito asumiendo que la IA no tiene memoria de
nada de esto — y que el dueño del proyecto (yo) no es técnico en varios
de estos temas, así que las explicaciones que me des tienen que ser en
términos simples cuando toquen esos temas.

---

## 1. Qué es este proyecto

**Studio Reservas**: un sistema de turnos online para barberías/peluquerías
— sitio público donde el cliente reserva un turno, más un panel de
administración completo (turnos, servicios, equipo, ventas, stock,
clientes, usuarios).

Empezó como un sistema de un solo negocio. Se transformó en una
**plataforma multi-tenant**: una sola base de datos y un solo despliegue
sirven a **~50 barberías distintas**, cada una con sus propios datos,
completamente aislados entre sí.

## 2. Stack técnico

- **Frontend**: HTML/CSS/JS planos — sin framework, sin build step.
  `index.html` + `app.js` (sitio público + núcleo) + `admin.js` (panel,
  se descarga recién al abrir `#admin`, B3b) + `styles.css`.
- **Backend**: Node/Express (`server.js`) — rutas de administración de
  usuarios, alta de negocios, login con freno de fuerza bruta.
- **Base de datos**: Supabase (Postgres + Auth). Todas las tablas usan
  Row Level Security (RLS) para el aislamiento entre negocios.
- **Migraciones**: `supabase/migrations/*.sql`, numeradas en orden,
  aplicadas con `node scripts/run-sql.mjs <archivo>` o
  `npm run db:migrate:all` para correr todas de punta a punta.
- **Sin tests automatizados formales** — la verificación de cada cambio
  se hace con scripts descartables de Node contra la base real (ver
  sección 8).

## 3. El modelo multi-tenant

- Tabla `businesses`: una fila por negocio (nombre, slug, dominio propio
  opcional, WhatsApp, horarios, tema visual, etc.).
- Todas las demás tablas (`bookings`, `services`, `team`, `products`,
  etc.) tienen una columna `business_id` — cada negocio solo ve y toca
  sus propias filas, garantizado por políticas RLS, no solo por la
  pantalla.
- El negocio original quedó como `slug = 'negocio-1'` ("Studio
  Reservas"). **Desde el 26/10/2026 es el DEMO PÚBLICO** que muestran las
  vendedoras (`businesses.is_demo = true`, migración 0046): datos
  ficticios, se vuelve solo a su "foto" todas las noches a la 1 am y con
  el botón "Restaurar demo" del panel. Reglas:
  - **Las pruebas NUNCA usan negocio-1**: siempre negocios descartables
    con prefijo `zzz-`, borrados al final.
  - Solo dos comandos lo modifican a propósito: `npm run demo:snapshot`
    (guarda el estado actual como la foto a restaurar) y
    `npm run demo:restore` (vuelve a la foto). Cualquier otro script que
    cambie datos de un negocio tiene que negarse si `is_demo = true`
    (ya lo hacen `set-plan` y `add-domain`).
  - La restauración la hace la base en una sola transacción y se niega
    si el negocio no tiene la marca: nunca puede borrar un negocio real.
  - Usuarios: nunca se tocan al restaurar. El de las vendedoras se crea
    con `npm run demo:user` (ver docs/PASOS_MANUALES.md).
- **Alta de negocio nuevo**: existe un formulario de autoregistro
  (`POST /api/businesses`) que crea el negocio + la cuenta + el
  administrador en un solo paso. **Está escondido a propósito** (el botón
  "Crear un negocio nuevo" tiene `display:none` en `index.html`) — el
  operador prefiere dar de alta los negocios a mano por ahora. El
  mecanismo entero sigue funcionando, solo falta sacarle ese estilo al
  botón para reactivarlo.
- **Resolución del negocio**: por slug en la URL (`/negocio-1`) o por
  dominio propio ya conectado (`businesses.custom_domain`), tanto del
  lado del servidor (`server.js`) como del cliente (`resolveBusinessFromUrl`
  en `app.js`).

## 4. El modelo de personalización — REGLA CENTRAL, no romper nunca

**Un solo motor compartido, con una piel visual intercambiable por
negocio.**

- `app.js` (toda la lógica: turnos, servicios, panel admin, conexión a
  la base) **nunca se copia ni se edita por negocio** — siempre se
  referencia igual, desde `/app.js`.
- Lo único que cambia de un negocio a otro es el HTML/CSS visual del
  sitio público.
- Existe un motor de tema automático (3 campos en `businesses`:
  `theme_color`, `theme_font`, `logo_url`, aplicados en tiempo real por
  `applyBusinessTheme()` en `app.js`) — funciona, pero el operador
  **decidió no construirle una pantalla en el panel**, porque espera que
  la mayoría de los clientes quieran un diseño 100% personalizado, no un
  simple cambio de color. Se maneja a mano (pidiéndoselo a una IA o
  editando la base directo) cuando hace falta.
- **Para un negocio con diseño 100% personalizado**: se arma una carpeta
  `custom-pages/<slug-del-negocio>/` con su propio `index.html` +
  `styles.css`, sirviéndose en vez de la plantilla compartida (ver
  `server.js`, la función `resolveSlugForRequest` + el chequeo de
  `custom-pages/<slug>/index.html`). El archivo
  **`custom-pages/Prompt nueva pagina.md`** tiene la lista completa y
  verificada de qué se puede tocar y qué no (los ~35 "casilleros" — ids
  específicos que `app.js` busca por nombre para meter contenido) —
  **usalo siempre como referencia antes de armar una página nueva.**

## 5. Seguridad — qué se hizo, qué falta a propósito

Se hizo una auditoría completa enfocada en "cómo podría alguien entrar a
una cuenta que no es suya" (más allá del aislamiento entre negocios, que
ya estaba cubierto aparte). Encontró y corrigió:

- Cuenta admin de prueba (`admin@example.com`, con email que no existe)
  reemplazada por la cuenta real del operador.
- Dos agujeros de robo de sesión vía inyección de código (uno desde una
  reserva pública sin login, otro desde un empleado sin ser admin) —
  ambos cerrados escapando el HTML correctamente.
- Login sin freno a fuerza bruta — ahora pasa por `POST /api/login` con
  límite de 5 intentos fallidos cada 15 minutos, por cuenta y por IP.
- Reservas públicas sin límite de duración (alguien podía bloquear la
  agenda de un profesional por meses con un solo pedido) — ahora tienen
  techo de 5 a 480 minutos y no pueden crear un "descanso" sin ser staff.
- Contraseña mínima subida de 8 a 12 caracteres en todos lados.
- Un admin ya no puede quedarse el negocio sin ningún administrador — el
  sistema bloquea borrar/degradar al último admin que queda (chequea la
  cantidad real de admins, no si es "uno mismo").
- La vista pública de disponibilidad de turnos (`bookings_availability`)
  dejaba leer la agenda de cualquier negocio sin filtro real — ahora pasa
  por una función (`get_bookings_availability`) que exige el negocio como
  parámetro obligatorio.
- Script de Supabase cargado desde CDN con versión fija + verificación de
  integridad (antes era una versión flotante sin chequeo).

**✅ Resuelto el 26/10/2026 (B4d)** — antes decía: **Deliberadamente pendiente:** reactivar el header CSP
(Content-Security-Policy) — el sitio usa `onclick="..."` pegado directo
en cientos de botones en vez de un solo punto central, así que activar el
CSP a lo bruto rompería el panel entero. Hacerlo bien requiere revisar
esos botones primero — es una tarea aparte, no urgente porque los agujeros
concretos ya se cerraron, pero conviene hacerla en algún momento como capa
extra de seguridad para el futuro.

## 6. Trabajo de diseño responsive hecho (sección por sección, sitio
público y panel admin)

- **Sitio público**: menú hamburguesa (aparece por debajo de los 980px),
  el menú entra deslizando desde la izquierda con animación suave y fondo
  oscuro clickeable para cerrar, resaltado en dorado de la sección visible
  al scrollear (mismo criterio que otros elementos "activos" del sitio),
  scroll suave al hacer clic en un link (con margen para no quedar tapado
  bajo la barra fija). Servicios/Equipo/Tienda pasan a carrusel horizontal
  con scroll-snap por debajo de los 640px.
- **Panel admin**: la barra lateral izquierda pasa a ser un cajón
  deslizante con hamburguesa arriba de todo (mismo patrón que el público),
  por debajo de los 860px. Los 9 íconos de las pestañas ahora son imágenes
  propias (carpeta `Icons/`) en vez de emojis.
- **Checkbox rediseñado**: círculo con anillo degradé dorado (mismo
  degradé que ya usaba el spinner de carga), el centro oscuro se encoge
  al tildar y aparece un tilde — aplica a los únicos 2 checkboxes reales
  del sitio (walk-in atendido, servicio es combo).
- **Selector de estado de turnos**: pasó de una fila de 4 íconos a una
  grilla 2x2, centrada sobre el ícono original.

## 7. Bugs reales encontrados y corregidos hoy (no relacionados a diseño)

- La tabla de comisiones siempre mostraba 40% sin importar lo guardado
  (buscaba `commissionRate` en vez de `commission_rate` — la función que
  trae los datos no convierte mayúsculas/guiones bajos).
- Fechas mostradas en formato Año/Mes/Día en vez de Día/Mes/Año en todo
  el panel (turnos, ausencias, ventas, asistencia, stock, clientes) —
  ahora pasan por una función `fmtDate()` centralizada.
- "Agendar con [nombre]" desde la ficha de un barbero mostraba TODOS los
  servicios, no solo los que ese barbero realmente hace — el paso 1 del
  formulario de reserva ahora filtra por `team.service_ids` cuando ya hay
  un profesional preseleccionado.
- El token guardado para hablar con el servidor no se renovaba solo
  cuando Supabase actualizaba la sesión en segundo plano — con la sesión
  abierta un rato largo, empezaba a fallar con "Token inválido". Ahora se
  mantiene sincronizado automáticamente.
- `scripts/migrate-all.mjs` dejó de poder correr de punta a punta en una
  base nueva (una migración vieja asumía que existía una tabla que otra
  migración posterior borra) — corregido con un chequeo `to_regclass`.

## 8. Disciplina de verificación — importante, seguir siempre

- **La base de datos es real, no de prueba.** El negocio `negocio-1` es
  el demo público: desde el 01/12/2026 tiene solo datos ficticios
  (`npm run demo:ficticio`) y la base rechaza escrituras de visitantes
  (migración 0047, `npm run demo:check`). Igual no se usa para pruebas.
- Cualquier prueba nueva se hace con negocios/usuarios descartables con
  prefijo `zzz-`/`ZZZ`, siempre limpiados al final (confirmado con una
  relectura).
- Si hace falta tocar una fila REAL para probar algo, hay que **leer y
  guardar el valor original antes de escribir**, y restaurarlo apenas
  termine la prueba — esto ya se pasó por alto un par de veces en este
  proyecto y siempre generó trabajo extra para recuperar el valor
  original.
- Verificaciones típicas: `node --check app.js && node --check server.js`
  (sintaxis), scripts sueltos de Node con `@supabase/supabase-js` contra
  la base real, y a veces jsdom para simular el navegador (cargando
  `index.html` + `app.js` con `window.eval`, exponiendo a mano las
  funciones/variables que hagan falta, ya que las declaradas con
  `const`/`let` no quedan disponibles en `window` automáticamente — solo
  las `function` sí).

## 9. Pendientes reales para el lanzamiento

1. **Desplegar la app** — ✅ ya está en Netlify (deploy automático al
   pushear a `main`), sirviendo `dist/` (armado por
   `scripts/build-static.mjs`) + `server.js` como función serverless.
2. **Conectar dominios propios** por cliente — manual, uno por uno (ver
   `npm run add-domain` y `docs/PASOS_MANUALES.md`).
3. **Elegir el plan pago de Supabase** cuando el uso real lo justifique
   (el gratis alcanza para pilotos chicos, no para las 50 barberías
   activas a la vez) — ver `docs/PASOS_MANUALES.md`.
4. **CSP** — deferred a propósito, ver sección 5.
5. Planes y corte automático (B1, oct. 2026) — cada negocio tiene
   `plan` ('mensual' o 'vitalicio'), `paid_until` y `status`. Si no está
   al día (mensual vencido hace más de 3 días, o suspendido a mano), su
   sitio muestra `mantenimiento/` y no recibe reservas; el panel sigue
   accesible con un aviso. El operador carga los pagos con
   `npm run set-plan`. Ya no hace falta repuntar ningún dominio a mano.
   Detalle en `docs/DECISIONES.md`, sección B1.
6. **Hardening pre-lanzamiento (sep. 2026)** — ronda completa de
   seguridad orientada a "que ningún negocio pueda ver ni tocar datos
   de otro" (más allá del aislamiento de base que ya existía): Storage
   aislado por negocio, rate limiting real en Postgres (el anterior en
   memoria no servía en Netlify serverless), reservas públicas
   validadas del lado del servidor (precio/duración ya no los decide el
   navegador), alta de negocios protegida con token, origen permitido
   con soporte de dominios propios. Detalle completo, con el porqué de
   cada decisión, en `docs/DECISIONES.md`; lo que quedó pendiente a
   propósito en `docs/RIESGOS_RESIDUALES.md`; los pasos manuales
   (algunos ya hechos, otros esperando) en `docs/PASOS_MANUALES.md`.

## 10. Sobre mí (el dueño del proyecto)

No soy técnico en DNS, hosting, ni conceptos de arquitectura multi-tenant
— explicame esas cosas con analogías simples, no con jerga. Sí entiendo
perfectamente el negocio y tomo decisiones de producto rápido — no hace
falta simplificar esa parte.
