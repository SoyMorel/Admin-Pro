# Formato de reel vendedor de Matriz Lab

**Este es el formato aprobado para TODOS los videos editados de ahora en adelante.**
Referencia: `docs/brag/catalogo-pro/catalogo-pro-reel-vender-corto.mp4` (el que el dueño definió como "eso es lo que tenemos que armar siempre").
Identidad visual: la de `docs/brag/marca/` (colores, tipografías, logo). Promesas permitidas: `docs/brag/marca/OFERTA.md`.

Lo que **no** se repite entre videos: la música, los sonidos, el gancho visual, la semilla de la red de fondo y el producto que se graba. Ver "Variar en cada video".

---

## 1. Reglas de oro

1. **20 a 25 segundos.** Nunca más de 30. Una sola idea por video.
2. **Algo se mueve o cambia cada 1 a 2 segundos.** Nunca una escena quieta más de 3 segundos.
3. **Subtítulos palabra por palabra**, siempre. La mayoría mira sin sonido.
4. **El producto real, no un dibujo:** grabación de pantalla de la tienda o del sistema funcionando.
5. **Un efecto de sonido en cada corte y en cada toque.**
6. **Vendemos el resultado** ("vendé más, perdé menos clientes"), no la herramienta ("tienda online").
7. **No parece una publicidad:** nada de presentaciones lentas con texto que aparece de a poco.

## 2. Estructura (tiempos de referencia en un reel de 23 s)

| Tramo | Tiempo | Qué se dice | Qué se ve | Sonido |
|---|---|---|---|---|
| **Gancho** | 0 a 2,5 s | Pregunta que obliga a pensar en plata perdida ("De cada diez que te preguntan por el precio, ¿cuántos te terminan comprando?") | Un **gancho visual desde el cuadro 1**: p. ej. notificaciones de Instagram cayendo una tras otra, apiladas (la más nueva arriba), con la pantalla temblando levemente | Una notificación por cada tarjeta (11 en 2,3 s) + latido de fondo |
| **Dolor** | 2,5 a 7,5 s | La consecuencia ("Los demás no desaparecieron, le compraron a otro") | Gráfico simple y claro: 10 personas, 2 se iluminan en violeta (compran) y 8 se vuelven rojas una por una. Frase de dolor gigante en rojo (`--ml-danger`) | "Whoosh" en cada corte, **golpe seco** en la frase de dolor, "pop" cuando aparecen los que compran |
| **Solución** | 7,5 a 15 s | "Con nuestro sistema…" + lo que hace, contado como beneficio | **Grabación real** del producto dentro de un celular (marco redondeado), con un círculo en cada toque. Etiqueta "CON NUESTRO SISTEMA" arriba. Sello girado "✓ LISTO PARA COBRAR" (o el resultado que corresponda) cuando se dice | "Whoosh" grande + **destello lavanda** + **entra la música fuerte (drop)**. "Pop" en cada toque. **Caja registradora** en el sello |
| **Cierre** | 15 a 23 s | Llamada a la acción + promesa de `OFERTA.md` ("Comentá VENDER… sin compromiso, en 24 horas te mandamos tu demo") | Logo completo de Matriz Lab, botón violeta "Comentá **PALABRA**", y píldoras que aparecen al decirlas: "Sin compromiso", "Demo en **24 hs**" | "Whoosh" al entrar, "pop" en cada píldora |

Palabra del cierre según producto: **VENDER** / **TIENDA** (Catálogo Pro), **SISTEMA** (tienda + panel), **TURNOS** (barberías). Una palabra distinta por campaña para medir qué video trae cada comentario.

## 3. Diseño en pantalla (1080×1920)

- **Fondo:** degradé marino del kit + red de nodos (`brand.js`, `data-net` con **semilla nueva en cada video**). En el dolor, fondo más oscuro con brillo bordó; desde la solución, fondo violeta/azul.
- **Arriba, todo el video:** monograma ML + frase corta en Michroma (ej. "VENDÉ MÁS"), en `top:76px; left:90px`.
- **Títulos:** Chakra Petch 700, mayúsculas. Palabras clave con el degradé lavanda→violeta (`em`). Dolor en `--ml-danger`.
- **Celular con la grabación:** marco `left:240 top:286 600×1252`, borde 14 px `#1d2a5c`, radio 64. La grabación va en `x=254 y=300`, **572×1224**, recortada con `mascara_celular.png` (esquinas redondeadas).
- **Subtítulos:**
  - Chakra Petch 700, **92 px**, mayúsculas, centrados, `top:1420px`, márgenes de 60 px.
  - Grupos de **hasta 3 palabras**, que se cortan en cada coma o punto.
  - Palabra que suena: `#cfcaff`; ya dichas: blanco; por venir: blanco al 60%.
  - Contorno oscuro y sombra para leerse sobre cualquier fondo. Cada grupo entra con un mini zoom (0,85→1 en 0,12 s).
  - En el cierre se ocultan, porque el texto ya está en pantalla.
- **Movimiento:**
  - Cada escena entra con **"punch"** (escala 1,07→1 en 0,22 s) y después tiene un **zoom lento** (+3,5% a lo largo de la escena).
  - El gancho tiembla ±3 px.
  - Cortes **secos**, sin fundidos lentos.
- **Zonas seguras:** nada importante en los últimos ~300 px de abajo ni pegado al borde derecho (botones de Instagram).
- **Barra de progreso** abajo con el degradé violeta→lavanda→cian.

## 4. Audio

- **Voz:** grabación real (voz del dueño o la segunda voz), editada:
  - Se usan solo las tomas buenas. Los errores y las repeticiones se saltean con `edit.json` (tramos de palabras).
  - Pausas entre palabras de 0,24 s como máximo, salvo las dramáticas (0,3 a 0,6 s), definidas en `drama`.
  - Tempo 1,04 a 1,08, sin cambiar el tono.
  - Limpieza:
    - Si la grabación es buena: pasa-altos de 75 Hz, reducción de ruido suave, presencia en 3,3 y 5,8 kHz (+4 dB), control de "s", compuerta, compresor y limitador.
    - Si es de celular con poca calidad: además, regenerar brillo con `aexciter` y una segunda pasada de reducción de ruido.
  - **Siempre verificar la edición transcribiéndola de nuevo** (no debe quedar ningún error ni repetición).
- **Música:** `music.py`, generada por código. Intro tensa (pad oscuro + latido) y **drop en "Con nuestro sistema"** (claves `rise` y `drop` en `music.json`). Baja sola cuando habla la voz (sidechain). Volumen 0,40.
- **Efectos:** `sfx.py` (notificación, pop, whoosh, golpe, caja registradora), al 0,55.
- **Mezcla final:** voz + música atenuada + efectos, normalizado a **-14 LUFS**, pico -1,5 dB.

### Variar en cada video (para que no suenen todos iguales)
- `music.json`: cambiar `bpm` (entre 96 y 120), `transpose` (de -3 a +5 semitonos) y `hb_gain`. Si se repite un producto, cambiar también la progresión de acordes en `music.py`.
- `sfx.py`: cambiar la semilla del ruido (`default_rng`), los tonos de la notificación (frecuencias) y el timbre de la caja registradora. Usar otros efectos según el tema: teclado de celular, "swipe", campanita de turno, sonido de envío de WhatsApp, etc.
- Gancho visual distinto en cada video: notificaciones, chat que se llena, reloj de la 1 de la mañana, agenda vacía, calculadora…
- Semilla de la red de fondo (`data-net`) y frase de arriba ("VENDÉ MÁS", "TURNOS ONLINE"…).

## 5. Cómo se arma (paso a paso)

Carpeta de trabajo con: `stt.json`, `clean.wav`, `edit.json`, `music.json`, `reel.html`, `brand/` (copia de `docs/brag/marca`).

1. **Voz:** transcribir la grabación con ElevenLabs Speech-to-Text (`scribe_v1`, marcas de tiempo por palabra) → `stt.json`. Limpiar el audio → `clean.wav`.
2. **Edición:** escribir `edit.json`:
   - `segments`: tramos de palabras buenas.
   - `phrases`: palabra con la que arranca cada momento clave (`s1_a`…).
   - `drama`: pausas largas.
   - `seg_gap`: silencio entre tramos.

   Correr `python3 edit_takes.py <carpeta> 1.06 0.24` → `voice.wav` + `timeline.json` (incluye `words` con el tiempo de cada palabra, para los subtítulos).
3. **Grabación del producto:** levantar la tienda o el sistema (versión final, no el modo desarrollador) y correr `grabar_tienda.js`. Toma capturas a 780×1688, unas 10 por segundo, con un círculo en cada toque. Si el link debe verse real, desviar un dominio de ejemplo a la tienda local con `context.route` (ej. `marea.com.ar`). Armar el video con las capturas y ajustarlo en dos tramos de velocidad a la voz (`recfit.json`/`recfit.filter`), de modo que cada acción coincida con lo que se dice.
4. **Música y efectos:** `python3 music.py <carpeta>` y `python3 sfx.py <carpeta>`.
5. **Capas** (`render3.js`):
   - Fondo: `?layer=bg`.
   - Subtítulos y sellos: `?layer=cap`, con `OMIT=1` para fondo transparente.
6. **Composición (ffmpeg):** fondo + grabación (con máscara, entre la solución y el cierre) + subtítulos encima. Mezclar el audio y codificar en H.264 / AAC 192k con `+faststart`.
7. **Revisar cuadros** en el gancho, el dolor, la solución y el cierre antes de entregar.

`ejemplo-vender/` tiene los archivos reales del reel de referencia (`reel.html`, `edit.json`, `music.json`, `timeline.json`, `recfit.*`) para copiar y adaptar.
