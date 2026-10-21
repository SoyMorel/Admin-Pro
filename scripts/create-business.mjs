// scripts/create-business.mjs
//
// Alta de un negocio nuevo desde la terminal, con la service role
// directo (no pasa por HTTP ni por PROVISION_TOKEN — eso protege la
// ruta pública, esto es el propio operador con acceso a las variables
// de entorno). Genera una contraseña fuerte y la muestra UNA sola vez.
//
// Uso: npm run create-business -- --name "Mi Barbería" --slug mi-barberia --email dueño@mail.com --plan mensual --paid-until 2026-12-01
//      (o --plan vitalicio, sin --paid-until)
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { createBusiness, generateStrongPassword } from "./lib/provisioning.mjs";
import { buildBillingUpdate } from "./lib/billing.mjs";

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE) {
  console.error("SUPABASE_URL / SUPABASE_SERVICE_ROLE environment variable not set");
  process.exit(1);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      out[arg.slice(2)] = argv[i + 1];
      i++;
    }
  }
  return out;
}

const { name, slug, email, plan, "paid-until": paidUntil } = parseArgs(process.argv.slice(2));
if (!name || !slug || !email || !plan) {
  console.error("Uso: npm run create-business -- --name \"Nombre\" --slug slug --email correo@dominio.com --plan mensual --paid-until AAAA-MM-DD");
  console.error("     (o --plan vitalicio, sin --paid-until)");
  process.exit(1);
}
const billing = buildBillingUpdate({ plan, paidUntil });
if (billing.error) {
  console.error(`❌ ${billing.error}`);
  process.exit(1);
}

const supabaseAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);
const password = generateStrongPassword();

createBusiness(supabaseAdmin, { businessName: name, slug, email, password, billing: billing.values })
  .then((result) => {
    console.log(`\n✅ Negocio creado: ${result.business.slug} (id ${result.business.id})`);
    console.log(`   Usuario admin: ${result.user.email}`);
    console.log(`\n🔑 Contraseña (se muestra UNA sola vez, guardala ahora):\n\n   ${password}\n`);
    console.log(`   URL: /${result.business.slug}`);
    console.log(`   Plan: ${result.business.plan}${result.business.paid_until ? ` (pago hasta ${result.business.paid_until})` : ""}`);
  })
  .catch((err) => {
    console.error(`\n❌ ${err.message}`);
    process.exit(1);
  });
