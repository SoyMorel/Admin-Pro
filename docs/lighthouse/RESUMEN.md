# Rendimiento del sitio público (Lighthouse)

Medido con `node scripts/lighthouse-run.mjs` (3 corridas, mediana), contra
el sitio publicado `https://barberia-matriz-lab.netlify.app/` (negocio-1,
el único con datos reales). Datos crudos: `base-2026-10-21.json`.

Metas (plan B3): celular Performance ≥ 90, SEO ≥ 90, Accessibility ≥ 90,
Best Practices ≥ 95.

## Línea base — 21/10/2026 (antes de B3)

| | Performance | Accessibility | Best Practices | SEO | LCP | CLS | TBT | Peso total |
|---|---|---|---|---|---|---|---|---|
| Celular | **53** | 80 | 100 | 92 | 8,1 s | 0,281 | 38 ms | 3.961 KB |
| Escritorio | 86 | 80 | 100 | 92 | 2,1 s | 0,021 | 0 ms | 3.492 KB |

- **LCP** (Largest Contentful Paint): cuánto tarda en verse lo más grande de
  la pantalla (acá, la foto de fondo del inicio). Bueno: menos de 2,5 s.
- **CLS** (Cumulative Layout Shift): cuánto "salta" la página mientras
  carga. Bueno: menos de 0,1.
- **TBT** (Total Blocking Time): cuánto tiempo el celular queda trabado
  ejecutando JavaScript. Bueno: menos de 200 ms — **ya está bien**.

## Las 10 cosas que más impactan, en orden

| # | Qué pasa | Impacto estimado | ¿Se resuelve partiendo app.js? |
|---|---|---|---|
| 1 | **Las fotos se bajan en tamaño completo.** Galería, servicios y equipo vienen de Supabase tal como se subieron (una pesa 808 KB). Se podrían ahorrar ~3,3 MB. | El más grande: casi todo el peso de la página | No |
| 2 | **Se bajan fotos que no se ven.** El carrusel del inicio pide todas las fotos de la galería de entrada, y las de secciones de más abajo también, aunque el visitante no haya scrolleado. | Alto (MB y tiempo de LCP) | No |
| 3 | **La foto principal se "descubre" tarde.** Recién se conoce cuando termina de cargar app.js y los datos de Supabase: ~1,9 s de pura espera antes de empezar a bajarla. | Alto (LCP) | Parcial: llegar con el HTML ya armado desde el servidor (B3b punto 5 / B5b) sí lo resuelve |
| 4 | **Las fotos se guardan en caché solo 1 hora.** Supabase les pone 1 h por defecto; como cada foto tiene nombre único, podrían guardarse 1 año. Una visita repetida vuelve a bajar ~2,9 MB. | Alto en visitas repetidas | No |
| 5 | **La página salta al cargar (CLS 0,28).** El contenido (textos, servicios, fotos) aparece después de que pinta la página vacía, y las imágenes no tienen alto/ancho reservado. | Alto en el puntaje | Parcial (mismo motivo que el 3) |
| 6 | **CSS y fuentes de Google bloquean el primer dibujo** (~1,8 s estimado): `styles.css` (20 KB) y la hoja de Google Fonts se esperan antes de pintar nada. | Medio | No |
| 7 | **JavaScript sin usar en la primera carga:** de app.js (46 KB comprimido) no se usan ~31 KB en la portada — es el código del panel. | Bajo-medio (~0,3-0,5 s en un celular lento) | **Sí** |
| 8 | **supabase-js entero** (53 KB comprimido, ~43 KB sin usar en la portada). | Bajo-medio | No directamente (es la librería; se podría cargar más tarde o usar solo lo necesario) |
| 9 | **CSS y JS sin minificar** (~24 KB ahorrables). | Bajo | No (es el punto 1 de B3c) |
| 10 | **Accesibilidad (80):** 8 campos de los formularios del panel sin etiqueta (walk-in, descanso), el mapa de Google sin título, y el zoom bloqueado en el celular (`maximum-scale`). **SEO (92):** falta la meta description. | Puntaje de Accesibilidad y SEO | No |

## Conclusión

Partir app.js (B3b) es necesario para el criterio "el cliente reserva sin
bajar el código del panel", pero **por sí solo mueve poco el puntaje**: lo
que hunde la Performance en celular son las **fotos** (puntos 1, 2 y 4) y
que el contenido llegue tarde (puntos 3 y 5). Orden recomendado para
llegar a 90: fotos (lazy loading, tamaños, caché), después HTML con el
contenido ya armado, y la separación de app.js en paralelo.

## Mejoras aplicadas (B3b + B3c) — medidas en local

**Cómo se midió**: la noche del 21/10 no se publicó nada (decisión del
operador), así que cada paso se midió sirviendo `dist/` en la compu
(`npx serve -s dist`, comprimido como Netlify, mismos datos reales de
Supabase), con `scripts/lighthouse-run.mjs` (mediana de 3 corridas; la
final, de 5). Los números absolutos no son los de Netlify, pero la
comparación antes/después es válida. Repetida contra el sitio
publicado el 26/10: confirma los resultados (última fila de la tabla).

Celular (mediana):

| Paso | Archivo | Perf | A11y | BP | SEO | LCP | CLS | Peso |
|---|---|---|---|---|---|---|---|---|
| Sitio publicado, antes de todo | base-2026-10-21.json | 53 | 80 | 100 | 92 | 8,1 s | 0,281 | 3.961 KB |
| Local, con app.js partido (B3b) | local-0-post-b3b.json | 59 | 80 | 100 | 92 | 7,5 s | 0,281 | 3.920 KB |
| + fotos diferidas (carga propia a 300px, galería de a una) | local-1-imagenes.json | 58 | 80 | 100 | 92 | 4,4 s | 0,281 | **398 KB** |
| + tipografías propias, preload y fallback ajustada | local-2-fuentes.json | **83** | 80 | 100 | 92 | 4,2 s | **0,000** | 398 KB |
| + datos del negocio en un viaje menos, preconnect | local-3-precarga-datos.json | 85 | 80 | 100 | 92 | 4,2 s | 0,000 | 397 KB |
| + accesibilidad, SEO base, minificación | local-4 / **local-5-final.json** | **85** | **100** | **100** | **100** | 4,1 s | 0,000 | 374 KB |
| **Sitio publicado, 26/10 (commit 87641c1, mediana de 5)** | **publicado-2026-10-26.json** | **84** | **100** | **100** | **100** | **4,5 s** | **0,003** | **382 KB** |

Escritorio: de 86 (publicado) / 93 (local B3b) a **96**, con A11y/BP/SEO en 100.

Metas del plan (celular): Accessibility ≥ 90 ✅ (100) · Best Practices ≥ 95
✅ (100) · SEO ≥ 90 ✅ (100) · **Performance ≥ 90 ❌ (85)**.

**Lo que falta para Performance 90**: el LCP (4,1 s; bueno es < 2,5 s). Ya
no es por peso: casi todo es *espera* — la foto principal recién se conoce
cuando llegan supabase-js (53 KB comprimido) y los datos del negocio. Se
resuelve haciendo que el HTML llegue con el título, la descripción y la
foto principal ya puestos (punto 5 de B3b), que es la misma pieza que la
vista previa en WhatsApp/Instagram (B5b). Ver opciones en DECISIONES.md.

**Qué hizo cada mejora, en simple**

- **Partir app.js (B3b)**: el visitante baja ~10 KB de código en vez de
  ~46 KB; el panel se baja recién al abrir #admin.
- **Fotos diferidas**: el loading="lazy" del navegador adelanta todo lo que
  esté a ~2500px, que en celular es casi toda la página. Ahora cada foto se
  baja a ~300px de aparecer, y el carrusel del inicio baja la 1ra foto
  (prioridad alta) y las demás de a una, antes de mostrarse. 3,9 MB → 0,4 MB.
- **Tipografías propias**: Jost y Playfair servidas desde /fonts (sin el
  viaje a Google), con preload, y una fuente de reemplazo ajustada a sus
  medidas (Arial/Georgia y, para Android, Roboto/Noto Serif). El cambio de
  fuente ya no mueve la página: CLS 0,28 → 0.
- **Un viaje menos**: la consulta que identifica a la barbería ya trae sus
  datos; antes se volvían a pedir.
- **Accesibilidad**: 56 etiquetas de formulario conectadas a su campo,
  título en el mapa, zoom permitido (campos a 16px en celular para que el
  iPhone no haga zoom solo).
- **SEO base**: lang="es-AR", descripción por defecto, y título,
  descripción y URL canónica de cada negocio puestos al cargar.
- **Minificación** (esbuild en el build): app.js 21 → 11 KB y styles.css
  20 → 10 KB comprimidos. En el puntaje no se ve (está dentro del ruido
  entre corridas, ±5), pero baja bytes reales; se deja (el plan pide
  revertir lo que no mejora nada; esto mejora el peso).
- **Fotos nuevas con caché de un año** (cacheControl al subir): las ya
  subidas siguen con 1 hora (cambiarlo implica tocar archivos de
  negocio-1; queda para decidir).
- **Ya estaba**: `prefers-reduced-motion` respetado (9 reglas CSS + JS).
- **Hash en el nombre de los archivos** (punto 1 del plan): no se hizo — ya
  se versionan con `?v=<commit>` y caché `immutable` de un año, que logra
  lo mismo sin cambiar el nombre que cargan las páginas propias.
