// scripts/preview-restrictive.mjs
//
// Prueba una migración RESTRICTIVA contra la base real SIN aplicarla: la
// corre dentro de una transacción, hace las mismas consultas que hace el
// código nuevo haciéndose pasar por un visitante (anon) o por el admin de
// un negocio (authenticated), y al final hace ROLLBACK — la base queda
// exactamente como estaba. Sirve para tener evidencia de que la migración
// no rompe nada ANTES de aplicarla de verdad después del deploy.
//
// Uso: node scripts/preview-restrictive.mjs supabase/migrations/0040_team_commission_revoke_anon.sql [...más]
//
// Crea 2 negocios zzz- descartables para las pruebas de authenticated (con
// la service role, fuera de la transacción) y los borra al final.
import "dotenv/config";
import { readFileSync } from "node:fs";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

const files = process.argv.slice(2);
if (!files.length) {
  console.error("Uso: node scripts/preview-restrictive.mjs <migracion.sql> [...]");
  process.exit(1);
}

const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);
const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });

let failures = 0;
function report(ok, name, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "✅" : "❌"} ${name}${detail ? " — " + detail : ""}`);
}

// Corre `sql` como un rol de la API (anon / authenticated con un usuario),
// dentro de un savepoint para que un error esperado no aborte la transacción.
async function as(role, userId, sql, params = []) {
  await db.query("savepoint probe");
  try {
    await db.query(`set local role ${role}`);
    const claims = JSON.stringify(userId ? { sub: userId, role } : { role });
    await db.query("select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)", [claims, userId || ""]);
    const { rows, rowCount } = await db.query(sql, params);
    await db.query("reset role");
    await db.query("release savepoint probe");
    return { rows, rowCount };
  } catch (error) {
    await db.query("rollback to savepoint probe");
    await db.query("reset role");
    return { error };
  }
}

async function setupBusiness(slug) {
  const { data: biz, error } = await admin
    .from("businesses")
    .insert({ name: slug, slug, plan: "vitalicio" })
    .select("id")
    .single();
  if (error) throw error;
  const email = `${slug}@example.com`;
  const { data: user, error: userErr } = await admin.auth.admin.createUser({ email, password: "PreviewRestrictive-123", email_confirm: true });
  if (userErr) throw userErr;
  await admin.from("profiles").update({ role: "admin", business_id: biz.id }).eq("id", user.user.id);
  await admin.from("team").insert({ business_id: biz.id, name: "Barbero " + slug, commission_rate: 42 });
  await admin.from("products").insert({ business_id: biz.id, name: "Producto " + slug, price: 100, stock: 7, low_stock_threshold: 2 });
  return { id: biz.id, userId: user.user.id };
}

async function main() {
  const a = await setupBusiness("zzz-preview-a");
  const b = await setupBusiness("zzz-preview-b");
  await db.connect();
  try {
    await db.query("begin");
    for (const f of files) {
      await db.query(readFileSync(f, "utf8"));
      console.log(`(aplicada DENTRO de la transacción: ${f})`);
    }
    const names = files.join(" ");

    if (/0041/.test(names)) {
      console.log("\n— team (caso 1) —");
      const pub = await as("anon", null, "select * from public.team_public where business_id = $1", [a.id]);
      report(!pub.error && pub.rows.length === 1 && !("commission_rate" in pub.rows[0]), "anon lee el equipo por la vista team_public (sin comisión)", pub.error?.message);
      const direct = await as("anon", null, "select * from public.team where business_id = $1", [a.id]);
      report(!!direct.error || direct.rows.length === 0, "anon ya NO lee la tabla team (como hacía el código viejo)", direct.error?.message || `${direct.rows.length} fila(s)`);
      const own = await as("authenticated", a.userId, "select business_id, commission_rate from public.team");
      report(!own.error && own.rows.length === 1 && own.rows[0].business_id === a.id && Number(own.rows[0].commission_rate) === 42,
        "el admin de A lee comisiones SOLO de su equipo", own.error?.message || `${own.rows.length} fila(s)`);
      const cross = await as("authenticated", a.userId, "select commission_rate from public.team where business_id = $1", [b.id]);
      report(!cross.error && cross.rows.length === 0, "el admin de A ya NO lee las comisiones de B", cross.error?.message || `${cross.rows.length} fila(s)`);
      const crossPublic = await as("authenticated", a.userId, "select name from public.team_public where business_id = $1", [b.id]);
      report(!crossPublic.error && crossPublic.rows.length === 1, "con sesión de A, el sitio público de B sigue mostrando su equipo (vista)", crossPublic.error?.message);
      const ins = await as("authenticated", a.userId, "insert into public.team (business_id, name) values ($1, 'Nuevo') returning *", [a.id]);
      report(!ins.error && ins.rows.length === 1, "el admin de A sigue pudiendo agregar un barbero (y leer la fila creada)", ins.error?.message);
    }
    if (/0042/.test(names)) {
      console.log("\n— products (caso 2) —");
      const pub = await as("anon", null, "select * from public.products_public where business_id = $1", [a.id]);
      report(!pub.error && pub.rows[0]?.in_stock === true && !("stock" in pub.rows[0]), "anon lee la tienda por products_public (in_stock, sin cantidad)", pub.error?.message);
      const direct = await as("anon", null, "select stock from public.products where business_id = $1", [a.id]);
      report(!!direct.error || direct.rows.length === 0, "anon ya NO lee la tabla products", direct.error?.message || `${direct.rows.length} fila(s)`);
      const own = await as("authenticated", a.userId, "select business_id, stock from public.products");
      report(!own.error && own.rows.length === 1 && own.rows[0].stock === 7, "el admin de A lee el stock SOLO de sus productos", own.error?.message || `${own.rows.length} fila(s)`);
      const cross = await as("authenticated", a.userId, "select stock from public.products where business_id = $1", [b.id]);
      report(!cross.error && cross.rows.length === 0, "el admin de A ya NO lee el stock de B", cross.error?.message || `${cross.rows.length} fila(s)`);
      const upd = await as("authenticated", a.userId, "update public.products set stock = 3 where business_id = $1 returning stock", [a.id]);
      report(!upd.error && upd.rows[0]?.stock === 3 , "el admin de A sigue actualizando el stock de lo suyo", upd.error?.message);
    }
    await previewBusinesses(names, a, b);
  } finally {
    await db.query("rollback");
    console.log("\nROLLBACK: la base quedó exactamente como estaba.");
    await db.end();
    for (const biz of [a, b]) {
      await admin.from("businesses").delete().eq("id", biz.id);
      await admin.auth.admin.deleteUser(biz.userId);
    }
    console.log("Negocios zzz-preview borrados.");
  }
  if (failures) {
    console.log(`\n${failures} chequeo(s) fallaron — NO aplicar esta migración todavía.`);
    process.exit(1);
  }
  console.log("\nTodo OK: la migración se puede aplicar después del deploy.");
}

// Caso 3 (businesses, migración 0044).
async function previewBusinesses(names, a, b) {
  if (!/0044/.test(names)) return;
  console.log("\n— businesses (caso 3) —");
  const list = await as("anon", null, "select slug from public.businesses");
  report(!!list.error || list.rows.length === 0, "anon ya NO puede listar todas las barberías", list.error?.message || `${list.rows.length} fila(s)`);
  const bySlug = await as("anon", null, "select * from public.get_business_by_slug('zzz-preview-a')");
  report(!bySlug.error && bySlug.rows.length === 1 && !("plan" in bySlug.rows[0]), "anon resuelve UNA barbería por slug (sin plan ni vencimiento)", bySlug.error?.message);
  const own = await as("authenticated", a.userId, "select id from public.businesses");
  report(!own.error && own.rows.length === 1 && own.rows[0].id === a.id, "el admin de A ve solo SU barbería en la tabla", own.error?.message || `${own.rows.length} fila(s)`);
  const ownEdit = await as("authenticated", a.userId, "update public.businesses set hero_title = 'Editado por A' where id = $1 returning id", [a.id]);
  report(!ownEdit.error && ownEdit.rowCount === 1, "\"businesses: staff write\" sigue: el admin de A EDITA su propia barbería", ownEdit.error?.message || `${ownEdit.rowCount} fila(s)`);
  const crossEdit = await as("authenticated", a.userId, "update public.businesses set hero_title = 'Hackeado por A' where id = $1 returning id", [b.id]);
  report(!crossEdit.error && crossEdit.rowCount === 0, "el admin de A NO puede editar la barbería de B", crossEdit.error?.message || `${crossEdit.rowCount} fila(s)`);
  const crossRead = await as("authenticated", a.userId, "select plan, paid_until from public.businesses where id = $1", [b.id]);
  report(!crossRead.error && crossRead.rows.length === 0, "el admin de A ya NO ve el plan ni el vencimiento de B", crossRead.error?.message || `${crossRead.rows.length} fila(s)`);
  const crossPublic = await as("authenticated", a.userId, "select name from public.get_business_public($1)", [b.id]);
  report(!crossPublic.error && crossPublic.rows.length === 1, "con sesión de A, el sitio público de B sigue cargando (RPC)", crossPublic.error?.message);
  const billing = await as("authenticated", a.userId, "select is_current from public.my_business_billing()");
  report(!billing.error && billing.rows.length === 1, "el aviso del plan (my_business_billing) sigue funcionando", billing.error?.message);
  const current = await as("anon", null, "select public.business_is_current($1) as ok", [a.id]);
  report(!current.error && current.rows[0]?.ok === true, "el corte por plan (business_is_current) sigue funcionando para el público", current.error?.message);
}

main().catch((err) => {
  console.error("ERROR:", err.message);
  process.exit(1);
});
