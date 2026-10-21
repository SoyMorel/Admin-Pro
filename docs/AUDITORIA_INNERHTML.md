# Auditoría de innerHTML — app.js (B4a)

Generada el 21/10/2026 sobre la rama `pre-venta` con un analizador que
recorre cada asignación a `innerHTML` y clasifica cada dato interpolado
(`${...}`). Los números de línea son de ese momento.

**Resumen**: 63 asignaciones. Corregidas en B4a: todas las que
insertaban una **URL cargada por el negocio** (fotos de servicios, equipo,
productos, portfolio, galería, logo, fondo de reseñas, links de redes) —
ahora pasan por `safeImg()`/`safeUrl()` — y el **título del inicio**, que
se insertaba como HTML crudo (ahora `safeInlineHtml()`: solo `<em>`,
`<strong>`, `<br>`). Todo lo demás ya pasaba por `escapeHtml()` o es un
tipo que la base garantiza (uuid, número, hora, estado con check).

Cómo se clasificó lo que **no** pasa por `escapeHtml()`: se miró el tipo
real de la columna en la base (`information_schema.columns`) y sus
`check` constraints (`pg_constraint`), no solo el código.

Verificación: `tests/xss.test.mjs` carga la página con datos maliciosos
en todos estos lugares y confirma que no queda nada ejecutable (y falla si
se saca cualquiera de las correcciones — probado).


| Línea | Dónde | Dato interpolado | Origen | ¿Seguro? | Cómo / qué se corrigió |
|---|---|---|---|---|---|
| 703 | `brand` | `safeImg(cfg.logoUrl)` | URL cargada por el negocio | Sí | **safeImg()/safeUrl() — CORREGIDO en B4a** (antes iba sin escapar ni validar) |
|  |  | `escapeHtml(cfg.name \|\| "")` | texto de la base o del visitante | Sí | escapeHtml() |
| 705 | `brand` | `escapeHtml(cfg.name)` | texto de la base o del visitante | Sí | escapeHtml() |
| 707 | `brand` | (sin interpolación: `""`) | — | Sí | texto fijo / vacío / HTML armado arriba con datos escapados |
| 757 | `document.getElementById("hero-title")` | (sin interpolación: `safeInlineHtml(cfg.heroTitle)`) | — | Sí | **CORREGIDO en B4a** |
| 766 | `g` | `gallery .map( (src, i) => '<img src="${safeImg(src)}" alt="Foto de …` | URL cargada por el negocio | Sí | **safeImg()/safeUrl() — CORREGIDO en B4a** (antes iba sin escapar ni validar) |
| 783 | `grid` | `staggerDelay(i)` | constante del código | Sí | genera solo `transition-delay` |
|  |  | `s.image ? '<img src="${safeImg(s.image)}" alt="${escapeHtml(s.title…` | URL cargada por el negocio | Sí | **safeImg()/safeUrl() — CORREGIDO en B4a** (antes iba sin escapar ni validar) |
|  |  | `escapeHtml(s.category)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(s.title)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `s.description ? '<p class="service-desc">${escapeHtml(s.description…` | texto de la base (condicional) | Sí | escapeHtml() dentro de la condición |
|  |  | `fmtPrice(s.price)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `s.duration` | número de la base | Sí | columna `integer`/`numeric` |
|  |  | `s.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
| 850 | `wrap` | `safeImg(cfg[n.key])` | URL cargada por el negocio | Sí | **safeImg()/safeUrl() — CORREGIDO en B4a** (antes iba sin escapar ni validar) |
|  |  | `n.name` | constante del código | Sí | texto fijo del código |
|  |  | `n.icon` | constante del código | Sí | texto fijo del código |
|  |  | `n.name` | constante del código | Sí | texto fijo del código |
| 872 | `document.getElementById("combos-grid")` | `staggerDelay(i)` | constante del código | Sí | genera solo `transition-delay` |
|  |  | `s.image ? '<img src="${safeImg(s.image)}" alt="${escapeHtml(s.title…` | URL cargada por el negocio | Sí | **safeImg()/safeUrl() — CORREGIDO en B4a** (antes iba sin escapar ni validar) |
|  |  | `escapeHtml(s.category)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(s.title)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `fmtPrice(s.price)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `s.duration` | número de la base | Sí | columna `integer`/`numeric` |
|  |  | `s.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
| 887 | `el` | (sin interpolación: `""`) | — | Sí | texto fijo / vacío / HTML armado arriba con datos escapados |
| 929 | `el` | `escapeHtml(p.category)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `p.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `staggerDelay(i)` | constante del código | Sí | genera solo `transition-delay` |
|  |  | `safeImg(p.image)` | URL cargada por el negocio | Sí | **safeImg()/safeUrl() — CORREGIDO en B4a** (antes iba sin escapar ni validar) |
|  |  | `escapeHtml(p.category)` | texto de la base o del visitante | Sí | escapeHtml() |
| 949 | `document.getElementById("team-grid")` | `staggerDelay(i)` | constante del código | Sí | genera solo `transition-delay` |
|  |  | `t.photo ? '<img src="${safeImg(t.photo)}" alt="${escapeHtml(t.name)…` | URL cargada por el negocio | Sí | **safeImg()/safeUrl() — CORREGIDO en B4a** (antes iba sin escapar ni validar) |
|  |  | `escapeHtml(t.name)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(formatBarberServices(t, services))` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(JSON.stringify(t.name))` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(t.name.split(" ")[0])` | texto de la base o del visitante | Sí | escapeHtml() |
| 961 | `document.getElementById("testimonials-gr` | `staggerDelay(i)` | constante del código | Sí | genera solo `transition-delay` |
|  |  | `"★".repeat(r.stars)` | número de la base | Sí | columna `integer`/`numeric` |
|  |  | `"☆".repeat(5 - r.stars)` | número de la base | Sí | columna `integer`/`numeric` |
|  |  | `escapeHtml(r.comment)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(r.name)` | texto de la base o del visitante | Sí | escapeHtml() |
| 973 | `document.getElementById("products-grid")` | `staggerDelay(i)` | constante del código | Sí | genera solo `transition-delay` |
|  |  | `p.image ? '<img src="${safeImg(p.image)}" alt="${escapeHtml(p.name)…` | URL cargada por el negocio | Sí | **safeImg()/safeUrl() — CORREGIDO en B4a** (antes iba sin escapar ni validar) |
|  |  | `escapeHtml(p.name)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `fmtPrice(p.price)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `p.inStock ? "" : ' <small class="out-of-stock">Sin stock</small>'` | número de la base | Sí | columna `integer`/`numeric` |
|  |  | `sanitizePhoneForWhatsApp(cfg.whatsapp)` | texto en URL | Sí | codificado (encodeURIComponent / solo dígitos) |
|  |  | `encodeURIComponent("Hola! Quiero consultar por: " + p.name)` | texto en URL | Sí | codificado (encodeURIComponent / solo dígitos) |
| 985 | `document.getElementById("faq-list")` | `f.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `f.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `escapeHtml(f.q)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(f.a)` | texto de la base o del visitante | Sí | escapeHtml() |
| 1111 | `list` | `preselect === s.id ? "selected" : ""` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `s.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `s.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `escapeHtml(s.title)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `s.duration` | número de la base | Sí | columna `integer`/`numeric` |
|  |  | `escapeHtml(s.category)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `fmtPrice(s.price)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
| 1152 | `sel` | `escapeHtml(x)` | texto de la base o del visitante | Sí | escapeHtml() |
| 1167 | `grid` | (sin interpolación: `'<div class="empty-state">Local cerrado ese día. Elegí otr`) | — | Sí | texto fijo / vacío / HTML armado arriba con datos escapados |
| 1185 | `grid` | `s.time` | hora de la base / del código | Sí | `bookings.time` pasa por `::time` en el trigger `bookings_set_start_time` (texto que no sea una hora se rechaza); los slots los genera el código |
|  |  | `bookingDraft.time === s.time ? "selected" : ""` | hora de la base / del código | Sí | `bookings.time` pasa por `::time` en el trigger `bookings_set_start_time` (texto que no sea una hora se rechaza); los slots los genera el código |
|  |  | `s.available ? "" : "disabled"` | valor con check / constante | Sí | check en la base o constante del código |
|  |  | `s.available ? 'pickTime('${s.time}')' : ""` | hora de la base / del código | Sí | `bookings.time` pasa por `::time` en el trigger `bookings_set_start_time` (texto que no sea una hora se rechaza); los slots los genera el código |
|  |  | `s.time` | hora de la base / del código | Sí | `bookings.time` pasa por `::time` en el trigger `bookings_set_start_time` (texto que no sea una hora se rechaza); los slots los genera el código |
| 1224 | `document.getElementById("booking-summary` | `escapeHtml(s.title)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `fmtDate(bookingDraft.date)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `bookingDraft.time` | hora de la base / del código | Sí | `bookings.time` pasa por `::time` en el trigger `bookings_set_start_time` (texto que no sea una hora se rechaza); los slots los genera el código |
|  |  | `escapeHtml(bookingDraft.professional)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `fmtPrice(s.price \|\| 0)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
| 1648 | `document.getElementById("employee-turnos` | `escapeHtml(b.time)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(b.clientName)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(b.serviceTitle)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `b.clientPhone ? " · " + escapeHtml(b.clientPhone) : ""` | texto de la base (condicional) | Sí | escapeHtml() dentro de la condición |
|  |  | `b.status` | estado del turno | Sí | check `status in (pendiente, confirmado, atendido, cancelado)`; las funciones escapan sus datos |
|  |  | `b.status` | estado del turno | Sí | check `status in (pendiente, confirmado, atendido, cancelado)`; las funciones escapan sus datos |
| 1894 | `document.getElementById("ranking-profesi` | `i + 1` | número | Sí | número |
|  |  | `escapeHtml(name)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `s.count` | número de la base | Sí | columna `integer`/`numeric` |
|  |  | `fmtPrice(s.revenue)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
| 1912 | `document.getElementById("recurring-clien` | `escapeHtml(c.name)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(c.phone && c.phone !== "-" ? c.phone : "Sin teléfono")` | texto de la base o del visitante | Sí | escapeHtml() |
| 1926 | `document.getElementById("dashboard-stock` | `escapeHtml(p.name)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `Number(p.stock)` | número | Sí | número |
|  |  | `p.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
| 2042 | `row` | `key` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `key` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `m.label` | constante del código | Sí | texto fijo del código |
|  |  | `m.icon` | constante del código | Sí | texto fijo del código |
| 2078 | `sel` | `escapeHtml(p)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(p)` | texto de la base o del visitante | Sí | escapeHtml() |
| 2246 | `document.getElementById("turnos-tbody")` | `escapeHtml(b.clientName)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `fmtDate(b.date)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `b.time` | hora de la base / del código | Sí | `bookings.time` pasa por `::time` en el trigger `bookings_set_start_time` (texto que no sea una hora se rechaza); los slots los genera el código |
|  |  | `escapeHtml(b.professional)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `b.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `escapeHtml(b.clientName)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(b.clientPhone)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(b.serviceTitle)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `fmtDate(b.date)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `b.time` | hora de la base / del código | Sí | `bookings.time` pasa por `::time` en el trigger `bookings_set_start_time` (texto que no sea una hora se rechaza); los slots los genera el código |
|  |  | `escapeHtml(b.professional)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `fmtPrice(b.price)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `statusPickerHtml(b)` | estado del turno | Sí | check `status in (pendiente, confirmado, atendido, cancelado)`; las funciones escapan sus datos |
|  |  | `escapeHtml(fmtDateTime(b.createdAt))` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `b.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `b.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `b.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
| 2285 | `document.getElementById("day-timeline")` | `items.length ? "" : "empty-slot"` | constante del código | Sí | texto fijo del código |
|  |  | `slot` | hora de la base / del código | Sí | `bookings.time` pasa por `::time` en el trigger `bookings_set_start_time` (texto que no sea una hora se rechaza); los slots los genera el código |
|  |  | `items.map(agendaChipHtml).join("")` | estado del turno | Sí | check `status in (pendiente, confirmado, atendido, cancelado)`; las funciones escapan sus datos |
| 2322 | `document.getElementById("week-grid")` | (sin interpolación: `html`) | — | Sí | texto fijo / vacío / HTML armado arriba con datos escapados |
| 2367 | `document.getElementById("reminders-list"` | `escapeHtml(b.time)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(b.clientName)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(b.serviceTitle)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(b.professional)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `b.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
| 2401 | `document.getElementById("walkin-service"` | `s.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `escapeHtml(s.title)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `fmtPrice(s.price)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
| 2416 | `sel` | `escapeHtml(p)` | texto de la base o del visitante | Sí | escapeHtml() |
| 2431 | `sel` | `s.time` | hora de la base / del código | Sí | `bookings.time` pasa por `::time` en el trigger `bookings_set_start_time` (texto que no sea una hora se rechaza); los slots los genera el código |
|  |  | `s.available ? "" : "disabled"` | valor con check / constante | Sí | check en la base o constante del código |
|  |  | `s.time` | hora de la base / del código | Sí | `bookings.time` pasa por `::time` en el trigger `bookings_set_start_time` (texto que no sea una hora se rechaza); los slots los genera el código |
|  |  | `s.available ? "" : " (ocupado)"` | valor con check / constante | Sí | check en la base o constante del código |
| 2451 | `document.getElementById("break-professio` | `escapeHtml(p)` | texto de la base o del visitante | Sí | escapeHtml() |
| 2465 | `sel` | `s.time` | hora de la base / del código | Sí | `bookings.time` pasa por `::time` en el trigger `bookings_set_start_time` (texto que no sea una hora se rechaza); los slots los genera el código |
|  |  | `s.available ? "" : "disabled"` | valor con check / constante | Sí | check en la base o constante del código |
|  |  | `s.time` | hora de la base / del código | Sí | `bookings.time` pasa por `::time` en el trigger `bookings_set_start_time` (texto que no sea una hora se rechaza); los slots los genera el código |
|  |  | `s.available ? "" : " (ocupado)"` | valor con check / constante | Sí | check en la base o constante del código |
| 2617 | `document.getElementById("admin-services-` | `safeImg(s.image)` | URL cargada por el negocio | Sí | **safeImg()/safeUrl() — CORREGIDO en B4a** (antes iba sin escapar ni validar) |
|  |  | `escapeHtml(s.title)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(s.category)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `s.duration` | número de la base | Sí | columna `integer`/`numeric` |
|  |  | `fmtPrice(s.price)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `s.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `s.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
| 2756 | `document.getElementById("closures-tbody"` | `fmtDate(c.date)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `escapeHtml(c.reason \|\| "—")` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `c.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
| 2891 | `document.getElementById("team-schedule-l` | `weekday` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `row ? 'data-schedule-id="${row.id}"' : ""` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `WEEKDAY_LABELS[weekday]` | constante del código | Sí | texto fijo del código |
|  |  | `row ? row.startTime.slice(0, 5) : ""` | hora de la base / del código | Sí | `bookings.time` pasa por `::time` en el trigger `bookings_set_start_time` (texto que no sea una hora se rechaza); los slots los genera el código |
|  |  | `row ? row.endTime.slice(0, 5) : ""` | hora de la base / del código | Sí | `bookings.time` pasa por `::time` en el trigger `bookings_set_start_time` (texto que no sea una hora se rechaza); los slots los genera el código |
| 2900 | `document.getElementById("admin-team-grid` | `safeImg(t.photo)` | URL cargada por el negocio | Sí | **safeImg()/safeUrl() — CORREGIDO en B4a** (antes iba sin escapar ni validar) |
|  |  | `escapeHtml(t.name)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(formatBarberServices(t, services))` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `t.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `t.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
| 2933 | `nameSel` | `escapeHtml(n)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `n === t?.name ? "selected" : ""` | constante del código | Sí | texto fijo del código |
|  |  | `escapeHtml(n)` | texto de la base o del visitante | Sí | escapeHtml() |
| 2945 | `document.getElementById("team-services-t` | `selectedServiceIds.includes(s.id) ? "active" : ""` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `s.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `escapeHtml(s.title)` | texto de la base o del visitante | Sí | escapeHtml() |
| 3036 | `document.getElementById("admin-products-` | `safeImg(p.image)` | URL cargada por el negocio | Sí | **safeImg()/safeUrl() — CORREGIDO en B4a** (antes iba sin escapar ni validar) |
|  |  | `escapeHtml(p.name)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `fmtPrice(p.price)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `p.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `p.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
| 3125 | `document.getElementById("admin-portfolio` | `safeImg(p.image)` | URL cargada por el negocio | Sí | **safeImg()/safeUrl() — CORREGIDO en B4a** (antes iba sin escapar ni validar) |
|  |  | `escapeHtml(p.category)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `p.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `p.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
| 3199 | `document.getElementById("admin-gallery-g` | `safeImg(url)` | URL cargada por el negocio | Sí | **safeImg()/safeUrl() — CORREGIDO en B4a** (antes iba sin escapar ni validar) |
|  |  | `index` | número | Sí | número |
|  |  | `index` | número | Sí | número |
| 3248 | `container` | (sin interpolación: `""`) | — | Sí | texto fijo / vacío / HTML armado arriba con datos escapados |
| 3253 | `row` | `item.name ? escapeHtml(item.name) : ""` | texto de la base (condicional) | Sí | escapeHtml() dentro de la condición |
|  |  | `[5, 4, 3, 2, 1].map((n) => '<option value="${n}" ${item.stars === n…` | número de la base | Sí | columna `integer`/`numeric` |
|  |  | `item.comment ? escapeHtml(item.comment) : ""` | texto de la base (condicional) | Sí | escapeHtml() dentro de la condición |
| 3288 | `container` | (sin interpolación: `""`) | — | Sí | texto fijo / vacío / HTML armado arriba con datos escapados |
| 3293 | `row` | `item.q ? escapeHtml(item.q) : ""` | texto de la base (condicional) | Sí | escapeHtml() dentro de la condición |
|  |  | `item.a ? escapeHtml(item.a) : ""` | texto de la base (condicional) | Sí | escapeHtml() dentro de la condición |
| 3384 | `document.getElementById("absence-profess` | `t.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `escapeHtml(t.name)` | texto de la base o del visitante | Sí | escapeHtml() |
| 3391 | `document.getElementById("absences-tbody"` | `fmtDate(a.date)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `escapeHtml(name)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(a.reason \|\| "—")` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `a.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
| 3429 | `document.getElementById("commissions-tbo` | `escapeHtml(t.name)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `tBookings.length` | número | Sí | número |
|  |  | `fmtPrice(serviceRevenue)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `fmtPrice(productRevenue)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `rate` | número de la base | Sí | columna `integer`/`numeric` |
|  |  | `t.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `fmtPrice(commission)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
| 3458 | `document.getElementById("sale-product")` | `p.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `escapeHtml(p.name)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `p.stock` | número de la base | Sí | columna `integer`/`numeric` |
| 3462 | `document.getElementById("sale-profession` | `escapeHtml(p)` | texto de la base o del visitante | Sí | escapeHtml() |
| 3503 | `document.getElementById("product-sales-t` | `fmtDate(s.date)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `escapeHtml(s.productName)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `s.qty` | número de la base | Sí | columna `integer`/`numeric` |
|  |  | `escapeHtml(s.professional)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `fmtPrice(s.total)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `s.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
| 3522 | `document.getElementById("stock-kpi-grid"` | `item[2]` | constante del código | Sí | texto fijo del código |
|  |  | `item[0]` | constante del código | Sí | texto fijo del código |
|  |  | `item[1]` | constante del código | Sí | texto fijo del código |
| 3533 | `document.getElementById("stock-alert-gri` | `escapeHtml(p.name)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `Number(p.stock)` | número | Sí | número |
|  |  | `p.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
| 3538 | `productSelect` | `p.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `escapeHtml(p.name)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `p.stock` | número de la base | Sí | columna `integer`/`numeric` |
| 3541 | `document.getElementById("stock-products-` | `isLow ? "is-low" : ""` | valor con check / constante | Sí | check en la base o constante del código |
|  |  | `escapeHtml(p.name)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `p.stock` | número de la base | Sí | columna `integer`/`numeric` |
|  |  | `isLow ? "Reponer pronto" : "Stock disponible"` | valor con check / constante | Sí | check en la base o constante del código |
| 3597 | `document.getElementById("stock-movements` | `fmtDate(movement.date)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `escapeHtml(movement.productName)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `movement.type` | valor con check / constante | Sí | check en la base o constante del código |
|  |  | `movement.type === "ingreso" ? "Ingreso" : movement.type === "ajuste…` | valor con check / constante | Sí | check en la base o constante del código |
|  |  | `movement.quantity < 0 ? "stock-out" : "stock-in"` | número de la base | Sí | columna `integer`/`numeric` |
|  |  | `movement.quantity > 0 ? "+" : ""` | número de la base | Sí | columna `integer`/`numeric` |
|  |  | `movement.quantity` | número de la base | Sí | columna `integer`/`numeric` |
|  |  | `escapeHtml(movement.note \|\| "-")` | texto de la base o del visitante | Sí | escapeHtml() |
| 3769 | `document.getElementById("users-list")` | `escapeHtml(error.message)` | texto de la base o del visitante | Sí | escapeHtml() |
| 3777 | `container` | (sin interpolación: `"<p style='color: var(--text-dim)'>No hay usuarios</p>"`) | — | Sí | texto fijo / vacío / HTML armado arriba con datos escapados |
| 3781 | `container` | `escapeHtml(user.professional_name \|\| user.email)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `user.role` | valor con check / constante | Sí | check en la base o constante del código |
|  |  | `user.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `escapeHtml(user.email)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `user.role === "employee" ? "selected" : ""` | valor con check / constante | Sí | check en la base o constante del código |
|  |  | `user.role === "admin" ? "selected" : ""` | valor con check / constante | Sí | check en la base o constante del código |
|  |  | `user.id` | id de la base | Sí | columna `uuid`: la base no acepta otra cosa |
|  |  | `escapeHtml(user.email)` | texto de la base o del visitante | Sí | escapeHtml() |
| 3819 | `document.getElementById("clients-tbody")` | `escapeHtml(c.name)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `escapeHtml(c.phone \|\| "-")` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `c.visitsCount` | número de la base | Sí | columna `integer`/`numeric` |
|  |  | `escapeHtml(c.preferredService)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `fmtDate(c.lastVisitDate)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `fmtPrice(c.totalSpent)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `escapeHtml(c.phone \|\| c.name)` | texto de la base o del visitante | Sí | escapeHtml() |
| 3839 | `document.getElementById("client-modal-su` | `escapeHtml(client.phone \|\| "-")` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `client.visitsCount` | número de la base | Sí | columna `integer`/`numeric` |
|  |  | `escapeHtml(client.preferredService)` | texto de la base o del visitante | Sí | escapeHtml() |
|  |  | `fmtDate(client.lastVisitDate)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |
|  |  | `fmtPrice(client.totalSpent)` | número / fecha | Sí | formateador (solo produce dígitos y separadores) |

## Otros hallazgos de la auditoría

- **Chart.js sin versión fija ni integridad** (`loadChartJs`): se cargaba
  "la última versión" del CDN sin verificar. Corregido: `chart.js@4.5.1`
  con `integrity` (hash verificado contra el paquete oficial de npm).
- **Tema**: `applyBusinessTheme` aceptaba cualquier `theme_color` y
  cualquier `theme_font` (incluso claves heredadas como "constructor").
  Corregido en el cliente (regex `#rrggbb`, `Object.hasOwn(THEME_FONTS)`)
  y en la base (migración 0045).
- **Migración 0045**: los mismos límites como `check` en la base (color,
  tipografía, y URLs https sin caracteres peligrosos en logo, redes,
  galería y fotos). Verificado antes que los datos existentes cumplen.
- **Botones con datos en `onclick`** (ej. "Reservar con <barbero>"): el
  nombre va como `escapeHtml(JSON.stringify(nombre))` — es un texto, no
  código. El test lo ejecuta en una caja aislada para demostrarlo.
- **Emoji del recordatorio por WhatsApp**: se ve roto en el navegador de
  escritorio (lo rompe la redirección wa.me → api.whatsapp.com). No es de
  seguridad; anotado en DECISIONES (B5a).
- **`npm run set-theme`** figura en `package.json` pero
  `scripts/set-theme.mjs` no existe (Tarea 10, sin hacer).
