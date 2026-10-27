// scripts/demo-snapshot.mjs
//
// Saca la "foto" del estado actual del demo: lo que haya en ese momento es
// lo que se va a restaurar todas las noches y con el botón. Usarlo cuando
// el demo quedó como se quiere mostrar (por ejemplo, después de agregarle
// un servicio nuevo).
//
// Se niega si el negocio no está marcado como demo (is_demo = true).
//
// Uso: npm run demo:snapshot              (el demo: negocio-1)
//      npm run demo:snapshot -- --slug otro-demo
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { getDemoBusiness, takeSnapshot } from "./lib/demo.mjs";

const slugArg = process.argv.indexOf("--slug");
const slug = slugArg > 0 ? process.argv[slugArg + 1] : "negocio-1";
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);

const biz = await getDemoBusiness(admin, { slug });
if (!biz) {
  console.error(`❌ No existe ningún negocio con slug "${slug}"`);
  process.exit(1);
}
if (!biz.is_demo) {
  console.error(`❌ "${slug}" NO está marcado como demo: no se saca la foto (protección para negocios reales).`);
  process.exit(1);
}
try {
  const r = await takeSnapshot(admin, biz.id);
  const rows = Object.entries(r.counts).filter(([, n]) => n > 0).map(([t, n]) => `${t} ${n}`).join(", ");
  console.log(`\n✅ Foto del demo "${biz.name}" guardada.`);
  console.log(`   Datos: ${rows || "(vacío)"}`);
  console.log(`   Fotos resguardadas: ${r.photos}`);
  if (r.missingPhotos.length) console.log(`   ⚠️  Fotos que usa el demo pero ya no existen en Storage (no se pueden resguardar): ${r.missingPhotos.length}`);
  console.log("   Desde ahora, la restauración (botón y 1 am) vuelve a este estado.\n");
} catch (err) {
  console.error(`❌ ${err.message}`);
  process.exit(1);
}
