// scripts/demo-user.mjs
//
// Crea el usuario de las vendedoras: un admin del negocio demo, para que
// muestren el panel completo. La contraseña se genera al azar y se muestra
// UNA sola vez (no se guarda en ningún lado); si se pierde o hay que
// cortarle el acceso a alguien, se genera otra con --reset.
//
// El correo es a propósito inexistente (dominio .invalid): "olvidé mi
// contraseña" no le llega a nadie, y nadie puede tomar la cuenta por mail.
// Solo funciona sobre un negocio marcado como demo (is_demo = true).
//
// Uso: npm run demo:user                  (crea el usuario)
//      npm run demo:user -- --reset       (contraseña nueva; la vieja deja de andar)
//      npm run demo:user -- --reset --simple   (fácil de recordar: 3 palabras + número)
//      npm run demo:user -- --email otro@demo.invalid --slug otro-demo
import "dotenv/config";
import { randomInt } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { getDemoBusiness } from "./lib/demo.mjs";
import { generateStrongPassword, isEmailAlreadyRegisteredError } from "./lib/provisioning.mjs";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const slug = arg("--slug", "negocio-1");
const email = arg("--email", "vendedoras@studio-reservas.invalid").toLowerCase();
const reset = process.argv.includes("--reset");
const simple = process.argv.includes("--simple");

// --simple: 3 palabras de barbería + un número (ej. "tijera-navaja-peine-47"),
// para que las vendedoras la recuerden y la puedan dictar. Al azar con
// randomInt: 64 palabras ^ 3 × 90 números ≈ 23 millones de combinaciones,
// suficiente para esta cuenta (solo ve el demo, el login tiene límite de
// intentos y todo se restaura cada noche).
const WORDS = [
  "tijera", "navaja", "peine", "barba", "bigote", "fade", "toalla", "espuma",
  "cepillo", "silla", "espejo", "gel", "cera", "pomada", "tinte", "rulo",
  "flequillo", "patilla", "nuca", "raya", "jopo", "rapado", "degrade", "perfil",
  "brocha", "talco", "colonia", "aceite", "vapor", "secador", "plancha", "maquina",
  "turno", "agenda", "cliente", "corte", "estilo", "brillo", "aroma", "menta",
  "limon", "madera", "cuero", "vinilo", "radio", "cafe", "mate", "barrio",
  "esquina", "vidriera", "cartel", "poste", "rojo", "azul", "blanco", "dorado",
  "lunes", "sabado", "tarde", "noche", "rapido", "prolijo", "clasico", "moderno",
];
const memorablePassword = () =>
  [0, 1, 2].map(() => WORDS[randomInt(WORDS.length)]).join("-") + "-" + (10 + randomInt(90));
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);

async function findUserByEmail(target) {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const found = data.users.find((u) => (u.email || "").toLowerCase() === target);
    if (found || data.users.length < 200) return found || null;
  }
}

try {
  const biz = await getDemoBusiness(admin, { slug });
  if (!biz) throw new Error(`No existe ningún negocio con slug "${slug}"`);
  if (!biz.is_demo) throw new Error(`"${slug}" NO está marcado como demo: este usuario solo se crea en el demo.`);

  const password = simple ? memorablePassword() : generateStrongPassword();
  let user = await findUserByEmail(email);

  if (user) {
    if (!reset) throw new Error(`El usuario ${email} ya existe. Para darle una contraseña nueva: npm run demo:user -- --reset`);
    const { data: profile } = await admin.from("profiles").select("business_id").eq("id", user.id).maybeSingle();
    if (profile?.business_id !== biz.id) throw new Error(`${email} no pertenece al demo: no se toca.`);
    const { error } = await admin.auth.admin.updateUserById(user.id, { password });
    if (error) throw error;
  } else {
    if (reset) throw new Error(`El usuario ${email} no existe todavía: correr sin --reset para crearlo.`);
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw isEmailAlreadyRegisteredError(error) ? new Error(`El correo ${email} ya está registrado`) : error;
    user = data.user;
    const { error: profileError } = await admin
      .from("profiles")
      .update({ role: "admin", business_id: biz.id })
      .eq("id", user.id);
    if (profileError) {
      await admin.auth.admin.deleteUser(user.id);
      throw profileError;
    }
  }

  console.log(`\n✅ Usuario de las vendedoras ${reset ? "con contraseña nueva" : "creado"} en "${biz.name}".`);
  console.log(`   Usuario:    ${email}`);
  console.log(`   Contraseña: ${password}`);
  console.log("   ⚠️  Copiala ahora: no se guarda en ningún lado y no se vuelve a mostrar.");
  if (reset) console.log("   La contraseña anterior ya no funciona (las sesiones abiertas se cierran solas al vencer).");
  console.log("");
} catch (err) {
  console.error(`❌ ${err.message}`);
  process.exit(1);
}
