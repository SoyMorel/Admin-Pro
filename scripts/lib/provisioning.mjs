// scripts/lib/provisioning.mjs
//
// Lógica compartida para dar de alta un negocio nuevo (negocio + usuario
// admin en una sola operación). La usan dos callers distintos: la ruta
// POST /api/businesses de server.js (protegida por token, ver
// PROVISION_TOKEN) y el script de línea de comandos
// scripts/create-business.mjs (uso directo del operador, sin pasar por
// HTTP). Vive en un solo lugar para que las dos formas de crear un
// negocio validen exactamente lo mismo.
import { randomInt } from "node:crypto";

// Nombres que no pueden ser el slug de un negocio porque colisionan con
// una ruta o carpeta real del sitio (ver la raíz del repo: Icons/,
// custom-pages/, mantenimiento/, api/, netlify/) o con nombres que
// cualquier visitante esperaría que NO sean el sitio de una barbería.
export const RESERVED_SLUGS = [
  "api", "admin", "login", "mantenimiento", "custom-pages", "icons",
  "netlify", "www", "robots", "sitemap", "favicon", "static", "assets",
  "public", "health", "app", "styles",
];

export function validateSlug(slug) {
  if (typeof slug !== "string" || !slug) return "El slug es obligatorio";
  if (slug.length < 3 || slug.length > 40) return "El slug debe tener entre 3 y 40 caracteres";
  if (!/^[a-z0-9-]+$/.test(slug)) return "El slug solo puede tener minúsculas, números y guiones";
  if (RESERVED_SLUGS.includes(slug)) return "Ese slug está reservado, elegí otro";
  return null;
}

// code "email_exists" es el campo estructurado que manda Supabase Auth
// para esto — más confiable que buscar texto en el mensaje (el texto en
// inglés cambió de versión a versión del SDK; en algún punto pasó a decir
// "already been registered", no "already registered", y la comparación
// por texto dejaba de funcionar).
export function isEmailAlreadyRegisteredError(err) {
  return err.code === "email_exists" || err.message.includes("already registered");
}

// Contraseña fuerte generada al azar — 20 caracteres de un alfabeto sin
// símbolos ambiguos (sin 0/O, 1/l/I) para que copiarla a mano no genere
// dudas. randomInt (no Math.random) porque esto se muestra una sola vez
// y hay que confiar en que no se pueda adivinar.
const PASSWORD_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
export function generateStrongPassword(length = 20) {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)];
  }
  return out;
}

// Crea negocio + usuario admin en una sola operación, con rollback si
// falla a mitad de camino. Lanza un Error con `.code` para que cada
// caller (HTTP o CLI) lo traduzca a su propio formato de respuesta:
// - "VALIDATION" (mensaje ya listo para mostrar)
// - "SLUG_TAKEN"
// - "EMAIL_TAKEN"
// - cualquier otro: error inesperado, revisar `.cause`
// billing (opcional): columnas de cobro ya validadas por buildBillingUpdate()
// (scripts/lib/billing.mjs) — ej. { plan: "mensual", paid_until: "2026-12-01" }.
// Sin billing, el negocio queda "mensual" sin fecha de pago, o sea cortado
// hasta que el operador cargue el pago con npm run set-plan.
export async function createBusiness(supabaseAdmin, { businessName, slug, email, password, billing = {} }) {
  if (!businessName || !slug || !email || !password) {
    const err = new Error("businessName, slug, email y password requeridos");
    err.code = "VALIDATION";
    throw err;
  }
  const slugError = validateSlug(slug);
  if (slugError) {
    const err = new Error(slugError);
    err.code = "VALIDATION";
    throw err;
  }
  if (password.length < 12 || password.length > 256) {
    const err = new Error("La contraseña debe tener 12-256 caracteres");
    err.code = "VALIDATION";
    throw err;
  }

  const { data: existing } = await supabaseAdmin.from("businesses").select("id").eq("slug", slug).maybeSingle();
  if (existing) {
    const err = new Error("Ese slug ya está en uso, elegí otro");
    err.code = "SLUG_TAKEN";
    throw err;
  }

  const { data: business, error: businessError } = await supabaseAdmin
    .from("businesses")
    .insert({ name: businessName, slug, ...billing })
    .select()
    .single();
  if (businessError) throw businessError;

  const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
    email, password, email_confirm: true,
  });
  if (createError) {
    await supabaseAdmin.from("businesses").delete().eq("id", business.id);
    if (isEmailAlreadyRegisteredError(createError)) {
      const err = new Error("El correo ya está registrado");
      err.code = "EMAIL_TAKEN";
      throw err;
    }
    throw createError;
  }

  const { error: updateError } = await supabaseAdmin
    .from("profiles")
    .update({ role: "admin", business_id: business.id })
    .eq("id", newUser.user.id);
  if (updateError) throw updateError;

  return {
    business: { id: business.id, slug: business.slug, plan: business.plan, paid_until: business.paid_until },
    user: { id: newUser.user.id, email: newUser.user.email },
  };
}
