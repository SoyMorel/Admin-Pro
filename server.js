import "dotenv/config";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import helmet from "helmet";
import { createClient } from "@supabase/supabase-js";

// __dirname solo se usa para servir archivos estáticos en modo servidor
// real (ver app.listen() más abajo) — en Netlify/Vercel esas rutas ni se
// alcanzan (cada plataforma sirve los estáticos directo, sin pasar por
// esta función). Por eso alcanza con process.cwd() ahí: igual que con
// app.listen() más abajo, import.meta.url se rompe al empaquetarse para
// Netlify (queda vacío), así que ni se lo llama en ese caso.
const isServerless = Boolean(process.env.NETLIFY || process.env.VERCEL || process.env.LAMBDA_TASK_ROOT);
const __dirname = isServerless ? process.cwd() : path.dirname(fileURLToPath(import.meta.url));
const app = express();
const isProduction = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT || 3000);
const origin = process.env.APP_ORIGIN || `http://localhost:${port}`;
const ownHostname = new URL(origin).hostname;

// Validar variables de entorno críticas
if (!process.env.SUPABASE_URL) throw new Error("SUPABASE_URL required in .env");
if (!process.env.SUPABASE_ANON_KEY) throw new Error("SUPABASE_ANON_KEY required in .env");
if (!process.env.SUPABASE_SERVICE_ROLE) throw new Error("SUPABASE_SERVICE_ROLE required in .env");
if (isProduction && !origin.startsWith("https://")) throw new Error("APP_ORIGIN must use HTTPS in production");

// Cliente Supabase con la service role: todo lo que este archivo hace
// (verificar tokens, leer/escribir profiles, crear/borrar usuarios) es
// trabajo administrativo que ya pasó su propio chequeo de identidad, así
// que se hace con esta clave — RLS no aplica a service role.
const supabaseAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);

// Cliente con la clave anon, igual que el que arma app.js — lo usa
// POST /api/login para poder frenar intentos de fuerza bruta ANTES de
// preguntarle a Supabase (ver loginRateLimit): si el login siguiera
// yendo directo del navegador a Supabase Auth, como antes, este archivo
// no tendría forma de contarlos ni de frenarlos.
const supabaseAnon = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);

// Únicos roles válidos para un usuario dentro de un negocio.
const VALID_ROLES = ["admin", "employee"];

// code "email_exists" es el campo estructurado que manda Supabase Auth
// para esto — más confiable que buscar texto en el mensaje (el texto en
// inglés cambió de versión a versión del SDK; en algún punto pasó a decir
// "already been registered", no "already registered", y la comparación
// por texto dejaba de funcionar).
function isEmailAlreadyRegisteredError(err) {
  return err.code === "email_exists" || err.message.includes("already registered");
}

// Middleware
app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "32kb" }));
app.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

function sameOrigin(req, res, next) {
  const requestOrigin = req.get("origin");
  if (requestOrigin !== origin) return res.status(403).json({ error: "Origen no permitido" });
  next();
}

// Rate limiter mínimo en memoria, solo para POST /api/businesses (la única
// ruta pública sin autenticación de todo el server — sin esto es una
// fábrica sin límite de negocios/usuarios). No hay librería de rate
// limiting en las dependencias (package.json) y no se agrega una nueva
// para esto — un Map alcanza. Un solo proceso, un solo store: si esta app
// alguna vez corre multi-proceso/multi-instancia, este contador dejaría de
// ser compartido entre instancias y habría que pasar a un store externo
// (Redis, etc.) — aceptable por ahora.
const BUSINESS_SIGNUP_WINDOW_MS = 15 * 60 * 1000;
const BUSINESS_SIGNUP_MAX_REQUESTS = 5;
const businessSignupAttempts = new Map(); // ip -> [timestamps]

function businessSignupRateLimit(req, res, next) {
  const now = Date.now();
  const windowStart = now - BUSINESS_SIGNUP_WINDOW_MS;
  const attempts = (businessSignupAttempts.get(req.ip) || []).filter((t) => t > windowStart);

  if (attempts.length >= BUSINESS_SIGNUP_MAX_REQUESTS) {
    businessSignupAttempts.set(req.ip, attempts);
    return res.status(429).json({ error: "Demasiados intentos, esperá unos minutos y volvé a intentar" });
  }

  attempts.push(now);
  businessSignupAttempts.set(req.ip, attempts);
  next();
}

// Mismo criterio que arriba, pero para login — no había ningún freno acá
// porque el login llamaba directo a Supabase Auth desde el navegador
// (ver POST /api/login más abajo, que ahora lo reemplaza). Clave
// IP+correo, no solo IP: así un atacante no evade el límite probando
// muchas cuentas distintas desde la misma IP, y una sola cuenta no
// puede ser atacada en paralelo desde muchas IPs sin que ESA cuenta
// puntual también se frene.
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;
const loginAttempts = new Map(); // "ip|correo" -> [timestamps de intentos fallidos]

function loginRateLimit(req, res, next) {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const key = req.ip + "|" + email;
  const now = Date.now();
  const windowStart = now - LOGIN_WINDOW_MS;
  const attempts = (loginAttempts.get(key) || []).filter((t) => t > windowStart);
  loginAttempts.set(key, attempts);

  if (attempts.length >= LOGIN_MAX_ATTEMPTS) {
    return res.status(429).json({ error: "Demasiados intentos fallidos. Esperá unos minutos y volvé a intentar." });
  }
  next();
}

// Verificar token de Supabase Auth y obtener usuario
async function verifySupabaseToken(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Token de autorización requerido" });
  }

  const token = authHeader.substring(7);
  try {
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data.user) {
      return res.status(401).json({ error: "Token inválido" });
    }
    req.user = data.user;
    next();
  } catch (error) {
    return res.status(401).json({ error: "Error verificando token" });
  }
}

// Verificar que el usuario es admin
async function requireAdmin(req, res, next) {
  if (!req.user?.email) {
    return res.status(401).json({ error: "Usuario no autenticado" });
  }

  // Se usa supabaseAdmin (service role) porque este cliente no tiene la
  // sesión del usuario adjunta, así que RLS ("id = auth.uid()") no vería a
  // nadie logueado y bloquearía la consulta. El chequeo de identidad ya
  // pasó en verifySupabaseToken(); esto solo lee el rol para autorizar.
  const { data: profile, error } = await supabaseAdmin
    .from("profiles")
    .select("role, business_id")
    .eq("id", req.user.id)
    .single();

  if (error || !profile || profile.role !== "admin") {
    return res.status(403).json({ error: "Solo admins pueden acceder aquí" });
  }

  req.businessId = profile.business_id;
  next();
}

// ============================================================
// ALTA AUTOADMINISTRABLE DE NEGOCIO NUEVO
// ============================================================

// POST /api/login - Login con freno a fuerza bruta. Antes app.js llamaba
// directo a supabaseClient.auth.signInWithPassword() desde el navegador
// — funcionaba, pero ninguna protección de este archivo (ni siquiera
// verla pasar) aplicaba, porque el pedido nunca tocaba el servidor.
// Ahora pasa por acá primero: si ya gastó los intentos de la ventana,
// se corta antes de preguntarle nada a Supabase; si Supabase rechaza la
// contraseña, cuenta como un intento fallido más para esa combinación
// IP+correo. El login exitoso limpia el contador de esa clave.
app.post("/api/login", sameOrigin, loginRateLimit, async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "Email y contraseña requeridos" });
  }

  const key = req.ip + "|" + String(email).trim().toLowerCase();
  try {
    const { data, error } = await supabaseAnon.auth.signInWithPassword({ email, password });
    if (error) {
      const attempts = loginAttempts.get(key) || [];
      attempts.push(Date.now());
      loginAttempts.set(key, attempts);
      console.warn(`Login fallido para "${email}" desde ${req.ip} (intento ${attempts.length}/${LOGIN_MAX_ATTEMPTS})`);
      return res.status(401).json({ error: "Email o contraseña incorrectos" });
    }
    loginAttempts.delete(key);
    res.json({ session: data.session });
  } catch (error) {
    console.error("Error en login:", error);
    res.status(500).json({ error: "Error iniciando sesión" });
  }
});

// POST /api/businesses - Alta autoadministrable de un negocio nuevo:
// crea el negocio, el usuario y lo deja como admin de ESE negocio, en una
// sola operación. Pública a propósito (nadie tiene cuenta todavía en su
// primer uso) — sameOrigin sigue aplicando para que no se pueda llamar
// desde cualquier sitio externo.
app.post("/api/businesses", sameOrigin, businessSignupRateLimit, async (req, res) => {
  const { businessName, slug, email, password } = req.body;

  if (!businessName || !slug || !email || !password) {
    return res.status(400).json({ error: "businessName, slug, email y password requeridos" });
  }
  if (!/^[a-z0-9-]+$/.test(slug)) {
    return res.status(400).json({ error: "El slug solo puede tener minúsculas, números y guiones" });
  }
  if (password.length < 12 || password.length > 256) {
    return res.status(400).json({ error: "La contraseña debe tener 12-256 caracteres" });
  }

  try {
    const { data: existing } = await supabaseAdmin.from("businesses").select("id").eq("slug", slug).maybeSingle();
    if (existing) {
      return res.status(409).json({ error: "Ese slug ya está en uso, elegí otro" });
    }

    const { data: business, error: businessError } = await supabaseAdmin
      .from("businesses")
      .insert({ name: businessName, slug })
      .select()
      .single();
    if (businessError) throw businessError;

    const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email, password, email_confirm: true,
    });
    if (createError) {
      await supabaseAdmin.from("businesses").delete().eq("id", business.id);
      if (isEmailAlreadyRegisteredError(createError)) {
        return res.status(409).json({ error: "El correo ya está registrado" });
      }
      throw createError;
    }

    const { error: updateError } = await supabaseAdmin
      .from("profiles")
      .update({ role: "admin", business_id: business.id })
      .eq("id", newUser.user.id);
    if (updateError) throw updateError;

    res.status(201).json({
      business: { id: business.id, slug: business.slug },
      user: { id: newUser.user.id, email: newUser.user.email },
    });
  } catch (error) {
    console.error("Error creando negocio:", error);
    res.status(500).json({ error: "Error creando el negocio" });
  }
});

// ============================================================
// RUTAS DE ADMINISTRACIÓN DE USUARIOS (Plan 3)
// ============================================================

// GET /api/admin/users - Listar todos los usuarios
// Sin sameOrigin acá a propósito: los navegadores no mandan header
// Origin en un GET del mismo sitio, así que exigirlo rechazaba esta
// ruta con 403 incluso para el uso normal (la pestaña Usuarios nunca
// cargaba). GET no es un blanco de CSRF (no cambia nada), y el chequeo
// real sigue siendo el token — verifySupabaseToken ya exige un Bearer
// válido antes de llegar acá.
app.get("/api/admin/users", verifySupabaseToken, requireAdmin, async (req, res) => {
  try {
    const { data: profiles, error: profilesError } = await supabaseAdmin
      .from("profiles")
      .select("id, email, role, professional_name, created_at")
      .eq("business_id", req.businessId)
      .order("created_at", { ascending: false });

    if (profilesError) throw profilesError;

    res.json(profiles || []);
  } catch (error) {
    console.error("Error listando usuarios:", error);
    res.status(500).json({ error: "Error listando usuarios" });
  }
});

// POST /api/admin/users - Crear nuevo usuario
app.post("/api/admin/users", sameOrigin, verifySupabaseToken, requireAdmin, async (req, res) => {
  const { email, role, professionalName } = req.body;

  if (!email || !role) {
    return res.status(400).json({ error: "email y role requeridos" });
  }

  if (!VALID_ROLES.includes(role)) {
    return res.status(400).json({ error: "role debe ser 'admin' o 'employee'" });
  }

  try {
    // inviteUserByEmail crea la cuenta SIN contraseña y le manda un mail
    // con un link mágico (usa el SMTP configurado en Supabase) — el
    // empleado la elige él mismo al entrar por ese link, en vez de que el
    // dueño le tenga que decir una por WhatsApp. redirectTo sin "#": ver
    // el comentario en requestPasswordReset (app.js) sobre el doble hash.
    const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.inviteUserByEmail(email, {
      redirectTo: origin + "/",
    });

    if (createError) {
      if (isEmailAlreadyRegisteredError(createError)) {
        return res.status(409).json({ error: "El correo ya está registrado" });
      }
      throw createError;
    }

    // El trigger en la BD crea automáticamente el row en profiles,
    // pero aseguramos que el role sea el correcto. profiles no tiene
    // política de UPDATE para nadie (a propósito, ver Plan 1) — solo
    // service role puede escribir acá.
    const { error: updateError } = await supabaseAdmin
      .from("profiles")
      .update({ role, professional_name: professionalName || null, business_id: req.businessId })
      .eq("id", newUser.user.id);

    if (updateError) throw updateError;

    res.status(201).json({
      user: {
        id: newUser.user.id,
        email: newUser.user.email,
        role,
        professionalName: professionalName || null,
      },
    });
  } catch (error) {
    console.error("Error creando usuario:", error);
    res.status(500).json({ error: "Error creando usuario" });
  }
});

// PATCH /api/admin/users/:userId - Cambiar role de un usuario
app.patch("/api/admin/users/:userId", sameOrigin, verifySupabaseToken, requireAdmin, async (req, res) => {
  const { userId } = req.params;
  const { role } = req.body;

  if (!role || !VALID_ROLES.includes(role)) {
    return res.status(400).json({ error: "role debe ser 'admin' o 'employee'" });
  }

  try {
    const { data: target, error: targetError } = await supabaseAdmin
      .from("profiles").select("business_id, role").eq("id", userId).single();
    if (targetError || !target || target.business_id !== req.businessId) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }

    // Si esto le saca el rol de admin al último admin que le queda al
    // negocio, nadie se queda para poder administrar usuarios nunca más
    // — no importa si es el propio usuario cambiándose a sí mismo u otro
    // admin cambiándoselo a él. Se bloquea solo en ese caso puntual: con
    // 2+ admins, cualquiera de ellos se puede cambiar de rol sin drama.
    if (target.role === "admin" && role !== "admin") {
      const { count, error: countError } = await supabaseAdmin
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("business_id", req.businessId)
        .eq("role", "admin");
      if (countError) throw countError;
      if (count <= 1) {
        return res.status(400).json({ error: "Agregá otro admin para poder cambiarle el rol a este usuario" });
      }
    }

    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ role })
      .eq("id", userId);

    if (error) throw error;

    res.json({ message: "Role actualizado" });
  } catch (error) {
    console.error("Error actualizando role:", error);
    res.status(500).json({ error: "Error actualizando role" });
  }
});

// DELETE /api/admin/users/:userId - Eliminar un usuario
app.delete("/api/admin/users/:userId", sameOrigin, verifySupabaseToken, requireAdmin, async (req, res) => {
  const { userId } = req.params;

  try {
    const { data: target, error: targetError } = await supabaseAdmin
      .from("profiles").select("business_id, role").eq("id", userId).single();
    if (targetError || !target || target.business_id !== req.businessId) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }

    // Mismo criterio que en PATCH: borrar al último admin que le queda
    // al negocio deja a nadie con permiso para volver a administrar
    // usuarios — se bloquea solo en ese caso, sea quien sea el que lo
    // pida. Con 2+ admins, borrar a cualquiera de ellos es seguro.
    if (target.role === "admin") {
      const { count, error: countError } = await supabaseAdmin
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("business_id", req.businessId)
        .eq("role", "admin");
      if (countError) throw countError;
      if (count <= 1) {
        return res.status(400).json({ error: "Agregá otro admin para poder eliminar este usuario" });
      }
    }

    const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (error) throw error;

    res.json({ message: "Usuario eliminado" });
  } catch (error) {
    console.error("Error eliminando usuario:", error);
    res.status(500).json({ error: "Error eliminando usuario" });
  }
});

// ============================================================
// RUTAS PÚBLICAS
// ============================================================

// index: false — sin esto, express.static sirve index.html automático
// para "/" ANTES de que el catch-all de abajo pueda correr, así que la
// resolución por dominio propio (Host header) nunca llegaría a
// ejecutarse para la ruta raíz, justo el caso más importante (la raíz
// es exactamente donde entra un visitante desde el dominio propio ya
// conectado de un negocio). El catch-all de abajo sigue sirviendo
// index.html como default de todas formas, así que el comportamiento
// para el resto de los archivos estáticos no cambia.
app.use(express.static(__dirname, { extensions: ["html"], index: false }));

// Páginas personalizadas por negocio (ver docs/superpowers — pendiente
// "Página propia por negocio"): un negocio con diseño a medida tiene su
// propio index.html + styles.css bajo custom-pages/<slug>/, servidos acá
// como estáticos aparte del resto — nunca se mezclan con el index.html
// ni el styles.css compartidos. app.js SIEMPRE se sigue cargando desde
// la raíz (/app.js), igual para todos los negocios: el motor nunca se
// duplica, solo cambia la piel.
app.use("/custom-pages", express.static(path.join(__dirname, "custom-pages")));

// Resuelve a qué negocio corresponde este pedido, para decidir si tiene
// una página propia. Dos formas, en este orden:
// 1. Dominio propio del cliente ya conectado (Host header distinto del
//    dominio principal de la app) — se busca en businesses.custom_domain.
// 2. Si no, el primer segmento de la ruta (/negocio-1/... -> "negocio-1"),
//    igual que resolveBusinessFromUrl() (app.js) del lado del cliente.
// Sin negocio resuelto (ruta raíz sin dominio propio, ej. la landing de
// la app en sí), devuelve null y se sirve el index.html compartido.
async function resolveSlugForRequest(req) {
  if (req.hostname && req.hostname !== ownHostname) {
    const { data } = await supabaseAdmin
      .from("businesses")
      .select("slug")
      .eq("custom_domain", req.hostname)
      .maybeSingle();
    if (data?.slug) return data.slug;
  }
  const [firstSegment] = req.path.split("/").filter(Boolean);
  return firstSegment || null;
}

// Rutas públicas tipo /<slug-del-negocio>: no son un archivo real ni una
// ruta de API, son la SPA sirviendo el sitio público de un negocio
// específico — resolveBusinessFromUrl() (app.js) decide qué negocio
// mostrar leyendo el primer segmento de la URL (o el dominio propio, del
// lado del cliente). Cualquier GET que no matcheó ya un archivo estático
// real y no tiene extensión (no es un típo de archivo perdido) cae acá.
app.get(/^(?!\/api\/).*/, async (req, res, next) => {
  if (path.extname(req.path)) return next();
  const slug = await resolveSlugForRequest(req);
  // El slug del segmento de ruta viene directo de lo que pidió el
  // visitante — antes de usarlo para armar una ruta de archivo, se
  // valida con el mismo patrón que ya exige POST /api/businesses al dar
  // de alta un negocio (minúsculas, números, guiones). Cualquier otra
  // cosa (intentos de path traversal tipo "..", barras codificadas,
  // etc.) simplemente no matchea y cae al index.html compartido.
  if (slug && /^[a-z0-9-]+$/.test(slug)) {
    const customIndex = path.join(__dirname, "custom-pages", slug, "index.html");
    if (existsSync(customIndex)) return res.sendFile(customIndex);
  }
  res.sendFile(path.join(__dirname, "index.html"));
});

// Nada por encima matcheó: la ruta no existe. Las de /api/ devuelven JSON
// (son llamadas de fetch, no navegación de página); todo lo demás recibe
// la página 404 con estética propia, con el status code real (no 200).
app.use((req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({ error: "Ruta no encontrada" });
  }
  res.status(404).sendFile(path.join(__dirname, "404.html"));
});

// Exportar la app en vez de solo escuchar acá adentro: en Netlify/Vercel
// nadie corre "node server.js" directo — cada plataforma importa esta
// misma app y la envuelve con su propio adaptador de función serverless
// (ver netlify/functions/api.mjs y api/[...path].js). app.listen() abajo
// solo se ejecuta fuera de esas plataformas — así el comportamiento
// local (y en un host tipo Render/VPS) no cambia en nada.
//
// NETLIFY y VERCEL son variables de entorno que esas plataformas
// definen solas, tanto al armar el build como al correr la función —
// no hace falta configurar nada a mano. La comparación anterior
// (import.meta.url contra process.argv[1]) se rompía apenas Netlify
// empaquetaba este archivo para correr como función (adentro de ese
// paquete, process.argv[1] ya no es la ruta real del archivo), tirando
// el error 502 que viste recién.
export default app;

if (!isServerless) {
  app.listen(port, () => {
    console.log(`✅ Studio Reservas running at ${origin}`);
    console.log(`✅ Supabase Auth integrado`);
    console.log(`✅ Rutas de administración de usuarios en /api/admin/users`);
  });
}

