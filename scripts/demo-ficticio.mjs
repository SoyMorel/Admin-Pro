// scripts/demo-ficticio.mjs
//
// Deja el negocio demo con datos 100% ficticios (teléfono 54 9 11 0000-0000,
// dirección, redes, nombres del equipo y de clientes, reseñas de ejemplo,
// cifras) y después saca la "foto" (demo:snapshot) para que la restauración
// de la 1 am y el botón vuelvan a ESTOS datos, no a los viejos.
//
// Se niega si el negocio no está marcado como demo (is_demo = true). Todo
// el cambio de datos va en una sola transacción (todo o nada). Corre con
// SUPABASE_DB_URL (operador): la base deja pasar al operador, no a
// visitantes (ver migración 0047).
//
// No toca: fotos, usuarios del panel, plan/estado, slug.
//
// Uso: npm run demo:ficticio                 (el demo: negocio-1)
//      npm run demo:ficticio -- --slug otro-demo
import "dotenv/config";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { takeSnapshot } from "./lib/demo.mjs";

const slugArg = process.argv.indexOf("--slug");
const slug = slugArg > 0 ? process.argv[slugArg + 1] : "negocio-1";

export const FAKE_PHONE = "5491100000000"; // 54 9 11 0000-0000
const FAKE_CLIENT_PHONE = "1100000000"; // el mismo número, como lo tipea un cliente
const FAKE_HANDLE = "studio.reservas.ejemplo";
const FAKE_BUSINESS = {
  whatsapp: FAKE_PHONE,
  address: "Calle Falsa 123, CABA",
  instagram_url: `https://www.instagram.com/${FAKE_HANDLE}`,
  facebook_url: `https://www.facebook.com/${FAKE_HANDLE}`,
  tiktok_url: `https://www.tiktok.com/@${FAKE_HANDLE}`,
};
// Equipo: nombres inventados, en el mismo orden en que se cargaron.
const FAKE_TEAM = ["Sofía", "Tomás"];
const FAKE_CLIENTS = ["Laura Gómez", "Pablo Díaz", "Ana Torres", "Juan Pérez", "Carla Ruiz", "Diego Fernández"];
// Reseñas de ejemplo: inventadas, sin "Verificado" ni "Google".
const FAKE_REVIEWS = [
  ["Lucía M.", 5, "Reservé desde el celular en un minuto y me llegó la confirmación al toque. Muy buena atención."],
  ["Martín R.", 5, "Corte y barba impecables. Me gustó poder elegir el horario sin tener que llamar."],
  ["Carla S.", 4, "Lindo lugar y muy puntuales. La limpieza facial, excelente."],
  ["Diego F.", 5, "Siempre me atiende Tomás, súper prolijo. Recomendado."],
  ["Valentina P.", 5, "Saqué turno para mi hermano y para mí el mismo día, re fácil."],
  ["Nicolás G.", 5, "Buena onda, buena música y el corte quedó como lo pedí."],
];
const FAKE_PRODUCT_PRICES = { Pomada: 9000 };

const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
const { rows: [biz] } = await db.query("select id, name, is_demo from businesses where slug = $1", [slug]);
if (!biz) {
  console.error(`❌ No existe ningún negocio con slug "${slug}"`);
  process.exit(1);
}
if (!biz.is_demo) {
  console.error(`❌ "${slug}" NO está marcado como demo: no se toca (protección para negocios reales).`);
  process.exit(1);
}

try {
  await db.query("begin");
  // Lock + nueva verificación adentro de la transacción.
  const { rows: [locked] } = await db.query("select is_demo from businesses where id = $1 for update", [biz.id]);
  if (!locked?.is_demo) throw new Error("el negocio dejó de estar marcado como demo");

  await db.query(
    "update businesses set whatsapp = $2, address = $3, instagram_url = $4, facebook_url = $5, tiktok_url = $6 where id = $1",
    [biz.id, FAKE_BUSINESS.whatsapp, FAKE_BUSINESS.address, FAKE_BUSINESS.instagram_url, FAKE_BUSINESS.facebook_url, FAKE_BUSINESS.tiktok_url],
  );

  // Equipo (y el nombre guardado como texto en turnos y ventas).
  const { rows: team } = await db.query("select id, name from team where business_id = $1 order by created_at, id", [biz.id]);
  const rename = new Map();
  team.forEach((t, i) => rename.set(t.name, FAKE_TEAM[i] || `Profesional ${i + 1}`));
  for (const t of team) await db.query("update team set name = $2 where id = $1", [t.id, rename.get(t.name)]);
  const knownFake = new Set(rename.values());
  const mapPro = (name) => rename.get(name) || rename.get(String(name).trim()) || (knownFake.has(name) ? name : FAKE_TEAM[0]);

  const { rows: bookings } = await db.query("select id, professional from bookings where business_id = $1 order by created_at, id", [biz.id]);
  for (const [i, b] of bookings.entries()) {
    await db.query("update bookings set client_name = $2, client_phone = $3, professional = $4 where id = $1", [
      b.id, FAKE_CLIENTS[i % FAKE_CLIENTS.length], FAKE_CLIENT_PHONE, b.professional ? mapPro(b.professional) : b.professional,
    ]);
  }
  const { rows: sales } = await db.query("select id, professional from product_sales where business_id = $1", [biz.id]);
  for (const s of sales) await db.query("update product_sales set professional = $2 where id = $1", [s.id, s.professional ? mapPro(s.professional) : s.professional]);
  // El nombre de profesional del usuario empleado del panel tiene que
  // coincidir con el del equipo (así ve sus turnos). Solo ese campo.
  for (const [from, to] of rename) {
    await db.query("update profiles set professional_name = $3 where business_id = $1 and professional_name = $2", [biz.id, from, to]);
  }

  // Precios ficticios redondos donde había cifras raras (y sus ventas).
  for (const [name, price] of Object.entries(FAKE_PRODUCT_PRICES)) {
    await db.query("update products set price = $3 where business_id = $1 and name = $2", [biz.id, name, price]);
    await db.query("update product_sales set price = $3, total = $3 * qty where business_id = $1 and product_name = $2", [biz.id, name, price]);
  }

  await db.query("delete from client_notes where business_id = $1", [biz.id]);
  await db.query("delete from testimonials where business_id = $1", [biz.id]);
  for (const [name, stars, comment] of FAKE_REVIEWS) {
    await db.query("insert into testimonials (business_id, name, stars, comment) values ($1, $2, $3, $4)", [biz.id, name, stars, comment]);
  }
  await db.query("commit");
} catch (err) {
  await db.query("rollback");
  console.error(`❌ No se cambió nada: ${err.message}`);
  process.exit(1);
} finally {
  await db.end();
}
console.log(`✅ Datos del demo "${biz.name}" reemplazados por datos ficticios.`);

// Foto nueva: desde ahora la 1 am y el botón restauran a estos datos.
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);
const r = await takeSnapshot(admin, biz.id);
console.log(`✅ Foto del demo actualizada (fotos resguardadas: ${r.photos}${r.missingPhotos.length ? `, faltan ${r.missingPhotos.length}` : ""}).\n`);
