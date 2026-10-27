// scripts/security-check.mjs
//
// Verifica el aislamiento entre negocios contra la BASE REAL, con dos
// negocios descartables (zzz-security-a / zzz-security-b) creados,
// usados y borrados en cada corrida — nunca toca negocio-1 ni ningún
// negocio real (tampoco el demo: para probar la restauración, B se marca
// como demo mientras dura la corrida).
//
// Cada chequeo reporta PASS, FAIL, o PENDIENTE (para protecciones que
// dependen de una migración restrictiva que todavía no se aplicó — ver
// docs/PASOS_MANUALES.md — así este script sirve tanto antes como
// después del deploy, sin mentir sobre el estado real).
//
// Uso: npm run security-check
//      SECURITY_CHECK_URL=https://tu-sitio.netlify.app npm run security-check
//      (con SECURITY_CHECK_URL, además prueba POST /api/public/bookings
//      contra ese sitio publicado — sin la variable, ese chequeo queda
//      PENDIENTE)
import "dotenv/config";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { dateKeyInTz, addDaysToKey } from "./lib/dates.mjs";
import { takeSnapshot, restoreDemo } from "./lib/demo.mjs";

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

// Con la migración 0037 aplicada, un negocio nuevo sin pago cargado nace
// cortado — los de prueba se crean al día (mensual, pago hasta 2099).
let hasBilling = false;
async function setupBusiness(slug, name) {
  const billing = hasBilling ? { plan: "mensual", paid_until: "2099-12-31" } : {};
  const { data: biz, error: bizErr } = await admin.from("businesses").insert({ name, slug, ...billing }).select("id").single();
  if (bizErr) throw bizErr;
  const email = `${slug}@example.com`;
  const password = "SecurityCheck12345!";
  const { data: user, error: userErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (userErr) throw userErr;
  await admin.from("profiles").update({ role: "admin", business_id: biz.id }).eq("id", user.user.id);
  const { data: svc } = await admin.from("services").insert({ business_id: biz.id, title: "Servicio de prueba", price: 1000, duration: 30, category: "General" }).select("id").single();
  const { data: booking } = await admin.from("bookings").insert({ business_id: biz.id, service_id: svc.id, service_title: "Servicio de prueba", category: "General", price: 1000, duration: 30, date: "2099-01-01", time: "10:00", professional: "Tester", client_name: "Cliente Prueba", client_phone: "1122334455", status: "pendiente", type: "client" }).select("id").single();
  const { data: team } = await admin.from("team").insert({ business_id: biz.id, name: "Tester", commission_rate: 42 }).select("id").single();
  const { data: product } = await admin.from("products").insert({ business_id: biz.id, name: "Producto prueba", price: 500, stock: 9, low_stock_threshold: 2 }).select("id").single();
  const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);
  await client.auth.signInWithPassword({ email, password });
  return { businessId: biz.id, userId: user.user.id, serviceId: svc.id, bookingId: booking.id, teamId: team.id, productId: product.id, client };
}

async function cleanup(bizIds, userIds) {
  for (const id of bizIds) {
    await admin.from("bookings").delete().eq("business_id", id);
    await admin.from("products").delete().eq("business_id", id);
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
  const { rows: billingCols } = await pgClient.query(
    "select 1 from information_schema.columns where table_schema = 'public' and table_name = 'businesses' and column_name = 'paid_until'",
  );
  hasBilling = billingCols.length > 0;
  console.log("Creando negocios descartables zzz-security-a / zzz-security-b...\n");
  const a = await setupBusiness("zzz-security-a", "ZZZ Security A");
  const b = await setupBusiness("zzz-security-b", "ZZZ Security B");

  try {
    // 1. Comisiones y stock: privados para anon y para el admin de otro
    // negocio (B4b casos 1 y 2, migraciones restrictivas 0041 y 0042 —
    // PENDIENTE mientras sigan las policies "public read" de antes).
    const anon = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);
    for (const [table, column, policy, migration, rowId] of [
      ["team", "commission_rate", "team: public read", "0041", a.teamId],
      ["products", "stock", "products: public read", "0042", a.productId],
    ]) {
      if (await policyExists(policy, table)) {
        report(`${table}.${column} privado (anon y otros negocios)`, "PENDIENTE", `código listo; aplicar la migración ${migration} después del deploy`);
        continue;
      }
      const { data: anonRow, error: anonErr } = await anon.from(table).select(column).eq("id", rowId).maybeSingle();
      const { data: crossRow } = await b.client.from(table).select(column).eq("id", rowId).maybeSingle();
      const leaks = [!anonErr && anonRow?.[column] != null && "anon", crossRow?.[column] != null && "admin de B"].filter(Boolean);
      report(`${table}.${column} privado (anon y otros negocios)`, leaks.length ? "FAIL" : "PASS", leaks.length ? `lo lee: ${leaks.join(", ")}` : "");
    }
    // B4b caso 3: nadie lista todas las barberías ni ve el plan de otra
    // (migración 0044). El sitio las resuelve de a una por RPC.
    if (await policyExists("businesses: public read", "businesses")) {
      report("businesses privada (sin listado ni plan ajeno)", "PENDIENTE", "código listo; aplicar la migración 0044 después del deploy");
    } else {
      const { data: anonList } = await anon.from("businesses").select("slug");
      const { data: crossPlan } = await b.client.from("businesses").select("plan").eq("id", a.businessId);
      const leaks = [anonList?.length && `anon listó ${anonList.length}`, crossPlan?.length && "admin de B ve el plan de A"].filter(Boolean);
      report("businesses privada (sin listado ni plan ajeno)", leaks.length ? "FAIL" : "PASS", leaks.join(", "));
    }
    const { data: bySlug, error: bySlugErr } = await anon.rpc("get_business_by_slug", { p_slug: "zzz-security-a" }).maybeSingle();
    report("el sitio público resuelve la barbería por slug (RPC)", !bySlugErr && bySlug?.id === a.businessId ? "PASS" : "FAIL", bySlugErr?.message);
    const { data: publicTeam, error: publicTeamErr } = await anon.from("team_public").select("*").eq("business_id", a.businessId);
    report(
      "el sitio público sigue leyendo el equipo (vista team_public, sin comisión)",
      !publicTeamErr && publicTeam?.length === 1 && !("commission_rate" in publicTeam[0]) ? "PASS" : "FAIL",
      publicTeamErr?.message,
    );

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
      // La otra cara: el panel real sigue pudiendo subir fotos a SU carpeta.
      const { error: ownUploadErr } = await a.client.storage.from("photos").upload(`${a.businessId}/zzz-own-test.jpg`, fakeFile);
      report("admin de A sí sube fotos a su propia carpeta", ownUploadErr ? "FAIL" : "PASS", ownUploadErr?.message);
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

    // 7-9. Planes y corte automático (B1, migración 0037)
    if (!hasBilling) {
      for (const name of ["admin no cambia su propio plan/vencimiento/estado", "criterio 'al día' en la base", "negocio suspendido no recibe reservas (HTTP)"]) {
        report(name, "PENDIENTE", "migración 0037 aún no aplicada");
      }
    } else {
      // 7. El admin de A no se regala meses ni se reactiva solo, pero sigue
      // pudiendo editar los datos normales de su negocio.
      const attempts = [{ paid_until: "2199-12-31" }, { plan: "vitalicio" }, { status: "suspendido" }];
      const accepted = [];
      for (const change of attempts) {
        const { error } = await a.client.from("businesses").update(change).eq("id", a.businessId);
        if (!error) accepted.push(Object.keys(change)[0]);
      }
      const { data: aRow } = await admin.from("businesses").select("plan, paid_until, status").eq("id", a.businessId).single();
      const untouched = aRow.plan === "mensual" && aRow.paid_until === "2099-12-31" && aRow.status === "activo";
      report(
        "admin no cambia su propio plan/vencimiento/estado",
        untouched && !accepted.length ? "PASS" : "FAIL",
        untouched && !accepted.length ? "los 3 cambios rechazados por la base" : `aceptó: ${accepted.join(", ") || "-"}; fila: ${JSON.stringify(aRow)}`,
      );
      const { error: normalEditErr } = await a.client.from("businesses").update({ hero_title: "Editado por su admin" }).eq("id", a.businessId);
      const { data: aHero } = await admin.from("businesses").select("hero_title").eq("id", a.businessId).single();
      report(
        "admin sigue editando los datos normales de su negocio",
        !normalEditErr && aHero.hero_title === "Editado por su admin" ? "PASS" : "FAIL",
        normalEditErr?.message,
      );

      // 8. Criterio único en la base: B suspendido (aunque esté pago) = cortado.
      await admin.from("businesses").update({ status: "suspendido" }).eq("id", b.businessId);
      const { data: aCurrent } = await anon.rpc("business_is_current", { p_business_id: a.businessId });
      const { data: bCurrent } = await anon.rpc("business_is_current", { p_business_id: b.businessId });
      report(
        "criterio 'al día' en la base",
        aCurrent === true && bCurrent === false ? "PASS" : "FAIL",
        `A pago: ${aCurrent}, B suspendido: ${bCurrent}`,
      );

      // 9. De punta a punta contra el sitio publicado.
      const siteUrl = process.env.SECURITY_CHECK_URL?.replace(/\/$/, "");
      if (!siteUrl) {
        report("negocio suspendido no recibe reservas (HTTP)", "PENDIENTE", "definí SECURITY_CHECK_URL para probarlo contra el sitio publicado");
      } else {
        const date = addDaysToKey(dateKeyInTz(new Date()), 7);
        const book = (biz) =>
          fetch(`${siteUrl}/api/public/bookings`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Origin: siteUrl },
            body: JSON.stringify({
              businessId: biz.businessId, serviceId: biz.serviceId, professional: "Tester", date, time: "10:00",
              clientName: "ZZZ Security", clientPhone: "1122334455",
            }),
          }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
        const [resA, resB] = [await book(a), await book(b)];
        report(
          "negocio suspendido no recibe reservas (HTTP)",
          resB.status === 403 && resA.status === 201 ? "PASS" : "FAIL",
          `B suspendido -> ${resB.status} ${resB.body.error || ""}; A al día -> ${resA.status} ${resA.body.error || ""}`,
        );
      }
    }

    // 10-14. Demo público (migración 0046). B se marca como demo SOLO
    // durante esta prueba (es descartable); negocio-1 nunca se toca acá.
    const { rows: demoCols } = await pgClient.query(
      "select 1 from information_schema.columns where table_schema = 'public' and table_name = 'businesses' and column_name = 'is_demo'",
    );
    const demoChecks = [
      "restaurar se niega en un negocio sin marca de demo (base)",
      "nadie de afuera lee ni cambia la marca de demo",
      "restaurar devuelve el demo a su foto",
      "restaurar se niega en un negocio sin marca de demo (HTTP)",
      "el admin del demo no administra usuarios (HTTP)",
    ];
    if (!demoCols.length) {
      for (const name of demoChecks) report(name, "PENDIENTE", "migración 0046 aún no aplicada");
    } else {
      // 10. Aunque lo pida el servidor (service role), la base no restaura
      // ni fotografía un negocio sin la marca.
      const { error: restoreAErr } = await admin.rpc("demo_restore", { p_business_id: a.businessId });
      const { error: snapAErr } = await admin.rpc("demo_save_snapshot", { p_business_id: a.businessId, p_photos: [] });
      const { count: aServices } = await admin.from("services").select("id", { count: "exact", head: true }).eq("business_id", a.businessId);
      report(
        demoChecks[0],
        restoreAErr?.code === "42501" && snapAErr?.code === "42501" && aServices === 1 ? "PASS" : "FAIL",
        `restore: ${restoreAErr?.message || "aceptado"}; foto: ${snapAErr?.message || "aceptada"}; servicios de A: ${aServices}`,
      );

      // 11. Ni anon ni un admin leen la marca de otro negocio, se la ponen a
      // sí mismos, ni llaman a las funciones de restaurar.
      await admin.from("businesses").update({ is_demo: true }).eq("id", b.businessId);
      const problems = [];
      const { data: anonDemo } = await anon.from("businesses").select("is_demo").eq("id", b.businessId);
      if (anonDemo?.length) problems.push("anon lee businesses.is_demo");
      const { data: viewDemo, error: viewDemoErr } = await anon.from("businesses_public_columns").select("is_demo").limit(1);
      if (!viewDemoErr && viewDemo) problems.push("la vista pública expone is_demo");
      const { error: selfFlagErr } = await a.client.from("businesses").update({ is_demo: true }).eq("id", a.businessId);
      const { data: aFlag } = await admin.from("businesses").select("is_demo").eq("id", a.businessId).single();
      if (!selfFlagErr || aFlag.is_demo) problems.push("el admin de A se marcó como demo");
      const { error: aRestoreBErr } = await a.client.rpc("demo_restore", { p_business_id: b.businessId });
      if (!aRestoreBErr) problems.push("el admin de A llamó a demo_restore");
      const { error: anonRestoreErr } = await anon.rpc("demo_restore", { p_business_id: b.businessId });
      if (!anonRestoreErr) problems.push("anon llamó a demo_restore");
      const { data: anonSnap } = await anon.from("demo_snapshots").select("business_id");
      if (anonSnap?.length) problems.push("anon lee demo_snapshots");
      const { data: aIsDemo } = await a.client.rpc("my_business_is_demo");
      const { data: bIsDemo } = await b.client.rpc("my_business_is_demo");
      if (aIsDemo !== false || bIsDemo !== true) problems.push(`my_business_is_demo A=${aIsDemo} B=${bIsDemo}`);
      report(demoChecks[1], problems.length ? "FAIL" : "PASS", problems.join("; "));

      // 12. Foto de B, después "una vendedora" borra y agrega cosas, y
      // restaurar lo deja exactamente como estaba.
      await takeSnapshot(admin, b.businessId);
      await admin.from("bookings").delete().eq("id", b.bookingId);
      await admin.from("products").delete().eq("id", b.productId);
      await admin.from("services").insert({ business_id: b.businessId, title: "Inventado", price: 1, duration: 15, category: "General" });
      await admin.from("businesses").update({ hero_title: "Cambiado por la vendedora" }).eq("id", b.businessId);
      await restoreDemo(admin, b.businessId);
      const [{ data: bBooking }, { data: bProduct }, { data: bServices }, { data: bBiz }] = await Promise.all([
        admin.from("bookings").select("id").eq("id", b.bookingId).maybeSingle(),
        admin.from("products").select("id").eq("id", b.productId).maybeSingle(),
        admin.from("services").select("title").eq("business_id", b.businessId),
        admin.from("businesses").select("hero_title, is_demo").eq("id", b.businessId).single(),
      ]);
      const restoredOk = bBooking && bProduct && bServices.length === 1 && bBiz.hero_title !== "Cambiado por la vendedora" && bBiz.is_demo;
      report(
        demoChecks[2],
        restoredOk ? "PASS" : "FAIL",
        `turno ${bBooking ? "vuelto" : "FALTA"}, producto ${bProduct ? "vuelto" : "FALTA"}, servicios ${bServices.length}, título "${bBiz.hero_title}"`,
      );

      // 13-14. De punta a punta contra el sitio publicado.
      const siteUrl = process.env.SECURITY_CHECK_URL?.replace(/\/$/, "");
      if (!siteUrl) {
        for (const name of demoChecks.slice(3)) report(name, "PENDIENTE", "definí SECURITY_CHECK_URL para probarlo contra el sitio publicado");
      } else {
        const call = async (biz, method, path) => {
          const token = (await biz.client.auth.getSession()).data.session.access_token;
          const r = await fetch(`${siteUrl}${path}`, {
            method,
            headers: { Authorization: `Bearer ${token}`, Origin: siteUrl, "Content-Type": "application/json" },
          });
          return { status: r.status, body: await r.json().catch(() => ({})) };
        };
        const restoreA = await call(a, "POST", "/api/demo/restore");
        const usersB = await call(b, "GET", "/api/admin/users");
        const usersA = await call(a, "GET", "/api/admin/users");
        const notDeployed = restoreA.status === 404;
        report(
          demoChecks[3],
          notDeployed ? "PENDIENTE" : restoreA.status === 403 ? "PASS" : "FAIL",
          notDeployed ? "el sitio publicado todavía no tiene /api/demo/restore" : `A (sin marca) -> ${restoreA.status} ${restoreA.body.error || ""}`,
        );
        report(
          demoChecks[4],
          notDeployed ? "PENDIENTE" : usersB.status === 403 && usersA.status === 200 ? "PASS" : "FAIL",
          notDeployed ? "el sitio publicado todavía no tiene el bloqueo del demo" : `demo -> ${usersB.status}; negocio normal -> ${usersA.status}`,
        );
      }
    }
  } finally {
    console.log("\nLimpiando negocios de prueba...");
    await cleanup([a.businessId, b.businessId], [a.userId, b.userId]);
    await admin.storage.from("photos").remove([`${a.businessId}/zzz-test.jpg`, `${b.businessId}/zzz-cross-test.jpg`, `${a.businessId}/zzz-own-test.jpg`]).catch(() => {});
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
