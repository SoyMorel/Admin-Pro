import "dotenv/config";
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHash, timingSafeEqual } from "node:crypto";
import express from "express";
import helmet from "helmet";
import { createClient } from "@supabase/supabase-js";
import { createBusiness, isEmailAlreadyRegisteredError } from "./scripts/lib/provisioning.mjs";
import { buildAllowedOriginsSet, isOriginAllowed } from "./scripts/lib/origin-allowlist.mjs";
import { restoreDemo } from "./scripts/lib/demo.mjs";
import { isDemoMode, applyDemoModeHtml, DEMO_ROBOTS_TXT } from "./scripts/lib/demo-mode.mjs";
import { dateKeyInTz, timeInTz, addDaysToKey } from "./scripts/lib/dates.mjs";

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
// Modo prueba del deploy demo (ver scripts/lib/demo-mode.mjs). Solo se
// activa con DEMO_MODE=true en el entorno del sitio demo.
const DEMO_MODE = isDemoMode(process.env);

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

// Middleware
app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "32kb" }));
app.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (DEMO_MODE) res.setHeader("X-Robots-Tag", "noindex, nofollow");
  next();
});

// Antes comparaba contra un único APP_ORIGIN — eso rechazaba el login
// desde el dominio propio ya conectado de cualquier cliente (nunca
// entraba en la comparación). Ahora es una allowlist: APP_ORIGIN +
// ALLOWED_ORIGINS (env, separada por comas, para otros orígenes fijos
// que hagan falta) + "https://<custom_domain>" y su variante "www." de
// cada negocio en la base — con caché en memoria de 60 segundos, para
// no consultar la base en cada pedido.
const ORIGIN_CACHE_MS = 60_000;
let originsCache = {
  expiresAt: 0,
  set: buildAllowedOriginsSet({ appOrigin: origin, allowedOriginsEnv: process.env.ALLOWED_ORIGINS, customDomains: [] }),
};

async function refreshAllowedOrigins() {
  try {
    const { data, error } = await supabaseAdmin
      .from("businesses")
      .select("custom_domain")
      .not("custom_domain", "is", null);
    if (error) throw error;
    originsCache = {
      expiresAt: Date.now() + ORIGIN_CACHE_MS,
      set: buildAllowedOriginsSet({
        appOrigin: origin,
        allowedOriginsEnv: process.env.ALLOWED_ORIGINS,
        customDomains: (data || []).map((r) => r.custom_domain),
      }),
    };
  } catch (err) {
    console.error("No se pudo refrescar la lista de dominios propios, se sigue usando la anterior:", err.message);
    // No se pisa el set ya cacheado (puede tener dominios propios
    // válidos de antes) — solo se reintenta pronto en vez de esperar
    // los 60s completos.
    originsCache.expiresAt = Date.now() + 5000;
  }
}

async function sameOrigin(req, res, next) {
  if (Date.now() >= originsCache.expiresAt) await refreshAllowedOrigins();
  if (!isOriginAllowed(req.get("origin"), originsCache.set)) {
    return res.status(403).json({ error: "Origen no permitido" });
  }
  next();
}

// Compara dos strings sin filtrar por timing cuánto coinciden — hashea
// las dos a un largo fijo (sha256) antes de comparar, así timingSafeEqual
// nunca recibe buffers de largo distinto (que tira una excepción en vez
// de comparar) y ninguna medición de tiempo de respuesta puede servir
// para adivinar el token letra por letra.
function timingSafeEqualStrings(a, b) {
  const hashA = createHash("sha256").update(String(a)).digest();
  const hashB = createHash("sha256").update(String(b)).digest();
  return timingSafeEqual(hashA, hashB);
}

// POST /api/businesses queda cerrada por defecto: hoy el alta de negocio
// autoadministrado no se usa (el operador da de alta a mano, ver
// scripts/create-business.mjs) — el botón está oculto en el sitio a
// propósito (ver Contexto del proyecto.md), pero la ruta HTTP seguía
// respondiendo para cualquiera que la llamara directo. Sin
// PROVISION_TOKEN configurado en el entorno, la ruta responde 404 (como
// si no existiera) en vez de 403 — así no delata ni que la ruta existe.
// Si en algún momento se quiere reabrir el autoregistro público de
// verdad, sacar este middleware de la ruta alcanza.
function requireProvisionToken(req, res, next) {
  const expected = process.env.PROVISION_TOKEN;
  // En el deploy demo nadie da de alta negocios, con o sin token.
  if (!expected || DEMO_MODE) return res.status(404).json({ error: "Ruta no encontrada" });
  const provided = req.get("x-provision-token") || "";
  if (!timingSafeEqualStrings(provided, expected)) {
    return res.status(404).json({ error: "Ruta no encontrada" });
  }
  next();
}

// Rate limiting vía Postgres (check_rate_limit, migración 0034) en vez
// de un Map en memoria: Netlify corre cada pedido en una instancia de
// función potencialmente nueva, así que un contador en memoria de
// proceso casi nunca persiste entre pedidos reales — el límite dejaba
// de contar de verdad. La función de la base es atómica (un solo
// INSERT ... ON CONFLICT), así que es segura ante pedidos concurrentes.
//
// Simplificación deliberada respecto del límite viejo: antes solo
// contaba intentos de login FALLIDOS; ahora cuenta cualquier intento
// (se llama antes de preguntarle a Supabase Auth), porque la función
// atómica está pensada para incrementar siempre que se la llama, no
// para "contar solo a veces" — hacerlo distinto rompería la atomicidad
// que pide la Tarea 5. Efecto práctico: alguien que se equivoca de
// contraseña y después entra bien sigue contando ese último intento
// exitoso contra el límite de 5 cada 15 minutos, igual que los
// fallidos. Ver docs/DECISIONES.md, Tarea 5, para el detalle.
async function checkRateLimit(key, max, windowSeconds) {
  const { data, error } = await supabaseAdmin.rpc("check_rate_limit", {
    p_key: key,
    p_max: max,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    // Sin datos personales en el log: ni la key (trae IP/correo) ni el
    // body del pedido, solo el mensaje de error de Postgres.
    console.error("Error consultando el limitador de intentos:", error.message);
    return null; // null = "no se pudo verificar" — cada caller decide qué hacer
  }
  return data;
}

const BUSINESS_SIGNUP_WINDOW_S = 15 * 60;
const BUSINESS_SIGNUP_MAX_REQUESTS = 5;

// Fail-open: si falla la consulta del limitador, se deja pasar el
// pedido. Esta ruta ya tiene una defensa mucho más fuerte e
// independiente del limitador (el token de PROVISION_TOKEN, Tarea 3) —
// que un Supabase con problemas transitorios bloquee TODO el alta de
// negocios (incluida la del propio operador) es peor que dejar pasar
// unos pocos pedidos de más mientras dura el problema.
async function businessSignupRateLimit(req, res, next) {
  const allowed = await checkRateLimit(`signup:${req.ip}`, BUSINESS_SIGNUP_MAX_REQUESTS, BUSINESS_SIGNUP_WINDOW_S);
  if (allowed === false) {
    return res.status(429).json({ error: "Demasiados intentos, esperá unos minutos y volvé a intentar" });
  }
  next();
}

// Clave IP+correo, no solo IP: así un atacante no evade el límite
// probando muchas cuentas distintas desde la misma IP, y una sola
// cuenta no puede ser atacada en paralelo desde muchas IPs sin que ESA
// cuenta puntual también se frene.
//
// Fail-open, mismo criterio que arriba: Supabase Auth tiene sus propias
// protecciones internas independientes de este limitador — que se
// caiga la consulta del limitador no debería tumbar el login de los 50
// negocios.
const LOGIN_WINDOW_S = 15 * 60;
const LOGIN_MAX_ATTEMPTS = 5;

async function loginRateLimit(req, res, next) {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const allowed = await checkRateLimit(`login:${req.ip}:${email}`, LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_S);
  if (allowed === false) {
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
// Ahora pasa por acá primero: si ya gastó los intentos de la ventana
// (loginRateLimit, contra Postgres), se corta antes de preguntarle nada
// a Supabase.
app.post("/api/login", sameOrigin, loginRateLimit, async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "Email y contraseña requeridos" });
  }

  try {
    const { data, error } = await supabaseAnon.auth.signInWithPassword({ email, password });
    if (error) {
      console.warn(`Login fallido desde ${req.ip}`);
      return res.status(401).json({ error: "Email o contraseña incorrectos" });
    }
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
app.post("/api/businesses", requireProvisionToken, sameOrigin, businessSignupRateLimit, async (req, res) => {
  const { businessName, slug, email, password } = req.body;
  try {
    const result = await createBusiness(supabaseAdmin, { businessName, slug, email, password });
    res.status(201).json(result);
  } catch (error) {
    if (error.code === "VALIDATION") return res.status(400).json({ error: error.message });
    if (error.code === "SLUG_TAKEN" || error.code === "EMAIL_TAKEN") {
      return res.status(409).json({ error: error.message });
    }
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
app.get("/api/admin/users", verifySupabaseToken, requireAdmin, denyOnDemo, async (req, res) => {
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
app.post("/api/admin/users", sameOrigin, verifySupabaseToken, requireAdmin, denyOnDemo, async (req, res) => {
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
app.patch("/api/admin/users/:userId", sameOrigin, verifySupabaseToken, requireAdmin, denyOnDemo, async (req, res) => {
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
app.delete("/api/admin/users/:userId", sameOrigin, verifySupabaseToken, requireAdmin, denyOnDemo, async (req, res) => {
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
// DEMO PÚBLICO (negocio con is_demo = true, migración 0046)
// ============================================================

// ¿El negocio del admin es el demo? Se lee siempre de la base (nunca de
// lo que mande el navegador).
async function isDemoBusiness(businessId) {
  const { data, error } = await supabaseAdmin.from("businesses").select("is_demo").eq("id", businessId).maybeSingle();
  if (error) throw error;
  return Boolean(data?.is_demo);
}

// En el demo nadie crea, cambia ni borra usuarios (el usuario de las
// vendedoras es admin, pero no puede tocar las cuentas). Fail-closed: si
// no se puede verificar, no se deja pasar.
async function denyOnDemo(req, res, next) {
  try {
    if (await isDemoBusiness(req.businessId)) {
      return res.status(403).json({ error: "En el demo no se pueden administrar usuarios" });
    }
    next();
  } catch (error) {
    console.error("Error verificando negocio demo:", error.message);
    res.status(500).json({ error: "No se pudo verificar el negocio" });
  }
}

// POST /api/demo/restore - Botón "Restaurar demo" del panel. Solo un
// admin del propio negocio demo; la base vuelve a negarse si el negocio
// no tiene la marca (demo_restore). Límite: 5 cada 15 minutos por
// negocio, fail-closed (restaurar borra y recarga todo el negocio).
app.post("/api/demo/restore", sameOrigin, verifySupabaseToken, requireAdmin, async (req, res) => {
  try {
    if (!(await isDemoBusiness(req.businessId))) {
      return res.status(403).json({ error: "Solo el negocio demo se puede restaurar" });
    }
    const allowed = await checkRateLimit(`demo-restore:${req.businessId}`, 5, 15 * 60);
    if (allowed !== true) {
      return res.status(429).json({ error: "Demasiadas restauraciones seguidas, esperá unos minutos" });
    }
    const result = await restoreDemo(supabaseAdmin, req.businessId);
    res.json({ message: "Demo restaurado", ...result });
  } catch (error) {
    console.error("Error restaurando demo:", error.message);
    res.status(500).json({ error: "No se pudo restaurar el demo" });
  }
});

// ============================================================
// RESERVA PÚBLICA SEGURA
// ============================================================
//
// Antes, el formulario de reserva insertaba directo en "bookings" desde
// el navegador con la clave anon (policy "bookings: public insert") —
// cualquiera podía mandar el precio y la duración que quisiera (el
// navegador es territorio del visitante, no del negocio), sin límite de
// cuántas reservas por teléfono, sin captcha, sin honeypot. Esta ruta
// reemplaza ese insert directo: valida todo del lado del servidor y
// solo usa como "verdad" lo que ya está guardado en la base (precio y
// duración salen de "services", nunca del pedido).
//
// La migración que le saca a "anon" el permiso de insertar directo es
// RESTRICTIVA y separada (0036) — hasta que ese revoke se aplique
// (después del deploy de este endpoint + el cambio de app.js que lo
// usa), las dos formas de reservar conviven sin problema.

const BOOKING_MAX_DAYS_AHEAD = 90; // ventana razonable, ajustable acá
const MAX_PENDING_BOOKINGS_PER_PHONE_PER_DAY = 3;

function isValidBookingTime(t) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(t || ""));
}
function isValidClientName(name) {
  return typeof name === "string" && name.trim().length >= 2 && name.trim().length <= 80;
}
function isValidClientPhone(phone) {
  return typeof phone === "string" && /^[0-9+\-\s()]{6,20}$/.test(phone.trim());
}

// Sin TURNSTILE_SECRET configurado, se sigue sin captcha (aviso en el
// log, no error) — así el formulario de reserva no se rompe en ningún
// negocio mientras no se configure. Con la variable puesta, un token
// ausente o inválido rechaza la reserva.
async function verifyTurnstile(token, ip) {
  if (!process.env.TURNSTILE_SECRET) return { ok: true, checked: false };
  if (!token) return { ok: false, checked: true };
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET, response: token, remoteip: ip }),
    });
    const data = await response.json();
    return { ok: Boolean(data.success), checked: true };
  } catch (err) {
    console.error("Error verificando Turnstile:", err.message);
    return { ok: false, checked: true }; // fail-closed: sin poder verificar, no se confía
  }
}

app.post("/api/public/bookings", sameOrigin, async (req, res) => {
  const {
    businessId, serviceId, professional, date, time,
    clientName, clientPhone, turnstileToken,
    website, // honeypot — un campo que ningún humano llena
  } = req.body || {};

  if (website) {
    // Se responde como si hubiera funcionado, sin crear nada — no le
    // da a un bot la señal de "te detecté" para que no ajuste su script.
    console.warn(`Honeypot de reserva pública activado desde ${req.ip}`);
    return res.status(201).json({ id: null });
  }

  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!businessId || !UUID_RE.test(businessId) || !serviceId || !date || !time || !clientName || !clientPhone) {
    return res.status(400).json({ error: "Faltan datos de la reserva" });
  }
  if (!isValidClientName(clientName)) return res.status(400).json({ error: "Nombre inválido" });
  if (!isValidClientPhone(clientPhone)) return res.status(400).json({ error: "Teléfono inválido" });
  if (!isValidBookingTime(time)) return res.status(400).json({ error: "Horario inválido" });

  // Modo prueba: la reserva se simula. Se responde antes de tocar la base
  // (ni la reserva ni el contador de intentos, que guarda la IP).
  if (DEMO_MODE) return res.status(201).json({ id: null, simulated: true });

  // Fail-CLOSED acá, a diferencia de login/alta de negocio (Tarea 5):
  // esta es la única ruta pública sin ningún otro freno de identidad —
  // si no se puede consultar el limitador, es más seguro rechazar el
  // pedido que dejar pasar reservas sin ninguna protección.
  const rateOk = await checkRateLimit(`booking:${req.ip}`, 10, 60);
  if (rateOk !== true) {
    return res.status(429).json({ error: "Demasiadas reservas seguidas, esperá un momento" });
  }

  const turnstile = await verifyTurnstile(turnstileToken, req.ip);
  if (!turnstile.checked) {
    console.warn("TURNSTILE_SECRET no configurado — reserva pública sin captcha");
  }
  if (turnstile.checked && !turnstile.ok) {
    return res.status(400).json({ error: "No se pudo verificar que sos una persona, recargá la página e intentá de nuevo" });
  }

  try {
    const { data: business } = await supabaseAdmin.from("businesses").select("id, timezone").eq("id", businessId).maybeSingle();
    if (!business) return res.status(404).json({ error: "Negocio no encontrado" });

    // Plan al día (criterio único en la base: business_billing_core, ver
    // migración 0037). Fail-OPEN a propósito: si la consulta falla, la
    // reserva sigue — un problema técnico momentáneo no debe cortarle las
    // reservas a un negocio que sí pagó; el cobro no es una barrera de
    // seguridad.
    const { data: isCurrent, error: billingError } = await supabaseAdmin.rpc("business_is_current", {
      p_business_id: business.id,
    });
    if (billingError) {
      console.error("No se pudo verificar el plan del negocio:", billingError.message);
    } else if (!isCurrent) {
      return res.status(403).json({
        error: "Este local no está tomando reservas online por el momento. Comunicate directamente con ellos.",
      });
    }

    const { data: service } = await supabaseAdmin
      .from("services")
      .select("id, title, category, price, duration")
      .eq("id", serviceId)
      .eq("business_id", business.id)
      .maybeSingle();
    if (!service) return res.status(400).json({ error: "Servicio no válido" });
    const duration = service.duration >= 5 && service.duration <= 480 ? service.duration : 30;

    // "Hoy" y "ahora" en la zona del negocio: el servidor de Netlify corre
    // en UTC, así que antes, de 21 a 24 hs de Argentina, una reserva para
    // esa misma noche se rechazaba como "Fecha inválida".
    const now = new Date();
    const today = dateKeyInTz(now, business.timezone);
    const bookingDate = new Date(`${date}T12:00:00Z`);
    if (Number.isNaN(bookingDate.getTime()) || bookingDate.toISOString().slice(0, 10) !== date || date < today) {
      return res.status(400).json({ error: "Fecha inválida" });
    }
    if (date > addDaysToKey(today, BOOKING_MAX_DAYS_AHEAD)) {
      return res.status(400).json({ error: "Esa fecha está demasiado lejos, elegí una más cercana" });
    }
    if (date === today && time <= timeInTz(now, business.timezone)) {
      return res.status(400).json({ error: "Ese horario ya pasó" });
    }

    let finalProfessional = professional && professional !== "Cualquiera disponible" ? String(professional) : null;
    if (finalProfessional) {
      const { data: teamMember } = await supabaseAdmin
        .from("team")
        .select("id, service_ids")
        .eq("business_id", business.id)
        .eq("name", finalProfessional)
        .maybeSingle();
      if (!teamMember) return res.status(400).json({ error: "Profesional no válido" });
      if (teamMember.service_ids?.length && !teamMember.service_ids.includes(service.id)) {
        return res.status(400).json({ error: "Ese profesional no hace ese servicio" });
      }
    } else {
      const { data: allTeam } = await supabaseAdmin.from("team").select("name, service_ids").eq("business_id", business.id);
      const qualified = (allTeam || [])
        .filter((t) => !t.service_ids?.length || t.service_ids.includes(service.id))
        .map((t) => t.name);
      if (!qualified.length) return res.status(400).json({ error: "No hay profesionales disponibles para ese servicio" });
      finalProfessional = qualified[Math.floor(Math.random() * qualified.length)];
      // Si el elegido al azar tiene un conflicto de horario, el
      // constraint de la base (bookings_no_overlap) lo rechaza igual
      // que si lo hubiera elegido el visitante — se maneja más abajo.
    }

    const { count: pendingCount } = await supabaseAdmin
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id)
      .eq("client_phone", clientPhone.trim())
      .eq("date", date)
      .eq("status", "pendiente");
    if ((pendingCount || 0) >= MAX_PENDING_BOOKINGS_PER_PHONE_PER_DAY) {
      return res.status(429).json({ error: "Ya tenés reservas pendientes para ese día" });
    }

    const { data: booking, error: insertError } = await supabaseAdmin
      .from("bookings")
      .insert({
        business_id: business.id,
        service_id: service.id,
        service_title: service.title,
        category: service.category,
        price: service.price,
        duration,
        date,
        time,
        professional: finalProfessional,
        client_name: clientName.trim().slice(0, 80),
        client_phone: clientPhone.trim().slice(0, 20),
        status: "pendiente",
        type: "client",
      })
      .select("id")
      .single();

    if (insertError) {
      // 23P01 = exclusion_violation — bookings_no_overlap (migración
      // 0011/0020) ya frena, a nivel de base, dos reservas superpuestas
      // para el mismo profesional aunque lleguen casi al mismo tiempo.
      // No hace falta un índice único nuevo: este ya cumple esa función.
      if (insertError.code === "23P01") {
        return res.status(409).json({ error: "Ese horario se acaba de ocupar, elegí otro" });
      }
      // La base no acepta reservas públicas en el negocio demo (0047).
      if (insertError.code === "42501") {
        return res.status(403).json({ error: "Este es un negocio de demostración: no toma reservas reales" });
      }
      throw insertError;
    }

    res.status(201).json({ id: booking.id });
  } catch (error) {
    console.error("Error creando reserva pública:", error.message);
    res.status(500).json({ error: "No se pudo completar la reserva, intentá de nuevo" });
  }
});

// GET /api/health — para monitoreo externo (UptimeRobot, Netlify
// alerts, lo que sea). Sin datos sensibles: solo confirma que el
// servidor puede hablar con Supabase. Sin autenticación a propósito
// (un monitor externo no tiene ni debería tener credenciales).
app.get("/api/health", async (req, res) => {
  try {
    const { error } = await supabaseAdmin.from("businesses").select("id").limit(1);
    if (error) throw error;
    res.json({ status: "ok" });
  } catch (error) {
    console.error("Health check falló:", error.message);
    res.status(503).json({ status: "error" });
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
// Modo prueba en el servidor local (en Netlify esto lo hace el build, ver
// scripts/build-static.mjs): las páginas salen con noindex + la señal que
// lee app.js, y robots.txt bloquea todo.
function sendPage(res, file, status = 200) {
  if (!DEMO_MODE) return res.status(status).sendFile(file);
  res.status(status).type("html").send(applyDemoModeHtml(readFileSync(file, "utf8")));
}
if (DEMO_MODE) {
  app.get("/robots.txt", (req, res) => res.type("text/plain").send(DEMO_ROBOTS_TXT));
  app.get(/^\/(index|404|legales)(\.html)?$/, (req, res) => sendPage(res, path.join(__dirname, `${req.params[0]}.html`)));
  app.get(/^\/mantenimiento\/(index\.html)?$/, (req, res) => sendPage(res, path.join(__dirname, "mantenimiento", "index.html")));
}
app.use(express.static(__dirname, { extensions: ["html"], index: false }));

// Páginas personalizadas por negocio (ver docs/superpowers — pendiente
// "Página propia por negocio"): un negocio con diseño a medida tiene su
// propio index.html + styles.css bajo custom-pages/<slug>/, servidos acá
// como estáticos aparte del resto — nunca se mezclan con el index.html
// ni el styles.css compartidos. app.js SIEMPRE se sigue cargando desde
// la raíz (/app.js), igual para todos los negocios: el motor nunca se
// duplica, solo cambia la piel.
app.use("/custom-pages", express.static(path.join(__dirname, "custom-pages")));
// Página de un negocio que no está al día (B1): app.js manda a
// /mantenimiento/. El static general de arriba va con index:false, así
// que sin esto /mantenimiento/ caía en el index.html compartido (en
// Netlify no pasa: la CDN sirve el index.html de la carpeta sola).
app.use("/mantenimiento", express.static(path.join(__dirname, "mantenimiento")));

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
    // Misma búsqueda por dominio que usa el sitio (RPC de la migración
    // 0043, B4b caso 3): un solo lugar define cómo se resuelve un dominio
    // propio, incluido el "www." opcional.
    const { data } = await supabaseAdmin
      .rpc("get_business_by_domain", { p_domain: req.hostname })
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
    if (existsSync(customIndex)) return sendPage(res, customIndex);
  }
  sendPage(res, path.join(__dirname, "index.html"));
});

// Nada por encima matcheó: la ruta no existe. Las de /api/ devuelven JSON
// (son llamadas de fetch, no navegación de página); todo lo demás recibe
// la página 404 con estética propia, con el status code real (no 200).
app.use((req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({ error: "Ruta no encontrada" });
  }
  sendPage(res, path.join(__dirname, "404.html"), 404);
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

