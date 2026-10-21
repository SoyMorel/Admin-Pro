# Studio Reservas

Plataforma multi-tenant de turnos online para barberías/peluquerías —
sitio público de reserva + panel de administración, una sola base de
datos y un solo despliegue sirviendo a varios negocios (`business_id`
en cada tabla, aislado con Row Level Security de Postgres).

Ver `Contexto del proyecto.md` para una explicación completa de la
arquitectura, y `docs/DECISIONES.md`/`docs/PASOS_MANUALES.md` para el
estado de seguridad y los pasos de lanzamiento.

## Stack

- **Frontend**: HTML/CSS/JS planos — sin framework, sin build step.
  `index.html` + `app.js` + `styles.css`, compartidos por todos los
  negocios (la personalización por negocio es visual, no de código —
  ver `Contexto del proyecto.md`, sección 4).
- **Backend**: Node/Express (`server.js`), desplegado como función
  serverless en Netlify (`netlify/functions/api.mjs`) — también corre
  como servidor normal con `node server.js` para desarrollo local.
- **Base de datos**: Supabase (Postgres + Auth + Storage). Todo el
  esquema vive versionado en `supabase/migrations/*.sql`.

## Arranque local

1. Instalar Node.js 20 o superior, `npm install`.
2. Copiar `.env.example` a `.env` y completar las variables — mínimo
   `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE`,
   `SUPABASE_DB_URL`. El resto tiene comentarios explicando para qué
   sirve cada una.
3. Aplicar el esquema completo a la base:
   ```
   npm run db:migrate:all
   ```
   Recorre `supabase/migrations/*.sql` en orden con una sola conexión.
   Cada archivo es idempotente (volver a aplicarlos no rompe nada) —
   **excepto** los marcados `-- APLICAR DESPUÉS DEL DEPLOY` dentro del
   archivo, que son restrictivos a propósito y no deben aplicarse solos
   sin haber desplegado antes el código que los acompaña (ver
   `docs/PASOS_MANUALES.md`).
4. Crear el primer usuario administrador:
   ```
   npm run bootstrap
   ```
   Usa `ADMIN_BOOTSTRAP_EMAIL`/`ADMIN_BOOTSTRAP_PASSWORD` de `.env`.
   Para negocios siguientes, usar `npm run create-business` en vez de
   esto (ver más abajo).
5. `npm start` (o `npm run dev` para reinicio automático) y abrir
   `http://localhost:3000`.

## Scripts útiles

| Comando | Qué hace |
|---|---|
| `npm run db:migrate:all` | Aplica todas las migraciones en orden |
| `npm run db:migrate -- <archivo>` | Aplica una migración puntual |
| `npm run db:verify` | Chequea el estado real del esquema contra lo esperado |
| `npm run db:backup` | Exporta todas las tablas a JSON + lista el bucket de Storage, en `backups/` (no se sube a git) |
| `npm run create-business -- --name "..." --slug slug --email correo@x.com --plan mensual --paid-until AAAA-MM-DD` | Alta de un negocio nuevo (o `--plan vitalicio`), genera una contraseña fuerte y la muestra una vez |
| `npm run set-plan -- --slug slug --paid-until AAAA-MM-DD` | Carga un pago a mano. También `--plan mensual\|vitalicio` y `--status activo\|suspendido` |
| `npm run add-domain` | Conecta el dominio propio de un negocio y muestra los pasos de DNS |
| `npm run set-theme` | Carga el tema visual (paleta/logo/tipografía) de un negocio por slug |
| `npm run security-check` | Verifica el aislamiento entre negocios contra la base real, con negocios `zzz-` descartables |
| `npm run audit` | Chequeo de sintaxis de `server.js`/`app.js` |
| `npm test` | Tests unitarios (`node --test`) de las funciones puras |
| `npm run build` | Arma `dist/` para el despliegue estático (Netlify/Vercel) |

## Despliegue

Netlify (configurado en `netlify.toml`): `npm run build` arma `dist/`
con solo lo que debe quedar público — `server.js` y las migraciones
nunca se publican, corren aparte como función serverless. Ver
`docs/PASOS_MANUALES.md` para las variables de entorno que hay que
configurar en el panel de Netlify antes del primer deploy a
producción, y el orden exacto de migraciones restrictivas después.

## Estado de seguridad

Auditado y reforzado en una ronda de hardening pre-lanzamiento (ver
`docs/DECISIONES.md` para el detalle de cada cambio,
`docs/RIESGOS_RESIDUALES.md` para lo que quedó pendiente a propósito).
En resumen: aislamiento por negocio reforzado en Storage y en las
rutas públicas de reserva/alta de negocio, rate limiting real en
Postgres (compatible con el hosting serverless), origen permitido con
soporte de dominios propios, contraseñas mínimas de 12 caracteres en
todo el sistema.
