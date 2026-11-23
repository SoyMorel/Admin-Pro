# Kit de marca Matriz Lab

Todo lo que se diseñe (videos, publicaciones, historias) sale de acá, para que sea congruente con el logo.

## Logo
- `logo-original.jpg`: el logo tal como lo pasó el dueño, con su fondo.
- `logo-completo.png`: monograma + "MATRIZ LAB" + bajada, con fondo transparente.
- `logo-ml.png`: solo el monograma ML (para esquinas y avatares).
- `logo-wordmark.png`: solo "MATRIZ LAB" (para pies de pieza).
- `logo-tagline.png`: "Soluciones web & software de gestión".

## Colores (sacados del logo)
| Uso | Color |
|---|---|
| Fondo | `#000A20` → `#00061A` |
| Paneles | `#0B1736`, `#0F2047`, bordes `#1B3366` |
| Red de conexiones | líneas `#16386B`, nodos `#1A9FD0` |
| Violeta principal (humo del logo) | `#746DD9`, `#8F87F2` |
| Lavanda (destacados) | `#ACA7F7`, pálido `#E7E5FF` |
| Texto | `#EEF0FF`, secundario `#A9B2D6` |

## Tipografías (carpeta `fonts/`)
- **Títulos:** Chakra Petch (angular, como los cortes de la M y la L).
- **Etiquetas cortas:** Michroma, en mayúsculas espaciadas (como "MATRIZ LAB").
- **Textos:** Montserrat (como la bajada del logo).

## Uso en HTML
`brand.css` trae colores (`--ml-*`), tipografías y las clases `ml-bg` (fondo), `ml-grad` (palabra destacada en violeta) y `ml-label` (etiqueta). `brand.js` dibuja la red de nodos del logo en cualquier elemento con `data-net="semilla"`.

---

## Especificaciones de diseño (aprobadas)

Valen para **todas** las piezas de ahora en adelante: publicaciones, historias y videos. Cualquier producto (Catálogo Pro, Dale Verde, etc.) se diseña con esta identidad.

### Estructura de cada pieza
1. **Arriba:** monograma ML a la izquierda y una etiqueta corta a la derecha, en Michroma ("¿TE PASA?", "LA VERDAD").
2. **Título del dolor:** Chakra Petch 700, en mayúsculas. La palabra clave va con `ml-grad` (degradé lavanda a violeta, nunca empezando en blanco).
3. **Dibujo del dolor:** mensajes, papelitos, buscador, tabla, etc. **Pocos elementos:** no más de 5 mensajes ni 3 papelitos.
4. **Franja de la solución:** etiqueta "CON TU TIENDA" en Michroma cian, texto en Montserrat 500 con las partes clave en lavanda y negrita, y una línea de degradé violeta a cian arriba.
5. **Pie:** botón violeta ("Comentá TIENDA" en publicaciones, **"Respondé TIENDA" en historias**) y "MATRIZ LAB" a la derecha.
6. **Fondo:** `ml-bg` + red de nodos (`data-net` con una semilla distinta por pieza) + un brillo violeta suave en una esquina.

### Espaciado: publicaciones (1080×1350)
| Elemento | Medida |
|---|---|
| Margen lateral | 80 px |
| Margen superior | 70 px |
| Logo → título | 56 px |
| Título | 80 px, interlineado 1.08 |
| Dibujo | 50 px arriba, 56 px abajo; 26 px entre elementos |
| Mensajes (burbujas) | 34 px de letra; 18 px entre filas, 16 px entre columnas |
| Franja de solución | 46 px arriba, 44 px abajo |
| Etiqueta → texto | 16 px; texto 38 px, interlineado 1.42 |
| Texto → botón | 34 px |

### Espaciado: historias (1080×1920), **siempre así de aireadas**
| Elemento | Medida |
|---|---|
| Zona segura superior (la tapa Instagram) | 230 px libres |
| Zona segura inferior (caja de respuesta) | 220 px libres |
| Margen lateral | 80 px |
| Logo → título | 64 px |
| Título | 84 px, interlineado 1.08 |
| Dibujo | 56 px arriba, 64 px abajo; 26 px entre elementos |
| Mensajes (burbujas) | 44 px de letra; 18 px entre filas, 16 px entre columnas |
| Franja de solución | 56 px arriba |
| Etiqueta → texto | 20 px; texto 44 px, interlineado 1.42 |
| Texto → botón | 44 px |

Si un dibujo no entra, **se simplifica (menos elementos) o se achica**; nunca se apretan los espacios.

### Videos (reels 1080×1920)
- Mismo fondo, tipografías y colores. Títulos en mayúsculas con Chakra Petch.
- Parte del dolor: fondo más oscuro y frases de dolor en `--ml-danger` (rosado rojizo). La solución pasa al violeta de la marca, con un destello lavanda.
- Monograma ML + etiqueta arriba durante todo el video, y el logo completo en el cierre.
- Lo importante, fuera del costado derecho inferior (ahí van los botones de Instagram).

### Plantillas
- `plantilla-publicaciones.html` y `plantilla-historias.html`: las 10 piezas de Catálogo Pro, para copiar y cambiar textos.
- Para exportar a PNG (necesita Node y Playwright), desde esta carpeta:
  `node exportar-publicaciones.js plantilla-publicaciones.html <carpeta-salida>` o
  `node exportar-historias.js plantilla-historias.html <carpeta-salida>`.
