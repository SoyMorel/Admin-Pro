# Página de mantenimiento

Plantilla genérica para reemplazar el sitio de un negocio que dejó de
pagar. Es un archivo estático (HTML + CSS, sin JavaScript, sin conexión
a la base de datos ni al resto del sistema) — se sube directo al hosting
del dominio de ese cliente en lugar de la app real.

## Cómo usarla para un cliente puntual

1. Copiá esta carpeta entera (`index.html`, `styles.css`, y las imágenes
   que agregues) a un lugar aparte, específico para ese cliente.
2. Agregá dos imágenes en esa copia, con estos nombres exactos:
   - `logo.png` — el logo del negocio (cuadrado funciona mejor).
   - `foto.jpg` — una foto de fondo (el local, el equipo, algo
     horizontal y de buena resolución).
   - Si todavía no tenés las imágenes a mano, no pasa nada: la página
     se ve bien igual, sin logo ni foto de fondo, mientras las
     conseguís.
3. (Opcional) Abrí `index.html` y cambiá el texto "Nombre del negocio"
   por el nombre real, si querés que aparezca.
4. Subí los archivos (`index.html`, `styles.css`, `logo.png`,
   `foto.jpg`) al hosting donde apunta el dominio de ese cliente, en
   vez de la app.

## Para volver a activar al cliente

Simplemente reemplazá estos archivos por el despliegue real de la app
en ese mismo hosting/dominio — esta página no borra ni toca ningún dato
de la base, solo reemplaza lo que se ve en esa dirección web mientras
está.
