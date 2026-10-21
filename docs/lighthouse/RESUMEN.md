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

## Mejoras aplicadas

(Se completa en B3c: medición antes/después de cada una.)
