# Disponibilidad de turnos por peluquero + duración — Spec

Decisiones charladas y confirmadas con el usuario en conversación (2026-08-31),
antes de tocar código. Este doc es la referencia de "qué y por qué"; el plan
de implementación (`docs/superpowers/plans/2026-08-31-turnos-disponibilidad.md`)
es el "cómo, paso a paso".

## Problema

Hoy `renderTimeGrid()` (wizard público) y `renderWalkinTimeOptions()` (admin)
generan franjas fijas de 30 min y tachan una franja si **cualquier** turno
(de cualquier peluquero) cae justo en esa hora exacta. Dos bugs reales:

1. No mira duración: un turno de 60 min a las 10:00 solo bloquea 10:00, no
   10:30 — el sistema deja agendar otro turno que en la práctica se pisa.
2. No mira peluquero: un turno de CUALQUIER peluquero a las 10:00 bloquea esa
   hora para TODOS, incluso para un peluquero que en realidad está libre.

## Decisiones

1. **Guardar duración por turno.** `bookings` no guarda `duration` hoy — se
   agrega como columna, copiada del servicio al momento de reservar (mismo
   criterio que ya usan `service_title`/`price`: es una foto, no cambia si
   el servicio se edita después).

2. **Algoritmo de disponibilidad: solapamiento por peluquero.** Para
   fecha + peluquero + duración del servicio elegido: un horario candidato
   está libre si su rango `[inicio, inicio+duración)` no se solapa con
   ningún turno no-cancelado de ESE peluquero ese día, y si el turno entero
   entra antes del cierre. Se implementa como una función compartida
   (`getAvailableSlots`) que usan tanto el wizard público como el walk-in
   del admin — una sola fuente de verdad.

3. **"Cualquiera disponible" → asignación aleatoria.** Si el cliente no
   elige peluquero, un horario cuenta como libre si al menos un peluquero
   calificado (ver punto 5) está libre ahí. Al confirmar, se elige al azar
   entre los peluqueros libres en ese horario para ESE turno puntual.

4. **Horarios ocupados se ven grises, no desaparecen.** En vez de sacar la
   franja de la grilla, se muestra deshabilitada (mismo patrón que ya usa
   el `<select>` de horario del walk-in con `disabled` + "(ocupado)").

5. **Equipo ligado a Usuarios.** Un barbero solo puede cargarse a "Equipo de
   barberos" (Página principal) si ya existe como Usuario con
   `professional_name` cargado (`profiles.professional_name`, ya existe
   desde la migración 0009). El formulario deja de tener un campo de texto
   libre para el nombre — pasa a ser un desplegable poblado con los
   Usuarios elegibles (los que tienen `professional_name` y todavía no
   tienen ficha de equipo). Sin relación nueva en la base: se reutiliza
   `professional_name` como ya existía, solo se deja de confiar a ciegas y
   se fuerza a elegir de una lista real.

6. **Qué servicios da cada barbero.** Se agrega `team.service_ids uuid[]`
   (array de ids de `services`) — sin tabla intermedia, consistente con
   cómo está armado el resto del proyecto. El formulario de barbero suma
   una lista de checkboxes (uno por servicio existente). Esto alimenta el
   punto 2 y 3: al elegir un servicio en el wizard, solo se consideran
   peluqueros que lo tengan marcado.

7. **Constraint en la base contra la condición de carrera.** El filtrado
   del cliente (puntos 2-4) evita que alguien VEA un horario ocupado como
   libre, pero no evita que dos personas confirmen casi al mismo tiempo
   antes de que la lista se actualice. Se agrega un `EXCLUDE` constraint de
   Postgres (extensión `btree_gist`) sobre `(professional, rango de tiempo
   calculado desde date+time+duration)` que rechaza a nivel de base
   cualquier insert que se solape para el mismo peluquero — la garantía
   real, no solo la del cliente. El error de esa violación (código Postgres
   `23P01`) se atrapa en `confirmBooking()`/`saveWalkin()` y se muestra
   como un aviso amigable ("ese horario se acaba de ocupar, elegí otro"),
   no como un error genérico.

8. **El walk-in del empleado valida igual.** `saveWalkin()` usa la misma
   `getAvailableSlots()` y el mismo constraint de base — sin excepción para
   personal, ni carga "igual" pisando un turno existente.

## Fuera de alcance de este spec

- Mover la pestaña "Servicios" a Página principal — el usuario dijo
  explícitamente que no, queda como pestaña aparte.
- Cambiar el intervalo de 30 min entre franjas candidatas (se mantiene).
- Notificaciones o recordatorios automáticos — no se tocan acá.
