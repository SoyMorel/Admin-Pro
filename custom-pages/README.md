# Páginas propias por negocio

Acá viven las páginas personalizadas de los negocios que pidieron un
diseño a medida (no el color/logo/tipografía automático — eso ya se
aplica solo, sin necesitar nada de esta carpeta).

## Cómo se sirve

Una carpeta por negocio, nombrada con su slug exacto:

```
custom-pages/
  <slug-del-negocio>/
    index.html
    styles.css
    (imágenes, si las necesita)
```

Cuando alguien visita `/<slug-del-negocio>` (o el dominio propio del
negocio, una vez conectado), el servidor primero se fija si existe
`custom-pages/<slug-del-negocio>/index.html`. Si existe, sirve ESA
página. Si no, sirve el `index.html` compartido de siempre. No hace
falta tocar ninguna base de datos ni avisarle al sistema — con crear la
carpeta alcanza.

## Qué podés rediseñar libremente, y qué NO tenés que tocar

El `index.html` compartido tiene dos partes bien separadas:

- **`#public-view`** (todo el sitio público + el formulario de reserva):
  esto es lo que rediseñás a gusto — colores, animaciones, orden,
  secciones nuevas, lo que sea.
- **`#admin-view`** (el panel entero: login, las 9 pestañas, todo):
  **copiá este bloque tal cual, sin cambiar nada**, del `index.html`
  compartido a tu página nueva. El panel de administración es una
  herramienta, no la marca — no hace falta (ni conviene) rediseñarlo por
  cliente, y tocarlo rompe el login y la gestión del negocio.

Dentro de `#public-view`, podés cambiar todo el diseño visual, pero los
siguientes IDs son "casilleros" que `app.js` busca por nombre para
meterles contenido — no los renombres ni los borres (esconderlos con
CSS está bien si no los querés mostrar; borrarlos del HTML no).

**Sitio público:**
`nav-brand-name`, `footer-brand`, `footer-year`, `hero-title`,
`hero-desc`, `hero-gallery`, `services-grid`, `combos-section`,
`combos-grid`, `portfolio-masonry`, `team-grid`, `testimonials-grid`,
`products-grid`, `faq-list`, `info-schedule`, `info-address`,
`info-whatsapp`, `map-frame`, `directions-link`, `opiniones` (el id de
esa sección, no solo su contenido), `toast`, `page-loader`

**Formulario de reserva (wizard de 3 pasos):**
`booking-overlay`, `step-1`, `step-2`, `step-3`, `tk-1`, `tk-2`, `tk-3`,
`service-pick-list`, `step1-next`, `pick-date`, `pick-professional`,
`time-grid`, `step2-next`, `booking-summary`, `client-name`,
`client-phone`, `step-success`

Si agregás una sección nueva que `app.js` no conoce, no pasa nada —
simplemente no la va a tocar, y eso es exactamente lo que buscás para
contenido 100% custom.

## Lo que nunca cambia, ni acá ni en el `index.html` compartido

- `<script src="/app.js" defer></script>` — siempre el archivo
  compartido de la raíz, nunca una copia. Ahí vive toda la lógica que
  habla con la base de datos (turnos, servicios, panel). Si lo copiás en
  vez de referenciarlo, dejás de recibir arreglos y funciones nuevas
  automáticamente.
- Tu propio `styles.css` de esta carpeta se referencia con ruta
  absoluta propia: `<link rel="stylesheet" href="/custom-pages/<tu-slug>/styles.css" />`
  (no `href="styles.css"` a secas — con una ruta relativa, el navegador
  la busca en el lugar equivocado).
