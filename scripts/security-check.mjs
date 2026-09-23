// scripts/security-check.mjs
//
// Verifica el aislamiento entre negocios contra la BASE REAL, con dos
// negocios descartables (zzz-security-a / zzz-security-b) creados,
// usados y borrados en cada corrida — nunca toca negocio-1 ni ningún
// negocio real.
//
// Cada chequeo reporta PASS, FAIL, o PENDIENTE (para protecciones que
// dependen de una migración restrictiva que todavía no se aplicó — ver
// docs/PASOS_MANUALES.md — así este script sirve tanto antes como
// después del deploy, sin mentir sobre el estado real).
//
// Uso: npm run security-check
import "dotenv/config";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE || !process.env.SUPABASE_ANON_KEY || !process.env.SUPABASE_DB_URL) {
  console.error("Faltan variables de entorno de Supabase (URL / ANON_KEY / SERVICE_ROLE / DB_URL)");
  process.exit(1);
}

const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);
const pgClient = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });

const results = [];
function report(name, status, detail) {
  results.push({ name, status, detail });
  const icon = status === "PASS" ? "✅" : status === "FAIL" ? "❌" : "⏳";
  console.log(`${icon} [${status}] ${name}${detail ? " — " + detail : ""}`);
}

async function policyExists(policyName, table) {
  const { rows } = await pgClient.query(
    "select 1 from pg_policies where policyname = $1 and tablename = $2",
    [policyName, table],
  );
  return rows.length > 0;
}

async function setupBusiness(slug, name) {
  const { data: biz, error: bizErr } = await admin.from("businesses").insert({ name, slug }).select("id").single();
  if (bizErr) throw bizErr;
  const email = `${slug}@example.com`;
  const password = "SecurityCheck12345!";
  const { data: user, error: userErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (userErr) throw userErr;
  await admin.from("profiles").update({ role: "admin", business_id: biz.id }).eq("id", user.user.id);
  const { data: svc } = await admin.from("services").insert({ business_id: biz.id, title: "Servicio de prueba", price: 1000, duration: 30, category: "General" }).select("id").single();
  const { data: booking } = await admin.from("bookings").insert({ business_id: biz.id, service_id: svc.id, service_title: "Servicio de prueba", category: "General", price: 1000, duration: 30, date: "2099-01-01", time: "10:00", professional: "Tester", client_name: "Cliente Prueba", client_phone: "1122334455", status: "pendiente", type: "client" }).select("id").single();
  const { data: team } = await admin.from("team").insert({ business_id: biz.id, name: "Tester", commission_rate: 42 }).select("id").single();
  const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);
  await client.auth.signInWithPassword({ email, password });
  return { businessId: biz.id, userId: user.user.id, serviceId: svc.id, bookingId: booking.id, teamId: team.id, client };
}

async function cleanup(bizIds, userIds) {
  for (const id of bizIds) {
    await admin.from("bookings").delete().eq("business_id", id);
    await admin.from("team").delete().eq("business_id", id);
    await admin.from("services").delete().eq("business_id", id);
    await admin.from("businesses").delete().eq("id", id);
  }
  for (const id of userIds) {
    await admin.auth.admin.deleteUser(id).catch(() => {});
  }
}

async function main() {
  await pgClient.connect();
  console.log("Creando negocios descartables zzz-security-a / zzz-security-b...\n");
  const a = await setupBusiness("zzz-security-a", "ZZZ Security A");
  const b = await setupBusiness("zzz-security-b", "ZZZ Security B");

  try {
    // 1. anon no lee commission_rate
    const anon = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);
    const { data: anonTeam, error: anonTeamErr } = await anon.from("team").select("commission_rate").eq("id", a.teamId).maybeSingle();
    if (anonTeamErr) {
      report("anon no puede leer team.commission_rate", "PASS", "select rechazado: " + anonTeamErr.message);
    } else if (anonTeam?.commission_rate == null) {
      report("anon no puede leer team.commission_rate", "PASS", "columna no vino en la respuesta");
    } else {
      report("anon no puede leer team.commission_rate", "FAIL", "Tarea 7 pendiente — ver docs/RIESGOS_RESIDUALES.md");
    }

    // 2. anon no inserta en bookings directo (depende de la migración restrictiva 0035)
    const bookingsPolicyGone = !(await policyExists("bookings: public insert", "bookings"));
    if (!bookingsPolicyGone) {
      const { error: insertErr } = await anon.from("bookings").insert({
        business_id: a.businessId, service_id: a.serviceId, service_title: "x", price: 1000, duration: 30,
        date: "2099-01-02", time: "11:00", client_name: "Bot", client_phone: "1100000000", status: "pendiente", type: "client",
      });
      report(
        "anon no inserta reservas directo (tabla)",
        insertErr ? "PASS" : "PENDIENTE",
        insertErr ? insertErr.message : "migración 0035 aún no aplicada — el insert directo sigue funcionando hasta el deploy",
      );
      if (!insertErr) {
        await admin.from("bookings").delete().eq("business_id", a.businessId).eq("client_name", "Bot");
      }
    } else {
      report("anon no inserta reservas directo (tabla)", "PASS", "policy 'bookings: public insert' ya no existe (migración 0035 aplicada)");
    }

    // 3. anon no sube archivos a Storage directo (depende de la migración restrictiva 0032)
    const storagePolicyGone = !(await policyExists("photos: staff write", "objects"));
    if (!storagePolicyGone) {
      report("anon no sube a Storage directo", "PENDIENTE", "migración 0032 aún no aplicada — ver docs/PASOS_MANUALES.md");
    } else {
      const fakeFile = new Blob(["x"], { type: "image/jpeg" });
      const { error: uploadErr } = await anon.storage.from("photos").upload(`${a.businessId}/zzz-test.jpg`, fakeFile);
      report("anon no sube a Storage directo", uploadErr ? "PASS" : "FAIL", uploadErr?.message);
    }

    // 4. un usuario de A no borra ni pisa archivos de B (depende de 0032)
    if (!storagePolicyGone) {
      report("admin de A no toca archivos de B en Storage", "PENDIENTE", "migración 0032 aún no aplicada");
    } else {
      const fakeFile = new Blob(["x"], { type: "image/jpeg" });
      const { error: crossUploadErr } = await a.client.storage.from("photos").upload(`${b.businessId}/zzz-cross-test.jpg`, fakeFile);
      report("admin de A no sube archivos a la carpeta de B", crossUploadErr ? "PASS" : "FAIL", crossUploadErr?.message);
    }

    // 5. un usuario de A no lee bookings de B (RLS, ya activo hoy)
    const { data: crossBookings, error: crossBookingsErr } = await a.client.from("bookings").select("id").eq("business_id", b.businessId);
    if (crossBookingsErr || !crossBookings || crossBookings.length === 0) {
      report("admin de A no lee bookings de B", "PASS", crossBookingsErr?.message || "0 filas devueltas");
    } else {
      report("admin de A no lee bookings de B", "FAIL", `devolvió ${crossBookings.length} fila(s) de otro negocio`);
    }

    // 6. un usuario de A no puede escribir/borrar bookings de B
    const { error: crossDeleteErr } = await a.client.from("bookings").delete().eq("id", b.bookingId);
    const { data: stillThere } = await admin.from("bookings").select("id").eq("id", b.bookingId).maybeSingle();
    report("admin de A no borra bookings de B", stillThere ? "PASS" : "FAIL", crossDeleteErr?.message || (stillThere ? "la fila de B sigue existiendo" : "la fila de B desapareció"));
  } finally {
    console.log("\nLimpiando negocios de prueba...");
    await cleanup([a.businessId, b.businessId], [a.userId, b.userId]);
    await admin.storage.from("photos").remove([`${a.businessId}/zzz-test.jpg`, `${b.businessId}/zzz-cross-test.jpg`]).catch(() => {});
    console.log("Limpio.\n");
    await pgClient.end();
  }

  const fails = results.filter((r) => r.status === "FAIL");
  console.log(`\n${results.length} chequeos — ${results.filter((r) => r.status === "PASS").length} PASS, ${fails.length} FAIL, ${results.filter((r) => r.status === "PENDIENTE").length} PENDIENTE`);
  if (fails.length) process.exit(1);
}

main().catch((err) => {
  console.error("ERROR:", err.message);
  process.exit(1);
});
