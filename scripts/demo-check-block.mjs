// scripts/demo-check-block.mjs
//
// Verifica contra la base real que el negocio demo no acepta escrituras de
// visitantes anónimos ni del servidor público (migración 0047), y que un
// negocio normal sigue funcionando igual.
//
// TODO pasa dentro de UNA transacción que al final se deshace (ROLLBACK):
// crea dos negocios descartables "zzz-", prueba, y no queda nada guardado.
// Nunca escribe en negocio-1 (solo lo cuenta antes y después).
//
// Uso: npm run demo:check
//      npm run demo:check -- --with-migration   (aplica 0047 adentro de la
//      misma transacción antes de probar: sirve para probarla sin dejarla
//      aplicada)
import "dotenv/config";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const withMigration = process.argv.includes("--with-migration");
const client = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await client.connect();

let failed = 0;
const ok = (label) => console.log(`  ✅ ${label}`);
const bad = (label, detail) => {
  failed++;
  console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ""}`);
};
// Corre sql con un rol (anon/service_role) y devuelve el error, si hubo.
async function as(role, sql, params = []) {
  await client.query("savepoint s");
  try {
    await client.query(`set local role ${role}`);
    await client.query(sql, params);
    await client.query("reset role");
    await client.query("release savepoint s");
    return null;
  } catch (err) {
    await client.query("rollback to savepoint s");
    await client.query("reset role");
    return err;
  }
}
const expectBlocked = (label, err) =>
  err?.code === "42501" ? ok(`${label}: bloqueado`) : bad(`${label}: debía bloquearse`, err ? `${err.code} ${err.message}` : "se guardó");
const expectAllowed = (label, err) => (err ? bad(`${label}: debía funcionar`, `${err.code} ${err.message}`) : ok(`${label}: funciona`));

const countDemo = async () =>
  (await client.query(
    `select (select count(*) from bookings bk join businesses b on b.id = bk.business_id where b.slug = 'negocio-1')::int bookings,
            (select count(*) from testimonials t join businesses b on b.id = t.business_id where b.slug = 'negocio-1')::int testimonials`,
  )).rows[0];

const before = await countDemo();
await client.query("begin");
try {
  if (withMigration) {
    await client.query(readFileSync(path.join(root, "supabase/migrations/0047_demo_block_public_writes.sql"), "utf8"));
    console.log("(0047 aplicada solo dentro de esta transacción)");
  }
  const stamp = Date.now();
  const mk = async (demo) =>
    (await client.query(
      "insert into businesses (name, slug, is_demo, plan, status) values ($1, $2, $3, 'vitalicio', 'activo') returning id",
      [`ZZZ prueba ${demo ? "demo" : "normal"}`, `zzz-${demo ? "demo" : "normal"}-${stamp}`, demo],
    )).rows[0].id;
  const demoId = await mk(true);
  const normalId = await mk(false);
  const svc = async (biz) =>
    (await client.query("insert into services (business_id, title, price, duration, category) values ($1, 'Corte', 1000, 30, 'Test') returning id", [biz])).rows[0].id;
  const demoSvc = await svc(demoId);
  const normalSvc = await svc(normalId);
  const booking = `insert into bookings (business_id, service_id, service_title, category, price, duration, date, time, professional, client_name, client_phone, status, type)
                   values ($1, $2, 'Corte', 'Test', 1000, 30, current_date + 1, '10:00', 'ZZZ', 'ZZZ Cliente', '1100000000', 'pendiente', 'client')`;

  console.log("\nNegocio DEMO (zzz, is_demo = true):");
  expectBlocked("reserva desde el servidor público (service_role)", await as("service_role", booking, [demoId, demoSvc]));
  expectBlocked("reserva directa anónima (anon)", await as("anon", booking, [demoId, demoSvc]));
  expectBlocked("reseña anónima", await as("anon", "insert into testimonials (business_id, name, stars, comment) values ($1, 'x', 5, 'x')", [demoId]));
  expectBlocked("cambiar un servicio (service_role)", await as("service_role", "update services set price = 1 where id = $1", [demoSvc]));
  expectBlocked("borrar un servicio (service_role)", await as("service_role", "delete from services where id = $1", [demoSvc]));
  expectBlocked("cambiar datos del negocio (service_role)", await as("service_role", "update businesses set name = 'x' where id = $1", [demoId]));

  await client.query("select demo_save_snapshot($1, '{}')", [demoId]);
  expectAllowed("restauración nocturna/botón (demo_restore)", await as("service_role", "select demo_restore($1)", [demoId]));
  const leftover = (await client.query("select current_setting('app.demo_restoring', true) v")).rows[0].v;
  leftover === "on" ? bad("la marca de restauración quedó prendida después de restaurar") : ok("la marca de restauración se apaga al terminar");

  console.log("\nNegocio NORMAL (zzz, plantilla de clientes):");
  expectAllowed("reserva desde el servidor público (service_role)", await as("service_role", booking, [normalId, normalSvc]));
  expectAllowed("cambiar un servicio (service_role)", await as("service_role", "update services set price = 2 where id = $1", [normalSvc]));
} finally {
  await client.query("rollback");
}

const after = await countDemo();
console.log("\nnegocio-1 (solo lectura):");
JSON.stringify(before) === JSON.stringify(after)
  ? ok(`sin cambios (reservas ${after.bookings}, reseñas ${after.testimonials})`)
  : bad("cambió algo en negocio-1", `${JSON.stringify(before)} → ${JSON.stringify(after)}`);
const zzz = (await client.query("select count(*)::int n from businesses where slug like 'zzz-%'")).rows[0].n;
zzz === 0 ? ok("no quedó ningún negocio zzz- (todo se deshizo)") : bad(`quedaron ${zzz} negocios zzz-`);
await client.end();
console.log(failed ? `\n❌ ${failed} chequeo(s) fallaron\n` : "\n✅ Todo bien\n");
process.exit(failed ? 1 : 0);
