# Prompt para armar una página personalizada — Studio Reservas

Pegá este archivo completo (o su contenido) al principio de la conversación
con la IA que vaya a ayudarte a diseñar la página nueva. Está escrito para
que la IA entienda exactamente qué puede tocar y qué no, sin tener que
adivinar.

---

## Contexto del proyecto

Este es un sistema de reservas para barberías/peluquerías (Studio
Reservas), armado como **un solo motor compartido, con una piel visual
intercambiable por negocio**. Todos los negocios comparten:

- El mismo backend (Supabase: base de datos + autenticación).
- El mismo archivo `app.js` — toda la lógica que guarda turnos, trae
  servicios, maneja el panel de administración, etc. **Este archivo nunca
  se copia ni se edita por negocio** — siempre se referencia tal cual,
  desde la raíz del proyecto (`/app.js`).
- El mismo panel de administración (`#admin-view` dentro del HTML) — es
  una herramienta interna, no hace falta ni conviene rediseñarla por
  cliente.

Lo único que cambia de un negocio "personalizado" a otro es el **HTML y el
CSS del sitio público** — diseño, colores, animaciones, orden de
secciones, tipografías, imágenes.

`app.js` encuentra dónde poner cada dato buscando elementos por su **id**
exacto en el HTML (como una serie de casilleros con nombre — el motor no
mira cómo se ve la página, solo busca el casillero "nombre-del-negocio",
el casillero "lista-de-servicios", etc., y les mete el contenido ahí
adentro). Por eso la regla central de todo este documento es: **rediseñá
lo que quieras, pero no le cambies el nombre ni borres estos casilleros.**

---

## QUÉ SE PUEDE HACER (libremente, sin pedir permiso)

- Rediseñar por completo el HTML y el CSS de las secciones públicas:
  colores, tipografías, animaciones, transiciones, orden de las
  secciones, layout, imágenes, textos decorativos, íconos.
- Agregar secciones nuevas que no existían (el motor las ignora
  tranquilamente — no rompe nada que exista algo que `app.js` no conoce).
- Sacar de la vista (con CSS, `display:none` o similar) alguna sección
  que el negocio no quiera mostrar — **preferible a borrarla del HTML**
  por las dudas de que el motor la necesite.
- Cambiar completamente el diseño del formulario de reserva (los 3
  pasos), mientras los campos/botones que el motor necesita sigan
  presentes con su mismo id (ver lista abajo).
- Usar cualquier librería de animación, fuente externa, ícono SVG, etc.

## QUÉ NO SE PUEDE HACER (nunca, bajo ninguna circunstancia)

1. **No copiar ni reescribir `app.js`.** La página nueva debe cargarlo
   igual que la plantilla original, apuntando siempre al archivo
   compartido:
   ```html
   <script src="/app.js" defer></script>
   ```
   **Sin código escrito dentro del HTML** (CSP, B4d): ni `onclick="..."`
   ni `<script>...</script>` con código adentro — el navegador los
   bloquea. Los botones usan `data-click="nombreDeFuncion"` y
   `data-args='["argumento"]'`, como en index.html (copiar de ahí).
   **Pie de página**: conviene copiar el `<footer class="site-footer">` de
   index.html entero (ids footer-name, footer-desc, footer-contact,
   footer-address/whatsapp/schedule, footer-privacy-link, footer-terms-link,
   footer-credit): renderFooter() lo completa solo. Si falta alguno, no rompe.
   **No agregar `admin.js`**: el código del panel vive en `/admin.js` y
   `app.js` lo descarga solo cuando alguien abre el panel (`#admin`). Si
   la página lo cargara de entrada, cada visitante bajaría el panel entero.
2. **No renombrar, eliminar, ni duplicar ninguno de los ids de la lista de
   abajo.** Podés moverlos de lugar en el HTML, cambiarles el CSS, meterlos
   dentro de otro contenedor — pero el atributo `id="..."` tiene que seguir
   existiendo, exacto, en algún elemento de la página.
3. **No tocar el bloque `#admin-view`.** Es el panel de administración
   completo (login, las 9 pestañas, todo) — copiarlo tal cual de la
   plantilla original, sin cambiar una línea. Ahí también vive el login
   normal y el bloque de "crear negocio nuevo" (hoy escondido a propósito
   con `display:none` — no lo actives ni lo edites salvo que te lo pidan
   explícitamente).
4. **No tocar el bloque de configuración de Supabase** (`window.SUPABASE_CONFIG
   = {...}`) al final del `<html>` — son las credenciales reales de conexión
   a la base de datos, tienen que quedar exactamente iguales a las de la
   plantilla original.
5. **No inventar ids nuevos que pisen los de la lista de abajo**, ni usar
   el mismo id en dos elementos distintos de la página (HTML no lo permite
   — el motor solo va a encontrar el primero).

---

## Lista completa de ids intocables (el sitio público)

Agrupados por para qué sirve cada uno — todos tienen que existir en el
HTML final, con este nombre exacto.

**Marca / navegación:**
`nav-brand-name`, `footer-brand`, `footer-year`, `nav-links`,
`nav-backdrop` (y la clase `nav-hamburger` en el botón del menú móvil)

**Portada y catálogo:**
`hero-title`, `hero-desc`, `hero-gallery`, `services-grid`,
`combos-section`, `combos-grid`

**Resto de secciones públicas:**
`opiniones` (el id de la sección en sí, no solo su contenido),
`portfolio-masonry`, `team-grid`, `testimonials-grid`, `products-grid`,
`faq-list`, `info-schedule`, `info-address`, `info-whatsapp`, `map-frame`,
`directions-link`

**Formulario de reserva (los 3 pasos):**
`booking-overlay`, `step-1`, `step-2`, `step-3`, `tk-1`, `tk-2`, `tk-3`,
`service-pick-list`, `step1-next`, `pick-date`, `pick-professional`,
`time-grid`, `step2-next`, `booking-summary`, `client-name`,
`client-phone`, `step-success`

**Elementos globales (avisos y carga):**
`toast`, `page-loader`

**Pantalla de login / alta de negocio (siempre en el mismo documento, aunque
no se rediseñen — son la puerta al panel):**
`public-view`, `admin-view`, `admin-login`, `admin-shell`,
`employee-shell`, `admin-email`, `admin-pass`, `auth-submit`,
`forgot-submit`, `reset-submit`, `admin-err`, `signup-view`,
`signup-business-name`, `signup-slug`, `signup-email`, `signup-password`,
`signup-err`

---

## Dónde guardar los archivos

```
custom-pages/
  <slug-del-negocio>/
    index.html
    styles.css
    (imágenes propias, si hacen falta)
```

- `<slug-del-negocio>` tiene que ser exactamente el mismo slug que ese
  negocio ya tiene en el sistema (minúsculas, números, guiones).
- El CSS propio se referencia con ruta absoluta:
  `<link rel="stylesheet" href="/custom-pages/<slug-del-negocio>/styles.css" />`
  — nunca `href="styles.css"` a secas, porque con ruta relativa el
  navegador lo busca en el lugar equivocado.

## Checklist final antes de entregar la página

- [ ] `<script src="/app.js" defer></script>` está presente, sin cambios.
- [ ] Todos los ids de la lista de arriba existen en el HTML final.
- [ ] `#admin-view` está copiado completo y sin editar.
- [ ] El bloque `window.SUPABASE_CONFIG` está copiado igual, sin editar.
- [ ] El CSS propio usa ruta absoluta (`/custom-pages/<slug>/styles.css`).
- [ ] No hay dos elementos con el mismo id en toda la página.
