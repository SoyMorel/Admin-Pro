# Studio Reservas

## Arranque seguro

1. Instalar Node.js 20 o superior.
2. Ejecutar `npm install`.
3. Copiar `.env.example` a `.env`.
4. Definir `SESSION_SECRET`, `ADMIN_BOOTSTRAP_EMAIL` y `ADMIN_BOOTSTRAP_PASSWORD` con valores propios.
5. Para enviar correos reales, completar también `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` y `MAIL_FROM` en `.env`. Sin esto, el sistema avisará que el correo no está configurado y no fingirá que fue enviado.
6. Ejecutar `npm start` y abrir `http://localhost:3000`.

El primer usuario administrador se crea solo cuando la base está vacía y la contraseña se toma de `.env`. No se guarda en texto plano: se deriva con `scrypt` y salt aleatorio.

En desarrollo, el flujo de recuperación imprime el enlace temporal en la consola del servidor. En producción, conectar `deliverPasswordReset()` a un proveedor de correo transaccional sin registrar el token.

La persona que recupera su cuenta escribe su propio correo registrado en el panel. `SMTP_USER` es solamente el correo remitente del servidor y nunca se solicita al cliente.

## Estado de seguridad

El login, las sesiones, el logout, la recuperación, el rate limiting y la auditoría administrativa funcionan en el backend. La aplicación existente todavía conserva sus datos de negocio en `localStorage`; por tanto, turnos, stock, ventas y contenido no deben considerarse protegidos contra manipulación del navegador hasta migrarlos a tablas y endpoints del servidor. Esa migración es necesaria para cumplir autorización por registro y protección de datos en producción.
