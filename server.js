import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import helmet from "helmet";
import { createClient } from "@supabase/supabase-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const isProduction = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT || 3000);
const origin = process.env.APP_ORIGIN || `http://localhost:${port}`;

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

  req.role = profile.role;
  req.businessId = profile.business_id;
  next();
}

// ============================================================
// ALTA AUTOADMINISTRABLE DE NEGOCIO NUEVO
// ============================================================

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
  if (password.length < 8 || password.length > 256) {
    return res.status(400).json({ error: "La contraseña debe tener 8-256 caracteres" });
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
      if (createError.code === "email_exists" || createError.message.includes("already registered")) {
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
app.get("/api/admin/users", sameOrigin, verifySupabaseToken, requireAdmin, async (req, res) => {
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
  const { email, password, role, professionalName } = req.body;

  if (!email || !password || !role) {
    return res.status(400).json({ error: "email, password y role requeridos" });
  }

  if (!["admin", "employee"].includes(role)) {
    return res.status(400).json({ error: "role debe ser 'admin' o 'employee'" });
  }

  if (password.length < 8 || password.length > 256) {
    return res.status(400).json({ error: "La contraseña debe tener 8-256 caracteres" });
  }

  try {
    const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

    if (createError) {
      // code "email_exists" es el campo estructurado que manda Supabase
      // Auth para esto — más confiable que buscar texto en el mensaje
      // (el texto en inglés cambió de versión a versión del SDK; en algún
      // punto pasó a decir "already been registered", no "already
      // registered", y la comparación por texto dejaba de funcionar).
      if (createError.code === "email_exists" || createError.message.includes("already registered")) {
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

  if (!role || !["admin", "employee"].includes(role)) {
    return res.status(400).json({ error: "role debe ser 'admin' o 'employee'" });
  }

  try {
    const { data: target, error: targetError } = await supabaseAdmin
      .from("profiles").select("business_id").eq("id", userId).single();
    if (targetError || !target || target.business_id !== req.businessId) {
      return res.status(404).json({ error: "Usuario no encontrado" });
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
      .from("profiles").select("business_id").eq("id", userId).single();
    if (targetError || !target || target.business_id !== req.businessId) {
      return res.status(404).json({ error: "Usuario no encontrado" });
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

app.use(express.static(__dirname, { extensions: ["html"] }));

// Rutas públicas tipo /<slug-del-negocio>: no son un archivo real ni una
// ruta de API, son la SPA sirviendo el sitio público de un negocio
// específico — resolveBusinessFromUrl() (app.js) decide qué negocio
// mostrar leyendo el primer segmento de la URL. Cualquier GET que no
// matcheó ya un archivo estático real y no tiene extensión (no es un
// típo de archivo perdido) cae acá.
app.get(/^(?!\/api\/).*/, (req, res, next) => {
  if (path.extname(req.path)) return next();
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

// Startup
app.listen(port, () => {
  console.log(`✅ Studio Reservas running at ${origin}`);
  console.log(`✅ Supabase Auth integrado`);
  console.log(`✅ Rutas de administración de usuarios en /api/admin/users`);
});

