# Disponibilidad de Turnos por Peluquero + Duración — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** El sistema de turnos calcula disponibilidad real por peluquero,
usando la duración de cada servicio — no solo "esa hora ya tiene algo", sino
"ese peluquero está libre en ese rango de tiempo". Cubre el wizard público,
el walk-in del admin, la ficha de barbero (ligada a Usuarios + qué servicios
da), y un constraint en la base que blinda contra dos personas reservando el
mismo hueco a la vez.

**Architecture:** Una función compartida `getAvailableSlots(date, professional,
durationMinutes, qualifiedProfessionals)` en `app.js` es la única fuente de
verdad de disponibilidad — la usan tanto `renderTimeGrid()` (wizard público)
como `renderWalkinTimeOptions()` (admin). El backstop real contra condiciones
de carrera vive en Postgres: un `EXCLUDE` constraint (extensión `btree_gist`)
sobre `(professional, rango de tiempo)` que la app nunca podría replicar de
forma 100% segura solo del lado del cliente.

**Tech Stack:** Postgres/Supabase (SQL migrations vía `scripts/run-sql.mjs`,
ya existente), vanilla JS en `app.js` (sin frameworks, patrón ya establecido
en el proyecto), fetch a `/api/admin/users` (ya existente) para la lista de
Usuarios elegibles como barbero.

**Spec:** `docs/superpowers/specs/2026-08-31-turnos-disponibilidad.md` — este
plan implementa las 8 decisiones de ese doc, en el orden 1→8.

## Global Constraints

- Nunca tocar `server.js` salvo que un paso lo diga explícitamente (ninguno
  de esta versión del plan lo requiere — todo lo nuevo se resuelve con
  columnas que ya son legibles/escribibles por las políticas RLS
  existentes de `bookings`/`team`).
- Todo archivo `.sql` nuevo debe ser idempotente (`add column if not exists`,
  `create extension if not exists`, `drop constraint if exists` antes de
  `add constraint`) — mismo criterio que las migraciones 0001-0010.
- Nunca borrar ni renombrar un `id` de HTML existente — `app.js` ya depende
  de decenas de ellos vía `getElementById`.
- `duration` en `bookings` es una FOTO (igual que `service_title`/`price`,
  ver comentario en `0003_services_and_bookings.sql`): se copia al crear el
  turno, no se recalcula si el servicio cambia después.
- Los horarios ocupados se muestran deshabilitados/grises, nunca se ocultan
  de la grilla (spec, punto 4).

---

### Task 1: Migración — `duration` en bookings, `service_ids` en team, constraint anti-solape

**Files:**
- Create: `supabase/migrations/0011_availability.sql`
- Test: ejecutar contra la base real con `scripts/run-sql.mjs` (ya existe)

**Interfaces:**
- Produces: columna `public.bookings.duration integer not null default 30`;
  columna `public.team.service_ids uuid[] not null default '{}'`;
  constraint `public.bookings_no_overlap` (EXCLUDE, activo solo para filas
  con `status <> 'cancelado'` y `professional is not null`). Los pasos
  siguientes de este plan asumen que estas tres cosas existen.

- [ ] **Step 1: Escribir la migración**

Crear `supabase/migrations/0011_availability.sql`:

```sql
-- supabase/migrations/0011_availability.sql
--
-- Disponibilidad real de turnos por peluquero + duración del servicio.
-- Ver docs/superpowers/specs/2026-08-31-turnos-disponibilidad.md.
--
-- duration en bookings: FOTO tomada al reservar (mismo criterio que
-- service_title/price en 0003_services_and_bookings.sql) — si el servicio
-- cambia de duración después, los turnos ya cargados no se recalculan.
--
-- service_ids en team: qué servicios da cada barbero. Array simple (no
-- tabla intermedia) — consistente con el resto del proyecto, sin
-- integridad referencial por elemento (aceptado a propósito).
--
-- bookings_no_overlap: constraint real en la base, no solo del lado del
-- cliente. Sin esto, dos personas confirmando casi al mismo tiempo podrían
-- terminar las dos con el mismo peluquero en el mismo horario. btree_gist
-- permite mezclar la igualdad de "professional" con el solapamiento de
-- rango de tiempo en un mismo índice GiST.

create extension if not exists btree_gist;

alter table public.bookings
  add column if not exists duration integer not null default 30;

alter table public.team
  add column if not exists service_ids uuid[] not null default '{}';

alter table public.bookings
  drop constraint if exists bookings_no_overlap;

alter table public.bookings
  add constraint bookings_no_overlap
  exclude using gist (
    professional with =,
    tsrange(
      (date + time::time),
      (date + time::time) + (duration * interval '1 minute')
    ) with &&
  )
  where (status <> 'cancelado' and professional is not null);
```

- [ ] **Step 2: Aplicar la migración**

Run: `node scripts/run-sql.mjs supabase/migrations/0011_availability.sql`
Expected: `Applied supabase/migrations/0011_availability.sql` — si falla con
un error de exclusión violada, significa que ya hay turnos reales
solapados en la base; hay que resolverlos a mano (cambiar hora o cancelar
uno) antes de reintentar.

- [ ] **Step 3: Verificar que quedó bien**

Run: `node scripts/verify-schema.mjs`
Expected: `bookings` lista la columna `duration` (integer, not null,
default 30); `team` lista `service_ids` (ARRAY); la sección de
constraints/índices de `bookings` menciona `bookings_no_overlap`.

- [ ] **Step 4: Probar que el constraint realmente rechaza solapamientos**

Run (script de un solo uso, no se guarda en el repo):

```bash
node --input-type=module -e "
import 'dotenv/config';
import pg from 'pg';
const client = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await client.connect();
const a = await client.query(\`insert into public.bookings (service_title, price, date, time, duration, professional, client_name, status) values ('Test A', 100, '2099-01-01', '10:00', 60, 'ZZZ-Test', 'Cliente A', 'confirmado') returning id\`);
console.log('primer insert OK, id:', a.rows[0].id);
try {
  await client.query(\`insert into public.bookings (service_title, price, date, time, duration, professional, client_name, status) values ('Test B', 100, '2099-01-01', '10:15', 30, 'ZZZ-Test', 'Cliente B', 'confirmado')\`);
  console.log('ERROR: el segundo insert debería haber fallado y no falló');
} catch (e) {
  console.log('segundo insert rechazado como se esperaba:', e.code, e.message);
}
await client.query(\`delete from public.bookings where professional = 'ZZZ-Test'\`);
await client.end();
"
```

Expected: el primer insert (10:00–11:00) entra bien; el segundo
(10:15–10:45, se solapa) se rechaza con `e.code === '23P01'`. El script
borra los dos registros de prueba al final — no debe quedar nada con
`professional = 'ZZZ-Test'` en la base.

- [ ] **Step 5: Commit**

No hay repo git en este proyecto (mismo caso que el Plan 1 de Supabase) —
"commit" acá significa: el archivo está guardado, la migración se aplicó
contra la base real y el Step 4 la validó.

---

### Task 2: `getAvailableSlots()` — función compartida de disponibilidad

**Files:**
- Modify: `app.js` — agregar cerca de `generateAgendaSlots()` (línea ~966)

**Interfaces:**
- Consumes: `getConfig()` (ya existe, devuelve `{openHour, closeHour, ...}`),
  `getBookings()` (ya existe, devuelve bookings con `.date`, `.time`,
  `.professional`, `.status`, y ahora también `.duration` una vez mapeado —
  ver Step 1), `getProfessionalNames()` (ya existe).
- Produces: `async function getAvailableSlots(date, professionalFilter,
  durationMinutes, qualifiedProfessionals)` → `Promise<Array<{ time: string,
  available: boolean, freeProfessionals: string[] }>>`. Tasks 3 y 4 renderizan
  la grilla/select a partir de este array — mismo shape para los dos.

- [ ] **Step 1: Sumar `duration` a `mapBooking`**

En `app.js`, la función `mapBooking` (línea ~108) hoy es:

```js
const mapBooking = (r) => ({
  id: r.id, serviceId: r.service_id, serviceTitle: r.service_title, category: r.category,
  price: r.price, date: r.date, time: r.time, professional: r.professional,
  clientName: r.client_name, clientPhone: r.client_phone, status: r.status,
  createdAt: new Date(r.created_at).getTime(),
});
```

Agregarle `duration: r.duration,` (columna nueva de la migración, mismo
nombre en ambos casings, no hace falta mapeo especial):

```js
const mapBooking = (r) => ({
  id: r.id, serviceId: r.service_id, serviceTitle: r.service_title, category: r.category,
  price: r.price, date: r.date, time: r.time, duration: r.duration, professional: r.professional,
  clientName: r.client_name, clientPhone: r.client_phone, status: r.status,
  createdAt: new Date(r.created_at).getTime(),
});
```

- [ ] **Step 2: Escribir `getAvailableSlots()`**

Agregar esta función nueva justo después de `generateAgendaSlots()` (la
función que genera la lista de horarios cada 30 min entre apertura y
cierre, hoy usada por `renderWalkinTimeOptions()`):

```js
// Disponibilidad real por peluquero: para cada franja candidata de 30 min
// dentro del horario de atención, calcula si el turno completo (inicio +
// duración del servicio elegido) entra sin solaparse con turnos ya
// cargados de cada peluquero. professionalFilter puede ser un nombre
// puntual, o "Cualquiera disponible"/null para considerar a todos los
// qualifiedProfessionals (los que dan ese servicio, ver team.service_ids).
async function getAvailableSlots(date, professionalFilter, durationMinutes, qualifiedProfessionals) {
  const cfg = await getConfig();
  const [oh, om] = (cfg.openHour || "09:00").split(":").map(Number);
  const [ch, cm] = (cfg.closeHour || "19:00").split(":").map(Number);
  const openMin = oh * 60 + om,
    closeMin = ch * 60 + cm;

  const dayBookings = (await getBookings()).filter(
    (b) => b.date === date && b.status !== "cancelado",
  );

  const candidates =
    professionalFilter && professionalFilter !== "Cualquiera disponible"
      ? [professionalFilter]
      : qualifiedProfessionals;

  const toMinutes = (t) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };

  const slots = [];
  for (let cur = openMin; cur < closeMin; cur += 30) {
    const start = cur,
      end = cur + durationMinutes;
    const fitsBeforeClose = end <= closeMin;
    const freeProfessionals = fitsBeforeClose
      ? candidates.filter((prof) => {
          const profBookings = dayBookings.filter((b) => b.professional === prof);
          return !profBookings.some((b) => {
            const bStart = toMinutes(b.time);
            const bEnd = bStart + (Number(b.duration) || 30);
            return start < bEnd && end > bStart;
          });
        })
      : [];
    const time = `${String(Math.floor(cur / 60)).padStart(2, "0")}:${String(cur % 60).padStart(2, "0")}`;
    slots.push({ time, available: freeProfessionals.length > 0, freeProfessionals });
  }
  return slots;
}
```

- [ ] **Step 3: Verificar sintaxis**

Run: `node -c app.js`
Expected: sin salida (sale limpio).

- [ ] **Step 4: Probar la función con datos simulados (sin tocar la base real)**

```bash
node --input-type=module -e "
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
const dom = new JSDOM(readFileSync('index.html', 'utf8'), { url: 'http://localhost:3000/', runScripts: 'outside-only', resources: 'usable' });
const { window } = dom;
window.supabase = { createClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { open_hour: '09:00', close_hour: '19:00' }, error: null }) }), order: async () => ({ data: [
  { id: '1', date: '2026-09-01', time: '10:00', duration: 60, professional: 'Ana', status: 'confirmado' },
], error: null }) }) }) };
window.SUPABASE_CONFIG = { url: 'x', key: 'y' };
window.eval(readFileSync('app.js', 'utf8'));
(async () => {
  const slots = await window.getAvailableSlots('2026-09-01', 'Ana', 30, ['Ana']);
  const at1000 = slots.find(s => s.time === '10:00');
  const at1030 = slots.find(s => s.time === '10:30');
  const at1100 = slots.find(s => s.time === '11:00');
  console.log('10:00 available (debe ser false, Ana ocupada 10:00-11:00):', at1000.available);
  console.log('10:30 available (debe ser false, cae dentro del turno de Ana):', at1030.available);
  console.log('11:00 available (debe ser true, Ana ya terminó):', at1100.available);
})();
"
```

Expected: `10:00 available: false`, `10:30 available: false`,
`11:00 available: true` — confirma que el algoritmo respeta la duración
(un turno de 60 min bloquea también la franja de las 10:30, no solo la de
las 10:00, que era exactamente el bug original).

- [ ] **Step 5: Commit**

Archivo modificado: `app.js`. Guardado y verificado con los Steps 3-4.

---

### Task 3: Wizard público — grilla de horarios con disponibilidad real

**Files:**
- Modify: `app.js` — `renderStep2()` (línea ~452), `renderTimeGrid()`
  (línea ~471), `pickTime()`/`checkStep2Complete()` si hace falta,
  `renderStep3()` (línea ~513), `confirmBooking()` (línea ~523)
- Modify: `styles.css` — estado deshabilitado de `.time-chip`

**Interfaces:**
- Consumes: `getAvailableSlots()` (Task 2), `getTeam()` (para leer
  `service_ids` de cada barbero y armar `qualifiedProfessionals`).
- Produces: `bookingDraft.duration`, `bookingDraft.professional` resuelto a
  un nombre real (nunca literal "Cualquiera disponible") antes de insertar.

- [ ] **Step 1: Filtrar profesionales por servicio y calcular disponibilidad en `renderStep2`**

Reemplazar `renderStep2()` completo:

```js
async function renderStep2() {
  const date = document.getElementById("pick-date"),
    today = new Date().toISOString().slice(0, 10);
  if (!date.value) {
    date.value = today;
    date.min = today;
  }
  const service = (await getServices()).find((s) => s.id === bookingDraft.serviceId);
  bookingDraft.duration = service?.duration || 30;
  const team = await getTeam();
  bookingDraft.qualifiedProfessionals = team
    .filter((t) => !t.service_ids?.length || t.service_ids.includes(bookingDraft.serviceId))
    .map((t) => t.name);
  const p = ["Cualquiera disponible", ...bookingDraft.qualifiedProfessionals],
    sel = document.getElementById("pick-professional");
  sel.innerHTML = p.map((x) => `<option>${escapeHtml(x)}</option>`).join("");
  const preselected =
    bookingDraft.preselectProfessional && p.includes(bookingDraft.preselectProfessional)
      ? bookingDraft.preselectProfessional
      : p[0];
  sel.value = preselected;
  bookingDraft.professional = preselected;
  renderTimeGrid();
  checkStep2Complete();
}
```

Nota: `!t.service_ids?.length` (barbero sin servicios marcados) lo deja
calificado para TODO — así un equipo que todavía no cargó qué servicios da
cada uno sigue funcionando igual que antes, sin bloquear el wizard.

- [ ] **Step 2: Reescribir `renderTimeGrid()` con `getAvailableSlots()`**

```js
async function renderTimeGrid() {
  const dateVal = document.getElementById("pick-date").value;
  const slots = await getAvailableSlots(
    dateVal,
    bookingDraft.professional,
    bookingDraft.duration || 30,
    bookingDraft.qualifiedProfessionals || (await getProfessionalNames()),
  );
  document.getElementById("time-grid").innerHTML = slots
    .map(
      (s) =>
        `<div class="time-chip ${bookingDraft.time === s.time ? "selected" : ""} ${s.available ? "" : "disabled"}" onclick="${s.available ? `pickTime('${s.time}')` : ""}">${s.time}</div>`,
    )
    .join("");
}
```

Esto reemplaza el `taken`/`.hidden` de antes: ahora la franja no
disponible queda en el DOM con clase `.disabled` (gris, sin `onclick`) en
vez de desaparecer — punto 4 del spec.

- [ ] **Step 3: Estado gris en CSS**

En `styles.css`, buscar la regla `.time-chip` (agregada durante el rediseño
del wizard, junto a `.time-chip.selected`) y agregar justo después:

```css
.time-chip.disabled {
  opacity: 0.35;
  cursor: not-allowed;
  text-decoration: line-through;
}
```

- [ ] **Step 4: Guardar el `duration` real y resolver "Cualquiera disponible" al confirmar**

Reemplazar `renderStep3()`:

```js
async function renderStep3() {
  const s = (await getServices()).find((x) => x.id === bookingDraft.serviceId) || {};
  Object.assign(bookingDraft, {
    serviceTitle: s.title,
    price: s.price,
    category: s.category,
    duration: s.duration,
  });
  document.getElementById("booking-summary").innerHTML =
    `<div><b>Servicio:</b> ${escapeHtml(s.title)}</div><div><b>Fecha:</b> ${bookingDraft.date} &nbsp; <b>Hora:</b> ${bookingDraft.time}</div><div><b>Profesional:</b> ${escapeHtml(bookingDraft.professional)}</div><div><b>Precio:</b> $${Number(s.price || 0).toLocaleString("es-AR")}</div>`;
}
```

Y en `confirmBooking()`, antes de armar el insert, resolver el profesional
real si quedó en "Cualquiera disponible" (puede pasar si el cliente nunca
tocó el `<select>`):

```js
async function confirmBooking() {
  const name = document.getElementById("client-name").value.trim(),
    phone = document.getElementById("client-phone").value.trim();
  if (!name || !phone) {
    toast("Completá tu nombre y teléfono");
    return;
  }
  let professional = bookingDraft.professional;
  if (!professional || professional === "Cualquiera disponible") {
    const slots = await getAvailableSlots(
      bookingDraft.date,
      null,
      bookingDraft.duration || 30,
      bookingDraft.qualifiedProfessionals || (await getProfessionalNames()),
    );
    const slot = slots.find((s) => s.time === bookingDraft.time);
    const free = slot?.freeProfessionals || [];
    if (!free.length) {
      toast("Ese horario se acaba de ocupar, elegí otro");
      renderTimeGrid();
      return;
    }
    professional = free[Math.floor(Math.random() * free.length)];
  }
  const b = await sbInsert("bookings", {
    service_id: bookingDraft.serviceId,
    service_title: bookingDraft.serviceTitle,
    category: bookingDraft.category,
    price: bookingDraft.price,
    duration: bookingDraft.duration || 30,
    date: bookingDraft.date,
    time: bookingDraft.time,
    professional,
    client_name: name,
    client_phone: phone,
    status: "pendiente",
  }, false);
  if (!b) {
    toast("Ese horario se acaba de ocupar, elegí otro");
    renderTimeGrid();
    return;
  }
  const msg = `Hola! Quiero confirmar mi turno%0A%0A*Servicio:* ${bookingDraft.serviceTitle}%0A*Fecha:* ${bookingDraft.date}%0A*Hora:* ${bookingDraft.time}%0A*Nombre:* ${name}`;
  window.open(`https://wa.me/${(await getConfig()).whatsapp}?text=${msg}`, "_blank");
  ["step-1", "step-2", "step-3"].forEach((x) =>
    document.getElementById(x).classList.add("hidden"),
  );
  document.getElementById("step-success").classList.remove("hidden");
}
```

El `if (!b)` ya existía (viene de `sbInsert` devolviendo `null` en
cualquier error, incluida la violación del constraint `23P01` de la
Task 1) — el único cambio ahí es el mensaje, que ahora es específico de
horario en vez del genérico "No se pudo guardar" (ese genérico lo sigue
mostrando `sbInsert` como toast previo, se pisa con este más específico
inmediatamente después, quedando el último en pantalla).

- [ ] **Step 5: Verificar sintaxis y correr el smoke test**

Run: `node -c app.js`
Expected: sin salida.

Run: el smoke test existente contra la base real (login admin, recorrido
de pestañas) — confirmar `errors: none` en todas, y probar manualmente el
wizard completo (elegir servicio → ver que las 10:00-10:30 de un turno de
60 min de prueba aparecen grises → elegir otro horario → confirmar).

- [ ] **Step 6: Commit**

Archivos modificados: `app.js`, `styles.css`.

---

### Task 4: Walk-in del admin — misma validación

**Files:**
- Modify: `app.js` — `openWalkinForm()` (línea ~1094),
  `renderWalkinTimeOptions()` (línea ~1111), `saveWalkin()` (línea ~1130),
  agregar `onchange` a los selects de servicio/peluquero/fecha en
  `index.html` si no lo tienen

**Interfaces:**
- Consumes: `getAvailableSlots()` (Task 2).

- [ ] **Step 1: Revisar los `onchange` del formulario de walk-in**

Abrir `index.html`, sección `<!-- MODAL WALK-IN -->` (`id="walkin-overlay"`).
Confirmar que `#walkin-service`, `#walkin-professional` y `#walkin-date`
disparan `renderWalkinTimeOptions()` al cambiar (si `#walkin-date` ya tiene
`onchange="renderWalkinTimeOptions()"`, agregar el mismo `onchange` a
`#walkin-service` y `#walkin-professional` si no lo tienen — hoy la hora
solo se recalcula al cambiar la fecha, hace falta que también se
recalcule si cambian servicio o peluquero, porque ambos afectan qué
horarios están libres).

- [ ] **Step 2: Reescribir `renderWalkinTimeOptions()`**

```js
async function renderWalkinTimeOptions() {
  const dateVal = document.getElementById("walkin-date").value;
  const serviceId = document.getElementById("walkin-service").value;
  const service = (await getServices()).find((s) => s.id === serviceId);
  const professional = document.getElementById("walkin-professional").value;
  const team = await getTeam();
  const qualified = team
    .filter((t) => !t.service_ids?.length || t.service_ids.includes(serviceId))
    .map((t) => t.name);
  const slots = await getAvailableSlots(dateVal, professional, service?.duration || 30, qualified);
  const sel = document.getElementById("walkin-time");
  sel.innerHTML = slots
    .map((s) => `<option value="${s.time}" ${s.available ? "" : "disabled"}>${s.time}${s.available ? "" : " (ocupado)"}</option>`)
    .join("");
  if (dateVal === new Date().toISOString().slice(0, 10)) {
    const nowTime = new Date().toTimeString().slice(0, 5);
    const closest = slots.find((s) => s.time >= nowTime && s.available);
    if (closest) sel.value = closest.time;
  }
}
```

- [ ] **Step 3: `openWalkinForm()` dispara el recálculo con el primer servicio ya elegido**

`openWalkinForm()` hoy llama a `renderWalkinTimeOptions()` al final sin
depender del servicio. Como `renderWalkinTimeOptions()` ahora lee
`#walkin-service`, y ese select ya tiene sus `<option>` cargadas antes de
esa llamada (mismo orden que hoy), no hace falta reordenar nada — solo
confirmar que la línea `renderWalkinTimeOptions();` sigue siendo la
última del cuerpo de `openWalkinForm()`.

- [ ] **Step 4: Resolver "Cualquiera disponible" y manejar el error del constraint en `saveWalkin()`**

Reemplazar el bloque de `saveWalkin()` desde la validación de fecha/hora
hasta el insert:

```js
async function saveWalkin() {
  const service = (await getServices()).find((s) => s.id === document.getElementById("walkin-service").value);
  let professional = document.getElementById("walkin-professional").value;
  const date = document.getElementById("walkin-date").value;
  const time = document.getElementById("walkin-time").value;
  const name = document.getElementById("walkin-name").value.trim();
  const phone = document.getElementById("walkin-phone").value.trim();
  const attended = document.getElementById("walkin-attended").checked;
  if (!service) {
    toast("Elegí un servicio");
    return;
  }
  if (!name) {
    toast("Completá el nombre del cliente");
    return;
  }
  if (!date || !time) {
    toast("Elegí fecha y hora");
    return;
  }
  if (!professional || professional === "Cualquiera disponible") {
    const team = await getTeam();
    const qualified = team
      .filter((t) => !t.service_ids?.length || t.service_ids.includes(service.id))
      .map((t) => t.name);
    const slots = await getAvailableSlots(date, null, service.duration || 30, qualified);
    const slot = slots.find((s) => s.time === time);
    const free = slot?.freeProfessionals || [];
    if (!free.length) {
      toast("Ese horario ya no está disponible, elegí otro");
      renderWalkinTimeOptions();
      return;
    }
    professional = free[Math.floor(Math.random() * free.length)];
  }
  const b = await sbInsert("bookings", {
    service_id: service.id,
    service_title: service.title,
    category: service.category,
    price: service.price,
    duration: service.duration,
    date,
    time,
    professional,
    client_name: name,
    client_phone: phone || "-",
    status: attended ? "atendido" : "confirmado",
  });
  if (!b) {
    toast("Ese horario se acaba de ocupar, elegí otro");
    renderWalkinTimeOptions();
    return;
  }
  closeWalkinForm();
  renderTurnos();
  toast("Walk-in registrado");
}
```

Notar que acá `sbInsert` se llama SIN el tercer argumento `false` (a
diferencia de `confirmBooking()` en la Task 3) — el walk-in lo carga un
admin logueado, que sí tiene permiso de leer la fila recién creada, así
que se mantiene `returnRow=true` (el default) tal como ya está hoy.

- [ ] **Step 5: Verificar sintaxis y probar manualmente**

Run: `node -c app.js`
Expected: sin salida.

Abrir el panel admin → Turnos → "Registrar walk-in", probar: elegir un
servicio de 60 min, un peluquero con un turno ya cargado a las 10:00 —
confirmar que 10:00 y 10:30 aparecen como `disabled` con "(ocupado)" en
el `<select>` de hora.

- [ ] **Step 6: Commit**

Archivos modificados: `app.js`, `index.html` (si hizo falta agregar algún
`onchange`).

---

### Task 5: Equipo ligado a Usuarios + qué servicios da cada barbero

**Files:**
- Modify: `index.html` — modal `#team-overlay` (línea ~1274)
- Modify: `app.js` — `openTeamForm()` (línea ~1455), `saveTeamMember()`
  (línea ~1496)
- Modify: `styles.css` — si hace falta un contenedor para la lista de
  checkboxes de servicios (probablemente no: reutiliza `.checkbox-field`
  ya existente, repetido)

**Interfaces:**
- Consumes: `GET /api/admin/users` (ya existe en `server.js`, devuelve
  `[{id, email, role, professional_name, created_at}, ...]`),
  `getServices()`, `getTeam()`.

- [ ] **Step 1: Cambiar el campo de nombre por un desplegable en el HTML**

En `index.html`, dentro de `#team-overlay`, reemplazar:

```html
        <div class="field">
          <label>Nombre</label
          ><input type="text" id="team-name" placeholder="Ej: Bruno Ríos" />
        </div>
```

por:

```html
        <div class="field">
          <label>Usuario (barbero)</label
          ><select id="team-name"></select>
        </div>
```

(Se mantiene el `id="team-name"` — todo el resto del código que lo lee
via `document.getElementById("team-name").value` sigue funcionando igual,
ahora sobre un `<select>` en vez de un `<input>`.)

Justo después del campo de "Especialidad" (`#team-specialty`), agregar el
contenedor para los checkboxes de servicios:

```html
        <div class="field">
          <label>Servicios que ofrece</label>
          <div id="team-services-list"></div>
        </div>
```

- [ ] **Step 2: Poblar el desplegable de usuarios elegibles en `openTeamForm()`**

Reemplazar `openTeamForm()`:

```js
async function openTeamForm(id) {
  document.getElementById("team-overlay").classList.add("active");
  pendingTeamPhoto = null;
  const t = id && (await getTeam()).find((x) => x.id === id);
  document.getElementById("team-form-title").textContent = t
    ? "Editar barbero"
    : "Nuevo barbero";
  document.getElementById("team-id").value = t?.id || "";

  const team = await getTeam();
  const usedNames = team.filter((x) => x.id !== id).map((x) => x.name);
  let eligibleUsers = [];
  try {
    const response = await fetch("/api/admin/users", {
      headers: { Authorization: `Bearer ${window.supabaseToken}` },
    });
    if (response.ok) eligibleUsers = await response.json();
  } catch (e) {
    console.error("Error cargando usuarios para el formulario de barbero:", e);
  }
  const options = eligibleUsers
    .filter((u) => u.professional_name && !usedNames.includes(u.professional_name))
    .map((u) => u.professional_name);
  const nameSel = document.getElementById("team-name");
  if (t && !options.includes(t.name)) options.unshift(t.name);
  nameSel.innerHTML = options.length
    ? options.map((n) => `<option value="${escapeHtml(n)}" ${n === t?.name ? "selected" : ""}>${escapeHtml(n)}</option>`).join("")
    : `<option value="">No hay usuarios disponibles — creá uno en Usuarios primero</option>`;

  document.getElementById("team-specialty").value = t?.specialty || "";

  const services = await getServices();
  const selectedIds = t?.service_ids || [];
  document.getElementById("team-services-list").innerHTML = services
    .map(
      (s) =>
        `<label class="checkbox-field"><input type="checkbox" value="${s.id}" ${selectedIds.includes(s.id) ? "checked" : ""}><span>${escapeHtml(s.title)}</span></label>`,
    )
    .join("");

  document.getElementById("team-photo").value = "";
  const wrap = document.getElementById("team-photo-preview-wrap");
  wrap.classList.toggle("hidden", !t?.photo);
  document.getElementById("team-photo-preview").src = t?.photo || "";
  document.getElementById("team-photo-name").textContent = t?.photo
    ? "Foto actual"
    : "";
}
```

Nota: si `window.userRole !== "admin"`, `/api/admin/users` responde 403
(`requireAdmin` en `server.js`) — `eligibleUsers` queda `[]` y el
desplegable muestra el mensaje "No hay usuarios disponibles..." en vez de
tirar un error. Como abrir el formulario de barbero ya requiere estar en
el panel admin (y en la práctica solo un admin gestiona Equipo), esto es
un fallback aceptable, no un caso que haya que tratar especial.

- [ ] **Step 3: Guardar `service_ids` en `saveTeamMember()`**

Reemplazar:

```js
async function saveTeamMember() {
  const id = document.getElementById("team-id").value,
    name = document.getElementById("team-name").value.trim(),
    specialty = document.getElementById("team-specialty").value.trim();
  if (!name) {
    toast("Completá el nombre del barbero");
    return;
  }
  const serviceIds = [...document.querySelectorAll("#team-services-list input:checked")].map(
    (el) => el.value,
  );
  const row = {
    name,
    specialty,
    service_ids: serviceIds,
    ...(pendingTeamPhoto ? { photo: pendingTeamPhoto } : id ? {} : { photo: "" }),
  };
  const ok = id ? await sbUpdate("team", id, row) : await sbInsert("team", row);
  if (!ok) return;
  closeTeamForm();
  renderAdminTeam();
  renderPublic();
  toast("Barbero guardado");
}
```

- [ ] **Step 4: Mapear `service_ids` al leer team (por si `sbList` no lo trae bien)**

`getTeam()` es `() => sbList("team")` — trae la fila cruda, y como
`service_ids` ya se llama igual en ambos casings (sin guión bajo), no
hace falta un mapeo especial (mismo caso que `duration` en bookings). No
se requiere ningún cambio acá — este step es solo para dejar constancia
de que se revisó y no hace falta tocar `getTeam()`.

- [ ] **Step 5: Verificar sintaxis y probar manualmente**

Run: `node -c app.js`
Expected: sin salida.

Probar en el panel: Página principal → Equipo de barberos → "+ Nuevo
barbero" → confirmar que el campo Nombre ahora es un desplegable con los
Usuarios que tienen `professional_name` cargado y todavía no están en el
equipo; tildar 2-3 servicios; guardar; reabrir esa misma ficha y
confirmar que los checkboxes quedaron tildados como se guardaron.

- [ ] **Step 6: Commit**

Archivos modificados: `index.html`, `app.js`.

---

## Verificación final (después de las 5 tasks)

- [ ] Correr el smoke test completo (login admin + recorrido de las 8
  pestañas) contra la base real y confirmar `errors: none` en todas.
- [ ] Flujo público completo: elegir un servicio, ver la grilla de
  horarios con al menos una franja gris (ocupada) y una disponible,
  confirmar un turno con "Cualquiera disponible" y verificar en la
  pestaña Turnos que quedó asignado a un peluquero puntual (no al texto
  literal "Cualquiera disponible").
- [ ] Cargar un walk-in que se solape a propósito con un turno existente
  del mismo peluquero — confirmar que ese horario aparece
  deshabilitado/"(ocupado)" en el `<select>`.
- [ ] Confirmar que la migración 0011 quedó aplicada con
  `node scripts/verify-schema.mjs` y que el Step 4 de la Task 1 (prueba
  del constraint) pasó.
