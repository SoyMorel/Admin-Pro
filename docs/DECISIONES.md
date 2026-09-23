# Decisiones — hardening pre-lanzamiento

Registro de decisiones tomadas de forma autónoma durante el hardening de
producción (rama `hardening-prelanzamiento`), con el porqué de cada una.
Regla general: ante ambigüedad, se elige la opción que **no rompa
`negocio-1`** (el único negocio con datos reales) aunque sea menos
elegante.

---

## Orden de trabajo y alcance

Las 16 tareas del pedido se ordenaron por riesgo real y dependencia, no
por el número de la lista original:

1. Infraestructura (rama, `.gitignore`, backup) — sin esto, nada más es
   seguro de intentar contra la base real.
2. Aislamiento de Storage (tarea 1) — el hallazgo más crítico: cualquier
   usuario con perfil puede pisar/borrar archivos de otro negocio hoy.
3. Registro abierto / `business_id` obligatorio en policies (tarea 2) —
   depende de tener bien la tarea 1 primero (mismo tipo de policy).
4. Alta de negocios protegida (tarea 3).
5. Origen permitido + dominios propios (tarea 4).
6. Rate limit en Postgres (tarea 5).
7. Reservas públicas seguras (tarea 6).
8. Datos privados expuestos (tarea 7).
9. XSS y cabeceras (tarea 8).
10. Fechas en UTC/timezone (tarea 9).
11. Resto (tema por marca, SEO, recordatorios, legal, operación, tests/CI,
    higiene) en el orden 10 a 16 original.

Motivo: las tareas 1-9 son agujeros de seguridad reales contra datos de
producción. Las tareas 10-16 son mejoras de producto/operación —
importantes, pero ninguna filtra datos de un negocio a otro si queda para
el final.

## Migraciones: aditivas vs. restrictivas — cómo se aplicaron

`npm run db:migrate` (= `node scripts/run-sql.mjs <archivo>`) se corrió a
mano, archivo por archivo, **solo** sobre las migraciones ADITIVAS nuevas
(0031 en adelante que no tengan el encabezado `-- APLICAR DESPUÉS DEL
DEPLOY`). Las RESTRICTIVAS quedaron creadas en el repo pero sin ejecutar.

**No se modificó `scripts/migrate-all.mjs`.** Ese script aplica TODOS los
`.sql` de la carpeta, en orden, sin distinguir aditiva de restrictiva — es
así a propósito, porque en un proyecto nuevo (un cliente que arranca de
cero, sin código viejo desplegado todavía) no hay ningún "código viejo"
que romper, así que aplicar todo de una es lo correcto ahí. El peligro es
solo para **este** despliegue puntual, que ya tiene código viejo corriendo
en producción. Por eso la protección real no está en el script sino en la
disciplina: `PASOS_MANUALES.md` deja explícito que no hay que correr
`npm run db:migrate:all` contra la base de producción hasta después del
deploy del código nuevo, y ahí sí, migración por migración, en el orden
documentado.

---

## Tarea 1 — Aislamiento de Storage por negocio

- `uploadPhoto()` (app.js) ahora sube a `<business_id>/<uuid>.jpg` en vez
  de `<uuid>.jpg` plano. Este cambio de código es seguro de desplegar ya
  mismo: la policy vieja de Storage no mira la carpeta, así que subir
  dentro de una subcarpeta sigue funcionando igual con el código de
  producción actual.
- Migración **0031** (aditiva, ya aplicada): `file_size_limit` de 2MB y
  `allowed_mime_types` jpeg/png en el bucket `photos`, como backstop del
  lado del servidor del mismo límite que ya exigía `validateImageFile()`
  del lado del cliente.
- Migración **0032** (restrictiva, sin aplicar — `APLICAR DESPUÉS DEL
  DEPLOY`): reemplaza la policy `"photos: staff write"` (cualquier
  usuario con perfil, sin mirar negocio ni carpeta) por 3 policies
  (insert/update/delete) que exigen admin del negocio Y que la primera
  carpeta de la ruta coincida con su `business_id`.
- **Decisión con impacto de producto, no solo de seguridad**: el pedido
  original dice explícitamente "con business_id no nulo y rol admin" —
  se implementó literal. Efecto real: un usuario con rol `employee` deja
  de poder subir/cambiar fotos (servicios, equipo, productos, portfolio,
  galería, logo) una vez aplicada la migración 0032. Hoy (antes de este
  cambio) cualquier usuario logueado podía hacerlo — no hay ningún
  chequeo de rol en la UI para estas acciones (solo 4 lugares de
  `app.js` chequean `userRole === "admin"`, todos en la pestaña
  Usuarios). Si algún negocio tiene empleados que suben fotos de
  servicios/equipo como parte de su trabajo normal, van a dejar de poder
  hacerlo apenas se aplique 0032. **Si eso no es lo que se quiere**, la
  corrección es sacar la línea `and role = 'admin'` de las 3 policies de
  0032 (deja `business_id` como único filtro) antes de aplicarla — no se
  tocó nada más de ese archivo para que ese cambio, si hace falta, sea
  un diff de una sola línea.
- Los archivos viejos (subidos sin carpeta) siguen legibles pero quedan
  inmutables para todos los tenants — ninguna policy nueva los cubre
  para escribir/borrar, ya que ningún business_id real coincide con "sin
  carpeta". No hace falta migrarlos: siguen funcionando porque las URLs
  guardadas en la base no cambian.

---
