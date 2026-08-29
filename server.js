import "dotenv/config";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import nodemailer from "nodemailer";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const isProduction = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT || 3000);
const origin = process.env.APP_ORIGIN || `http://localhost:${port}`;
const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret || sessionSecret.length < 32) throw new Error("SESSION_SECRET must contain at least 32 characters");
if (isProduction && !origin.startsWith("https://")) throw new Error("APP_ORIGIN must use HTTPS in production");

const db = new DatabaseSync(path.join(__dirname, "studio-reservas.db"));
db.exec("PRAGMA journal_mode = WAL;");
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'employee', 'user')),
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    id_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS password_resets (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    used_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id),
    action TEXT NOT NULL,
    ip TEXT,
    created_at INTEGER NOT NULL
  );
`);

const now = () => Date.now();
const hash = (value) => crypto.createHash("sha256").update(`${value}:${sessionSecret}`).digest("hex");
const safeEqual = (a, b) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};
const randomToken = () => crypto.randomBytes(32).toString("base64url");
const normalizeEmail = (email) => String(email || "").trim().toLowerCase();
const validEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return `scrypt$${salt}$${derived}`;
}
function verifyPassword(password, stored) {
  const [, salt, expected] = String(stored).split("$");
  if (!salt || !expected) return false;
  const actual = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return safeEqual(actual, expected);
}
function createSession(userId) {
  const token = randomToken();
  db.prepare("INSERT INTO sessions (id_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .run(hash(token), userId, now() + 1000 * 60 * 60 * 8, now());
  return token;
}
function currentUser(req) {
  const token = req.cookies["sr-session"];
  if (!token) return null;
  const session = db.prepare(`SELECT users.id, users.email, users.role, sessions.id_hash
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.id_hash = ? AND sessions.expires_at > ?`).get(hash(token), now());
  return session || null;
}
function requireAuth(req, res, next) {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: "Sesión no válida" });
  req.user = user;
  next();
}
function requireRole(...roles) {
  return (req, res, next) => roles.includes(req.user?.role)
    ? next()
    : res.status(403).json({ error: "No autorizado" });
}
function sameOrigin(req, res, next) {
  const requestOrigin = req.get("origin");
  if (requestOrigin && requestOrigin !== origin) return res.status(403).json({ error: "Origen no permitido" });
  next();
}
function audit(context, action) {
  const actor = context.user || context;
  db.prepare("INSERT INTO audit_log (user_id, action, ip, created_at) VALUES (?, ?, ?, ?)")
    .run(actor?.id || null, action, context.ip || "", now());
}

const attempts = new Map();
function loginRateLimit(req, res, next) {
  const key = `${req.ip}:${normalizeEmail(req.body?.email)}`;
  const record = attempts.get(key) || { count: 0, resetAt: now() + 15 * 60 * 1000 };
  if (record.resetAt <= now()) record.count = 0, record.resetAt = now() + 15 * 60 * 1000;
  record.count += 1;
  attempts.set(key, record);
  if (record.count > 8) return res.status(429).json({ error: "Demasiados intentos. Probá más tarde." });
  next();
}
function authRateLimit(prefix, limit = 8) {
  return (req, res, next) => {
    const key = `${prefix}:${req.ip}:${normalizeEmail(req.body?.email) || "unknown"}`;
    const record = attempts.get(key) || { count: 0, resetAt: now() + 15 * 60 * 1000 };
    if (record.resetAt <= now()) record.count = 0, record.resetAt = now() + 15 * 60 * 1000;
    record.count += 1;
    attempts.set(key, record);
    if (record.count > limit) return res.status(429).json({ error: "Demasiadas solicitudes. Probá más tarde." });
    next();
  };
}

const mailer = process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === "true",
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
    })
  : null;
async function deliverPasswordReset(email, resetUrl) {
  if (!mailer) {
    if (!isProduction) console.info(`[password-reset development only] ${resetUrl}`);
    throw new Error("SMTP_NOT_CONFIGURED");
  }
  try {
    await mailer.sendMail({
      from: process.env.MAIL_FROM,
      to: email,
      subject: "Cambiar contraseña de Studio Reservas",
      text: `Recibimos un pedido para cambiar tu contraseña. Abrí este enlace dentro de 15 minutos: ${resetUrl}\n\nSi no fuiste vos, ignorá este mensaje.`,
    });
  } catch (error) {
    if (!isProduction) console.info(`[password-reset development only, SMTP failed] ${resetUrl}`);
    throw error;
  }
}

app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "32kb" }));
app.use(cookieParser());
app.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});
app.use("/api/auth/login", loginRateLimit);
app.use("/api/auth/register", authRateLimit("register", 5));
app.use("/api/auth/forgot-password", authRateLimit("forgot", 5));

app.post("/api/auth/login", sameOrigin, (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const password = String(req.body?.password || "");
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user || password.length > 256 || !verifyPassword(password, user.password_hash))
    return res.status(401).json({ error: "Credenciales inválidas" });
  const token = createSession(user.id);
  res.cookie("sr-session", token, { httpOnly: true, secure: isProduction, sameSite: "strict", maxAge: 8 * 60 * 60 * 1000, path: "/" });
  audit({ user }, "login");
  res.json({ user: { email: user.email, role: user.role } });
});
app.post("/api/auth/register", sameOrigin, (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const password = String(req.body?.password || "");
  if (!validEmail(email) || password.length < 8 || password.length > 256)
    return res.status(400).json({ error: "Correo o contraseña inválidos" });
  try {
    const result = db.prepare("INSERT INTO users (email, password_hash, role, created_at) VALUES (?, ?, 'employee', ?)")
      .run(email, hashPassword(password), now());
    const token = createSession(Number(result.lastInsertRowid));
    res.cookie("sr-session", token, { httpOnly: true, secure: isProduction, sameSite: "strict", maxAge: 8 * 60 * 60 * 1000, path: "/" });
    res.status(201).json({ user: { email, role: "employee" } });
  } catch (error) {
    if (String(error.message).includes("UNIQUE")) return res.status(409).json({ error: "No se pudo crear la cuenta" });
    throw error;
  }
});
app.get("/api/auth/session", requireAuth, (req, res) => res.json({ user: { email: req.user.email, role: req.user.role } }));
app.post("/api/auth/logout", sameOrigin, requireAuth, (req, res) => {
  db.prepare("DELETE FROM sessions WHERE id_hash = ?").run(hash(req.cookies["sr-session"]));
  audit(req, "logout");
  res.clearCookie("sr-session", { httpOnly: true, secure: isProduction, sameSite: "strict", path: "/" });
  res.status(204).end();
});
app.post("/api/auth/forgot-password", sameOrigin, async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const user = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (user) {
    const token = randomToken();
    db.prepare("INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(hash(token), user.id, now() + 15 * 60 * 1000);
    const resetUrlObject = new URL(process.env.RESET_URL || `${origin}/#admin`);
    resetUrlObject.searchParams.set("token", token);
    const resetUrl = resetUrlObject.toString();
    try {
      await deliverPasswordReset(email, resetUrl);
    } catch (error) {
      if (error.message === "SMTP_NOT_CONFIGURED") {
        return res.status(503).json({ error: "El correo todavía no está configurado en el servidor." });
      }
      return res.status(503).json({ error: "No se pudo enviar el correo. Probá más tarde." });
    }
  }
  res.json({ message: "Si la cuenta existe, recibirás instrucciones para restablecerla." });
});
app.post("/api/auth/reset-password", sameOrigin, (req, res) => {
  const token = String(req.body?.token || "");
  const password = String(req.body?.password || "");
  if (password.length < 8 || password.length > 256) return res.status(400).json({ error: "La contraseña no cumple los requisitos" });
  const reset = db.prepare("SELECT * FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?").get(hash(token), now());
  if (!reset) return res.status(400).json({ error: "El enlace no es válido o expiró" });
  db.exec("BEGIN");
  try {
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(password), reset.user_id);
    db.prepare("UPDATE password_resets SET used_at = ? WHERE token_hash = ?").run(now(), reset.token_hash);
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(reset.user_id);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  res.json({ message: "Contraseña actualizada" });
});

app.get("/api/admin/audit", requireAuth, requireRole("admin"), (req, res) => {
  res.json(db.prepare("SELECT action, ip, created_at FROM audit_log ORDER BY created_at DESC LIMIT 100").all());
});
app.use(express.static(__dirname, { extensions: ["html"] }));

const bootstrapEmail = normalizeEmail(process.env.ADMIN_BOOTSTRAP_EMAIL);
const bootstrapPassword = process.env.ADMIN_BOOTSTRAP_PASSWORD;
if (!bootstrapEmail || !bootstrapPassword || bootstrapPassword.length < 8) throw new Error("Set ADMIN_BOOTSTRAP_EMAIL and an 8+ character ADMIN_BOOTSTRAP_PASSWORD in .env");
const existingBootstrapAdmin = db.prepare("SELECT id FROM users WHERE email = ?").get(bootstrapEmail);
if (existingBootstrapAdmin) {
  db.prepare("UPDATE users SET password_hash = ?, role = 'admin' WHERE id = ?").run(hashPassword(bootstrapPassword), existingBootstrapAdmin.id);
} else {
  db.prepare("INSERT INTO users (email, password_hash, role, created_at) VALUES (?, ?, 'admin', ?)").run(bootstrapEmail, hashPassword(bootstrapPassword), now());
}

app.listen(port, () => {
  console.log(`Studio Reservas running at ${origin}`);
  if (!mailer) {
    console.warn("SMTP no configurado: la recuperación por correo está desactivada.");
  } else {
    mailer.verify()
      .then(() => console.log("SMTP conectado: los correos de recuperación están activos."))
      .catch((error) => console.error(`SMTP rechazado (${error.code || "sin código"}${error.responseCode ? `/${error.responseCode}` : ""}). Revisá usuario y contraseña de aplicación.`));
  }
});
