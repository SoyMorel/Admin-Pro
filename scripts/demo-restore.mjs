// scripts/demo-restore.mjs
//
// Vuelve el demo a su última foto (lo mismo que el botón "Restaurar demo"
// del panel y la tarea de todas las noches a la 1 am).
//
// Se niega si el negocio no está marcado como demo (lo verifica la base,
// antes de borrar nada).
//
// Uso: npm run demo:restore               (el demo: negocio-1)
//      npm run demo:restore -- --slug otro-demo
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { getDemoBusiness, restoreDemo } from "./lib/demo.mjs";

const slugArg = process.argv.indexOf("--slug");
const slug = slugArg > 0 ? process.argv[slugArg + 1] : "negocio-1";
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);

const biz = await getDemoBusiness(admin, { slug });
if (!biz) {
  console.error(`❌ No existe ningún negocio con slug "${slug}"`);
  process.exit(1);
}
if (!biz.is_demo) {
  console.error(`❌ "${slug}" NO está marcado como demo: no se restaura (protección para negocios reales).`);
  process.exit(1);
}
try {
  const r = await restoreDemo(admin, biz.id);
  const rows = Object.entries(r.counts).filter(([, n]) => n > 0).map(([t, n]) => `${t} ${n}`).join(", ");
  console.log(`\n✅ Demo "${biz.name}" restaurado.`);
  console.log(`   Datos: ${rows || "(vacío)"}`);
  console.log(`   Fotos repuestas: ${r.restoredPhotos} · fotos sobrantes borradas: ${r.removedPhotos}\n`);
} catch (err) {
  console.error(`❌ ${err.message}`);
  process.exit(1);
}
