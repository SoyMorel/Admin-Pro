// scripts/set-plan.mjs
//
// Carga a mano el plan, el vencimiento o el estado de un negocio (B1) —
// por ejemplo, cuando llega una transferencia. Usa la service role: es el
// único camino para cambiar estos datos (la base rechaza el cambio si
// viene del panel, ver migración 0037).
//
// Uso:
//   npm run set-plan -- --slug mi-barberia --plan mensual --paid-until 2026-12-01
//   npm run set-plan -- --slug mi-barberia --paid-until 2027-01-01      (renovar)
//   npm run set-plan -- --slug mi-barberia --plan vitalicio
//   npm run set-plan -- --slug mi-barberia --status suspendido          (corte manual)
//   npm run set-plan -- --slug mi-barberia --status activo              (reactivar)
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { buildBillingUpdate } from "./lib/billing.mjs";

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE) {
  console.error("SUPABASE_URL / SUPABASE_SERVICE_ROLE environment variable not set");
  process.exit(1);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      out[argv[i].slice(2)] = argv[i + 1];
      i++;
    }
  }
  return out;
}

const { slug, plan, "paid-until": paidUntil, status } = parseArgs(process.argv.slice(2));
if (!slug) {
  console.error("Uso: npm run set-plan -- --slug <slug> [--plan mensual|vitalicio] [--paid-until AAAA-MM-DD] [--status activo|suspendido]");
  process.exit(1);
}

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);
const describe = (b) =>
  `plan ${b.plan}${b.plan === "mensual" ? `, pago hasta ${b.paid_until || "(sin fecha)"}` : ""}, estado ${b.status}`;

const { data: before, error: readError } = await sb
  .from("businesses")
  .select("id, name, slug, plan, paid_until, status, is_demo")
  .eq("slug", slug)
  .maybeSingle();
if (readError) {
  console.error(`❌ ${readError.message}`);
  process.exit(1);
}
if (!before) {
  console.error(`❌ No existe ningún negocio con slug "${slug}"`);
  process.exit(1);
}
// El demo público (0046) no se cobra: queda vitalicio y nadie le cambia el plan.
if (before.is_demo) {
  console.error(`❌ "${slug}" es el negocio DEMO: no se le cambia el plan ni el estado.`);
  process.exit(1);
}

const update = buildBillingUpdate({ plan, paidUntil, status }, before);
if (update.error) {
  console.error(`❌ ${update.error}`);
  process.exit(1);
}

const { data: after, error: writeError } = await sb
  .from("businesses")
  .update(update.values)
  .eq("id", before.id)
  .select("plan, paid_until, status")
  .single();
if (writeError) {
  console.error(`❌ ${writeError.message}`);
  process.exit(1);
}
const { data: isCurrent } = await sb.rpc("business_is_current", { p_business_id: before.id });

console.log(`\n✅ ${before.name} (${before.slug})`);
console.log(`   Antes:   ${describe(before)}`);
console.log(`   Ahora:   ${describe(after)}`);
console.log(
  isCurrent
    ? "   Resultado: AL DÍA — el sitio está online y recibe reservas."
    : "   Resultado: NO al día — el sitio muestra la página de mantenimiento y no recibe reservas.",
);
