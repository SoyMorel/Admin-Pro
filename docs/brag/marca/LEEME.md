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
