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
